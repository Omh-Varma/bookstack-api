# BookStack API

A production-grade backend for managing the Central Library at VIT Vellore: catalogue of
titles, physical copies, borrowing, returns, renewals and overdue fines.

**No frontend.** The service exposes a REST API plus an interactive Swagger UI at
[`/docs`](http://localhost:3000/docs) and a JSON health check at `/`.

## Tech stack

| Concern     | Choice                                  | Why |
|-------------|------------------------------------------|-----|
| Runtime     | Node.js 22 + TypeScript                  | Strong typing across the whole request path; one language for app, tests and seed script. |
| Framework   | Express 4                                | Battle-tested, minimal, huge middleware ecosystem; avoids the churn of newer routers. |
| ORM         | Prisma 6                                 | Declarative schema, type-safe queries, real migration files, built-in interactive transactions for the borrow race. |
| Database    | SQLite (default) / PostgreSQL            | Zero-config SQLite for local and CI runs; switching to Postgres is a two-line change (see below) — the schema, migrations and queries are portable. |
| Validation  | Zod                                      | Single schema per input, declarative transforms (trim/uppercase regNo), auto-flattened error details. |
| Auth        | JWT (jsonwebtoken) + bcryptjs            | Stateless access tokens, salted password hashes, role claim re-verified against the DB on every request. |
| Docs        | swagger-ui-express + inline OpenAPI 3.0  | Spec lives next to the routes it describes; served at `/docs` with zero extra build step. |
| Tests       | Vitest + Supertest                       | Fast native-TS runner; Supertest drives the real Express app end-to-end, including true concurrent requests for the race-condition test. |

## Quick start

```bash
npm install            # installs deps, generates the Prisma client
npx prisma db push     # creates prisma/dev.db (SQLite) from the schema
npm run seed           # 1 staff, 2 students, 10 engineering textbooks x 3 copies
npm run dev            # http://localhost:3000, docs at /docs
```

Or with PostgreSQL:

1. Create a database and set `DATABASE_URL="postgresql://user:pass@host:5432/bookstack?schema=public"` in `.env`.
2. In `prisma/schema.prisma`, change the datasource `provider` to `"postgresql"`.
3. Run `npx prisma migrate deploy` (or `npx prisma db push`), then `npm run seed`.

## Environment variables

Copy `.env.example` to `.env`:

| Variable        | Default                  | Purpose |
|-----------------|--------------------------|---------|
| `PORT`          | `3000`                   | HTTP port. |
| `NODE_ENV`      | `development`            | `production` disables verbose logging paths. |
| `DATABASE_URL`  | `file:./prisma/dev.db`   | SQLite file or Postgres connection string. |
| `JWT_SECRET`    | `dev-secret-change-me`   | HMAC key for access tokens. **Set a strong value in production.** |
| `JWT_EXPIRES_IN`| `7d`                     | Access-token lifetime. |
| `LOAN_DAYS`     | `14`                     | Loan duration in days; also the renewal extension. |
| `FINE_PER_DAY`  | `5`                      | Fine in rupees per day past `dueAt`. |

## Scripts

```bash
npm run dev            # watch mode
npm run build          # prisma generate + tsc -> dist/
npm start              # run compiled dist/server.js
npm run typecheck      # tsc --noEmit
npm test               # vitest run (uses prisma/test.db, isolated)
npm run test:watch
npm run seed           # idempotent; safe to re-run
npx prisma migrate dev # create/apply a migration during development
npx prisma migrate deploy  # apply committed migrations (CI/production)
```

## Seeded accounts

Password for every seeded account: `Password123!`

| Role    | Email                          | Reg. No    |
|---------|--------------------------------|------------|
| staff   | `librarian@vitstudent.ac.in`   | `STAFF0001`|
| student | `aarav@vitstudent.ac.in`       | `26BIT0233`|
| student | `diya@vitstudent.ac.in`        | `26BCE1042`|

## API overview

Base URL `/api/v1`. Interactive docs with request/response schemas: `/docs`.

| Method | Path                      | Auth    | Purpose |
|--------|---------------------------|---------|---------|
| POST   | `/auth/register`          | public  | Create account (always `student`). |
| POST   | `/auth/login`             | public  | Get JWT + profile. |
| GET    | `/auth/me`                | any     | Current profile. |
| GET    | `/books`                  | public  | Search (title/author/ISBN), filter by department / `availableOnly=true`, paginate. Returns `totalCopies` & `availableCopies`. |
| GET    | `/books/:id`              | public  | Book detail + its physical copies. |
| POST   | `/books`                  | staff   | Create a title. |
| PATCH  | `/books/:id`              | staff   | Update a title. |
| DELETE | `/books/:id`              | staff   | Delete a title (409 if active loans). |
| POST   | `/books/:id/copies`       | staff   | Add a physical copy. |
| PATCH  | `/copies/:copyId`         | staff   | Set copy status (`available`/`lost`/`maintenance`). Blocked while on an active loan. |
| POST   | `/loans/borrow`           | student | Body `{ "bookId": "..." }`; picks an available copy atomically. |
| POST   | `/loans/:loanId/return`   | owner/staff | Marks returned, computes fine, frees the copy. |
| POST   | `/loans/:loanId/renew`    | owner   | Once per loan, never when overdue; extends `dueAt` by `LOAN_DAYS`. |
| GET    | `/loans/me`               | student | Own loans, filter `?status=active|returned|overdue`. |
| GET    | `/loans`                  | staff   | All loans, `?overdue=true` or `?status=...`, paginated. |

### Error shape

Every non-2xx response is `{ "error": string, "code": string, "details"?: any }`,
e.g.:

```json
{ "error": "No available copies of this book right now", "code": "NO_COPIES_AVAILABLE" }
```

Codes used: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `FORBIDDEN`,
`NOT_FOUND`, `BOOK_NOT_FOUND`, `COPY_NOT_FOUND`, `LOAN_NOT_FOUND`, `USER_EXISTS`,
`ISBN_EXISTS`, `BARCODE_EXISTS`, `MAX_LOANS_REACHED`, `NO_COPIES_AVAILABLE`,
`ALREADY_RETURNED`, `LOAN_OVERDUE`, `RENEWAL_LIMIT`, `COPY_ON_ACTIVE_LOAN`,
`ACTIVE_LOANS_EXIST`, `COPY_STATE_CONFLICT`, `INTERNAL_ERROR`.

### curl example

```bash
TOKEN=$(curl -s -X POST localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"aarav@vitstudent.ac.in","password":"Password123!"}' \
  | jq -r .token)

curl -s -X POST localhost:3000/api/v1/loans/borrow \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"bookId":"<book id from GET /books>"}'
```

## Testing

```bash
npm test
```

24 tests cover:

- registration/login validation, duplicate email/regNo, bad tokens (401);
- RBAC: student hitting `POST /books` or `GET /loans` gets 403; staff passes; role
  changes take effect on the next request because the role is re-read from the DB;
- borrow → renew (once, then 409) → return with zero fine on time;
- fine calculation (3 days late = Rs 15);
- 4th active loan blocked (409 `MAX_LOANS_REACHED`);
- **concurrency**: 2 simultaneous borrows of a single copy end exactly `201` + `409`,
  and 6 concurrent borrows against 2 copies end with exactly 2 successes;
- double return (409 `ALREADY_RETURNED`), returning someone else's loan (403),
  staff returning on a student's behalf, overdue flag propagation and the
  staff `?overdue=true` filter.

Tests run against a throwaway SQLite file (`prisma/test.db`) — they never touch
`dev.db`.

## Project structure

```
src/
  config/       env parsing, Prisma client
  controllers/  HTTP handlers (thin)
  docs/         OpenAPI spec served at /docs
  middleware/   auth (JWT/RBAC), error handling, Zod validation
  routes/       per-resource routers
  services/     domain logic (loans, fines, transactional borrow)
  utils/        Zod schemas shared by routes
prisma/
  schema.prisma migrations/ seed.ts
tests/          Vitest + Supertest suites and helpers
```
