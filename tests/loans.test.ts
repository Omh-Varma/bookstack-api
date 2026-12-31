import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Application } from 'express';
import { createApp } from '../src/server';
import { closeDb, resetDb, testPrisma } from './helpers/db';
import { borrowBook, createBookWithCopies, createStaff, registerUser } from './helpers/api';

let app: Application;

beforeAll(() => {
  app = createApp();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});

describe('Book catalogue', () => {
  it('lists books with copy counts and supports search/filters/pagination', async () => {
    const staff = await createStaff(app);
    await createBookWithCopies(app, staff.token, 3, { title: 'Algorithms Unlocked', department: 'CSE', isbn: '9780132584013' });
    await createBookWithCopies(app, staff.token, 1, { title: 'Signals & Systems', department: 'ECE', isbn: '9780138146420' });

    const all = await request(app).get('/api/v1/books');
    expect(all.status).toBe(200);
    expect(all.body.pagination.total).toBe(2);
    expect(all.body.data[0].totalCopies).toBeGreaterThan(0);

    const filtered = await request(app).get('/api/v1/books?department=ECE');
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].department).toBe('ECE');

    const searched = await request(app).get('/api/v1/books?search=Algorithms');
    expect(searched.body.data).toHaveLength(1);

    const availableOnly = await request(app).get('/api/v1/books?availableOnly=true');
    expect(availableOnly.body.data).toHaveLength(2);

    const paged = await request(app).get('/api/v1/books?page=1&limit=1');
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.pagination.pages).toBe(2);
  });

  it('prevents deleting a book that has active loans', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);
    await borrowBook(app, token, book.id);

    const res = await request(app)
      .delete(`/api/v1/books/${book.id}`)
      .set('Authorization', `Bearer ${staff.token}`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ACTIVE_LOANS_EXIST');
  });

  it('lets staff change copy status and blocks changes on active loans', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book, copies } = await createBookWithCopies(app, staff.token, 2);

    await borrowBook(app, token, book.id);

    const other = await request(app)
      .patch(`/api/v1/copies/${copies[1].id}`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ status: 'maintenance' });
    expect(other.status).toBe(200);
    expect(other.body.copy.status).toBe('maintenance');

    const onLoan = await testPrisma.bookCopy.findFirst({ where: { status: 'borrowed' } });
    expect(onLoan).toBeTruthy();
    if (onLoan) {
      const res = await request(app)
        .patch(`/api/v1/copies/${onLoan.id}`)
        .set('Authorization', `Bearer ${staff.token}`)
        .send({ status: 'lost' });
      expect(res.status).toBe(409);
    }
  });
});

describe('Borrow / return / renew lifecycle', () => {
  it('borrows, renews, and returns with no fine when on time', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);

    const borrowed = await borrowBook(app, token, book.id);
    expect(borrowed.status).toBe(201);
    const loanId = borrowed.body.loan.id;
    expect(borrowed.body.loan.status).toBe('active');

    const renewed = await request(app)
      .post(`/api/v1/loans/${loanId}/renew`)
      .set('Authorization', `Bearer ${token}`);
    expect(renewed.status).toBe(200);
    expect(renewed.body.loan.renewCount).toBe(1);

    const secondRenew = await request(app)
      .post(`/api/v1/loans/${loanId}/renew`)
      .set('Authorization', `Bearer ${token}`);
    expect(secondRenew.status).toBe(409);
    expect(secondRenew.body.code).toBe('RENEWAL_LIMIT');

    const returned = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${token}`);
    expect(returned.status).toBe(200);
    expect(returned.body.loan.status).toBe('returned');
    expect(returned.body.loan.fineAmount).toBe(0);
  });

  it('blocks renewing an overdue loan', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);
    const borrowed = await borrowBook(app, token, book.id);
    const loanId = borrowed.body.loan.id;

    await testPrisma.loan.update({
      where: { id: loanId },
      data: { dueAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), status: 'overdue' },
    });

    const res = await request(app)
      .post(`/api/v1/loans/${loanId}/renew`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOAN_OVERDUE');
  });

  it('calculates a fine of Rs 5 per day late on return', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);

    const borrowed = await borrowBook(app, token, book.id);
    const loanId = borrowed.body.loan.id;
    await testPrisma.loan.update({
      where: { id: loanId },
      data: { dueAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), status: 'overdue' },
    });

    const returned = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${token}`);
    expect(returned.status).toBe(200);
    expect(returned.body.loan.fineAmount).toBe(15);
  });

  it('rejects returning an already-returned loan with 409', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);
    const borrowed = await borrowBook(app, token, book.id);
    const loanId = borrowed.body.loan.id;

    const first = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${token}`);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${token}`);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('ALREADY_RETURNED');
  });

  it('lets a student return their own loan but not someone else\'s', async () => {
    const staff = await createStaff(app);
    const { token: aToken } = await registerUser(app);
    const { token: bToken } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);

    const borrowed = await borrowBook(app, aToken, book.id);
    const loanId = borrowed.body.loan.id;

    const forbidden = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${bToken}`);
    expect(forbidden.status).toBe(403);

    const ok = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${aToken}`);
    expect(ok.status).toBe(200);
  });

  it('staff can return a loan on behalf of a student', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);
    const borrowed = await borrowBook(app, token, book.id);
    const loanId = borrowed.body.loan.id;

    const res = await request(app)
      .post(`/api/v1/loans/${loanId}/return`)
      .set('Authorization', `Bearer ${staff.token}`);
    expect(res.status).toBe(200);
  });

  it('shows overdue loans via /loans?overdue=true for staff', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);

    const borrowed = await borrowBook(app, token, book.id);
    const loanId = borrowed.body.loan.id;
    await testPrisma.loan.update({
      where: { id: loanId },
      data: { dueAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
    });

    const res = await request(app)
      .get('/api/v1/loans?overdue=true')
      .set('Authorization', `Bearer ${staff.token}`);
    expect(res.status).toBe(200);
    expect(res.body.loans.length).toBe(1);
    expect(res.body.loans[0].status).toBe('overdue');
  });

  it('lets a student list only their own loans', async () => {
    const staff = await createStaff(app);
    const { token: aToken } = await registerUser(app);
    const { token: bToken } = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 2);
    await borrowBook(app, aToken, book.id);
    await borrowBook(app, bToken, book.id);

    const res = await request(app)
      .get('/api/v1/loans/me')
      .set('Authorization', `Bearer ${aToken}`);
    expect(res.status).toBe(200);
    expect(res.body.loans).toHaveLength(1);
  });
});

describe('Borrow limits', () => {
  it('blocks a 4th active loan with 409', async () => {
    const staff = await createStaff(app);
    const { token } = await registerUser(app);

    const b1 = await createBookWithCopies(app, staff.token, 1);
    const b2 = await createBookWithCopies(app, staff.token, 1);
    const b3 = await createBookWithCopies(app, staff.token, 1);
    const b4 = await createBookWithCopies(app, staff.token, 1);

    expect((await borrowBook(app, token, b1.book.id)).status).toBe(201);
    expect((await borrowBook(app, token, b2.book.id)).status).toBe(201);
    expect((await borrowBook(app, token, b3.book.id)).status).toBe(201);

    const fourth = await borrowBook(app, token, b4.book.id);
    expect(fourth.status).toBe(409);
    expect(fourth.body.code).toBe('MAX_LOANS_REACHED');
  });
});

describe('Concurrent borrow race on the last available copy', () => {
  it('allows exactly one borrower and rejects the other', async () => {
    const staff = await createStaff(app);
    const a = await registerUser(app);
    const b = await registerUser(app);
    const { book } = await createBookWithCopies(app, staff.token, 1);

    const [r1, r2] = await Promise.all([
      borrowBook(app, a.token, book.id),
      borrowBook(app, b.token, book.id),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(new Set([r1.body.code, r2.body.code]).has('NO_COPIES_AVAILABLE')).toBe(true);

    const loanCount = await testPrisma.loan.count({ where: { bookId: undefined } });
    expect(loanCount).toBe(1);

    const copyStatuses = await testPrisma.bookCopy.findMany({
      where: { bookId: book.id },
      select: { status: true },
    });
    expect(copyStatuses.filter((c) => c.status === 'borrowed')).toHaveLength(1);
    expect(copyStatuses.filter((c) => c.status === 'available')).toHaveLength(0);
  });

  it('handles a burst of 6 concurrent borrowers on 2 copies (exactly 2 succeed)', async () => {
    const staff = await createStaff(app);
    const { book } = await createBookWithCopies(app, staff.token, 2);

    const users = await Promise.all(
      Array.from({ length: 6 }, () => registerUser(app)),
    );

    const results = await Promise.all(
      users.map((u) => borrowBook(app, u.token, book.id)),
    );
    const successes = results.filter((r) => r.status === 201).length;
    const failures = results.filter((r) => r.status === 409).length;
    expect(successes).toBe(2);
    expect(failures).toBe(4);

    const activeLoans = await testPrisma.loan.count({ where: { status: 'active' } });
    expect(activeLoans).toBe(2);
  });
});
