import type { Application } from 'express';
import request from 'supertest';
import { prisma } from '../../src/config/prisma';
import { hashPassword } from '../../src/middleware/auth';

export function makeApp(app: Application) {
  return request(app);
}

export async function registerUser(
  app: Application,
  overrides: Partial<{ name: string; regNo: string; email: string; password: string }> = {},
): Promise<{ token: string; user: { id: string; email: string; role: string } }> {
  const suffix = Math.random().toString(36).slice(2, 8);
  const payload = {
    name: 'Test Student',
    regNo: `26TST${Math.floor(1000 + Math.random() * 8999)}`,
    email: `student-${suffix}-${Date.now()}@vitstudent.ac.in`,
    password: 'Password123!',
    ...overrides,
  };
  const res = await request(app).post('/api/v1/auth/register').send(payload);
  if (res.status !== 201) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { token: res.body.token, user: res.body.user };
}

export async function createStaff(
  app: Application,
  overrides: Partial<{ name: string; email: string }> = {},
): Promise<{ token: string; user: { id: string; email: string; role: string } }> {
  // Staff cannot self-register via the public route; create the row directly.
  const suffix = Math.random().toString(36).slice(2, 8);
  const passwordHash = await hashPassword('Password123!');
  const staff = await prisma.user.create({
    data: {
      name: overrides.name ?? 'Test Staff',
      regNo: `STF${Math.floor(10000 + Math.random() * 89999)}`,
      email: overrides.email ?? `staff-${suffix}-${Date.now()}@vitstudent.ac.in`,
      passwordHash,
      role: 'staff',
    },
  });
  const res = await request(app).post('/api/v1/auth/login').send({
    email: staff.email,
    password: 'Password123!',
  });
  return { token: res.body.token, user: res.body.user };
}

export async function createBookWithCopies(
  app: Application,
  staffToken: string,
  copyCount = 1,
  overrides: Partial<{ title: string; author: string; isbn: string; department: string }> = {},
): Promise<{ book: { id: string; title: string }; copies: { id: string; barcode: string }[] }> {
  const suffix = Date.now() + Math.random().toString(36).slice(2, 6);
  const payload = {
    title: `Test Book ${suffix}`,
    author: 'Author',
    isbn: `98${String(Math.floor(100000000 + Math.random() * 899999999))}`,
    department: 'CSE',
    ...overrides,
  };
  const res = await request(app)
    .post('/api/v1/books')
    .set('Authorization', `Bearer ${staffToken}`)
    .send(payload);
  if (res.status !== 201) {
    throw new Error(`createBook failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const book = res.body.book;
  const copies: { id: string; barcode: string }[] = [];
  for (let i = 0; i < copyCount; i++) {
    const c = await request(app)
      .post(`/api/v1/books/${book.id}/copies`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ barcode: `BC-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}` });
    copies.push(c.body.copy);
  }
  return { book, copies };
}

export async function borrowBook(
  app: Application,
  token: string,
  bookId: string,
): Promise<{ status: number; body: { loan?: { id: string }; error?: string; code?: string } }> {
  const res = await request(app)
    .post('/api/v1/loans/borrow')
    .set('Authorization', `Bearer ${token}`)
    .send({ bookId });
  return { status: res.status, body: res.body };
}
