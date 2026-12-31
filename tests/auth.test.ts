import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Application } from 'express';
import { createApp } from '../src/server';
import { closeDb, resetDb, testPrisma } from './helpers/db';
import { createStaff, registerUser } from './helpers/api';

let app: Application;

beforeAll(async () => {
  app = createApp();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});

describe('POST /api/v1/auth/register', () => {
  it('registers a student and returns a token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Aarav Sharma',
        regNo: '26BIT0233',
        email: 'aarav@vitstudent.ac.in',
        password: 'Password123!',
      });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('student');
  });

  it('rejects invalid email / short password / bad regNo', async () => {
    const base = { name: 'X Y', regNo: '26BIT0233', email: 'x@vit.com', password: 'Password123!' };
    const bad = [
      { ...base, email: 'not-an-email' },
      { ...base, password: 'short' },
      { ...base, regNo: 'BAD' },
    ];
    for (const payload of bad) {
      const res = await request(app).post('/api/v1/auth/register').send(payload);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects duplicate email or regNo with 409', async () => {
    const base = { name: 'A B', regNo: '26BIT0233', email: 'a@vitstudent.ac.in', password: 'Password123!' };
    await request(app).post('/api/v1/auth/register').send(base);
    const dupEmail = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...base, regNo: '26BIT9999' });
    expect(dupEmail.status).toBe(409);
    const dupReg = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...base, email: 'other@vitstudent.ac.in' });
    expect(dupReg.status).toBe(409);
  });
});

describe('POST /api/v1/auth/login', () => {
  it('returns a token for valid credentials', async () => {
    const { user } = await registerUser(app);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'Password123!' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe(user.email);
  });

  it('rejects wrong password with 401', async () => {
    const { user } = await registerUser(app);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'WrongPass123' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the current user when authenticated', async () => {
    const { token } = await registerUser(app);
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('student');
  });

  it('rejects missing or invalid tokens with 401', async () => {
    const noToken = await request(app).get('/api/v1/auth/me');
    expect(noToken.status).toBe(401);
    const badToken = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer garbage.token.here');
    expect(badToken.status).toBe(401);
  });
});

describe('RBAC', () => {
  it('blocks students from staff-only routes with 403', async () => {
    const { token } = await registerUser(app);
    const res = await request(app)
      .post('/api/v1/books')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'X', author: 'Y', isbn: '9780000000000', department: 'CSE' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');

    const loansRes = await request(app)
      .get('/api/v1/loans')
      .set('Authorization', `Bearer ${token}`);
    expect(loansRes.status).toBe(403);
  });

  it('allows staff to create and update books', async () => {
    const staff = await createStaff(app);
    const created = await request(app)
      .post('/api/v1/books')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ title: 'Staff Book', author: 'Author', isbn: '9781111111111', department: 'CSE' });
    expect(created.status).toBe(201);

    const updated = await request(app)
      .patch(`/api/v1/books/${created.body.book.id}`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ title: 'Staff Book v2' });
    expect(updated.status).toBe(200);
    expect(updated.body.book.title).toBe('Staff Book v2');
  });

  it('syncs user role changes on next request (no stale token privilege)', async () => {
    const { token, user } = await registerUser(app);
    await testPrisma.user.update({
      where: { id: user.id },
      data: { role: 'staff' },
    });
    const res = await request(app)
      .post('/api/v1/books')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Elevated Book', author: 'A', isbn: '9782222222222', department: 'CSE' });
    expect(res.status).toBe(201);
  });
});
