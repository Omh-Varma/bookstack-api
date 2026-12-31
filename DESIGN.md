# BookStack — Design Document

## 1. Architecture

```
                ┌──────────────────────────────────────────────┐
HTTP request    │  Express app (src/server.ts)                 │
──────────────► │  ├─ express.json()                           │
                │  ├─ /docs      Swagger UI (OpenAPI 3.0)      │
                │  ├─ /api/v1/*  routers (auth, books, copies, │
                │  │             loans)                        │
                │  ├─ 404 handler                              │
                │  └─ error handler (single JSON error shape)  │
                └───────────────┬──────────────────────────────┘
                                │
                ┌───────────────▼──────────────┐
                │ Layered request pipeline:    │
                │ route → Zod validate → auth  │
                │ middleware → controller      │
                │  → service → Prisma → SQLite │
                │    / Postgres                │
                └──────────────────────────────┘
```

- **Controllers** (`src/controllers`) only translate HTTP ↔ domain; no business logic.
- **Services** (`src/services/loans.service.ts`) own business rules and all
  transactional logic. Controllers never touch `prisma.$transaction`.
- **Middleware** (`src/middleware`) is responsible for authentication (`requireAuth`),
  authorization (`requireRole`), input validation (`validate(schema, part)`) and the
  terminal error handler that guarantees the `{ error, code, details? }` shape.
- **Zod schemas** (`src/utils/validators.ts`) are the single source of truth for every
  body/query/params contract. Transforms normalize input (lowercase email, uppercase
  regNo, stripped ISBN dashes) before the controller sees it.
- **`requireAuth` re-loads the user from the database** on every request. A JWT proves
  identity, not privilege: if an account is deleted or demoted, the change takes effect
  on the next request rather than at token expiry.

### Consistent error contract

Everything that can fail — Zod validation, `HttpError` thrown inside services, Prisma
errors we did not anticipate — funnels into one handler:

```json
{ "error": "human readable message", "code": "MACHINE_READABLE_CODE", "details": {} }
```

## 2. ER / database design

```
User 1 ──── n Loan n ──── 1 BookCopy n ──── 1 Book
```

| Model | Key fields | Notes |
|-------|-----------|-------|
| `User` | `regNo` unique, `email` unique, `passwordHash`, `role` (`student`/`staff`) | Password hashed with bcrypt (10 rounds). |
| `Book` | `title`, `author`, `isbn` unique, `department`, publisher/edition/description | The **catalogue record**. One row per distinct title regardless of how many physical copies exist. |
| `BookCopy` | `bookId` FK → Book (cascade delete), `barcode` unique, `shelfLocation`, `status` (`available`/`borrowed`/`lost`/`maintenance`) | The **physical item** that actually goes on loan. |
| `Loan` | `userId` FK, `copyId` FK, `borrowedAt`, `dueAt`, `returnedAt?`, `renewCount`, `fineAmount`, `status` (`active`/`returned`/`overdue`) | `loan.copyId` is unique-by-invariant: an active loan exists for at most one copy and a copy has at most one active loan (enforced by the atomic claim, not a DB constraint, to keep return/renew history rows). |

### Why normalize `Book` vs `BookCopy`?

- A library owns 3 copies of "Introduction to Algorithms"; the catalogue should show
  *one* entry with `availableCopies: 2`, not three duplicates.
- Each physical item carries state that belongs to it alone: barcode, shelf location,
  wear/tear status (`lost`, `maintenance`).
- Loans point at **copies**, not titles — that is what prevents two students from
  borrowing the same physical book and lets `GET /books/:id` list each copy with its
  current status.
- Deleting a `Book` cascades to its copies (nothing left to shelve) but is blocked by
  the service layer while any copy is on an active loan, so loan history stays intact.

## 3. Concurrency: the borrow race

**Problem.** Two students hit `POST /loans/borrow` at the same moment for the last
copy. A naive "find available copy → create loan" sequence lets both succeed against
the same copy.

**Solution — atomic conditional claim inside a transaction.** `borrowBook` wraps
everything in `prisma.$transaction`:

1. Load the book, count the user's active loans (max 3).
2. `SELECT` candidate copies `WHERE status = 'available'`.
3. For each candidate, run `UPDATE BookCopy SET status='borrowed' WHERE id=? AND
   status='available'` and inspect `updateMany`'s affected-row count.
4. Only a `count === 1` means *this* transaction won the row; then the loan row is
   created. `count === 0` means another transaction claimed it first — fall through to
   the next candidate, otherwise raise `409 NO_COPIES_AVAILABLE`.

On PostgreSQL the transaction runs with `Serializable` isolation, so the read-then-
conditional-write pair is also protected against phantoms (two transactions reading the
same "last available" snapshot). On SQLite the writer lock already serializes writes.
The conditional-update pattern is the load-bearing guarantee: it degrades gracefully to
whatever isolation level the database provides, which is why the same code passes the
race test on both backends.

The same conditional-update pattern protects returns (`WHERE status='borrowed'`) so a
double return cannot flip a copy out from under an active loan, and `PATCH /copies/:id`
refuses to re-status a copy that has an active loan — the return endpoint is the only
way out of `borrowed`.

## 4. Fines and renewals

- `dueAt = borrowedAt + LOAN_DAYS` (env-configurable, default 14).
- `fineAmount = floor((returnedAt − dueAt) / day) × FINE_PER_DAY`, clamped to 0 when
  on time. Computed once, at return time, and stored on the loan.
- Renewal: allowed while `status ≠ returned`, `renewCount === 0` and `now ≤ dueAt`;
  extends `dueAt` by `LOAN_DAYS`. A second renewal → `409 RENEWAL_LIMIT`; overdue →
  `409 LOAN_OVERDUE`.
- Statuses are computed lazily: any list/read of loans first flips `active` loans whose
  `dueAt` has passed to `overdue` (`syncOverdueLoans`), so no cron job is needed for
  correct filtering.

## 5. Authorization model

| Route class | student | staff |
|---|---|---|
| catalogue reads | yes | yes |
| catalogue writes | 403 | yes |
| `/loans/borrow`, `/loans/:id/renew` | yes | 403 (staff do not borrow) |
| `/loans/:id/return` | own loan | any loan |
| `/loans/me` | own loans | 403 |
| `/loans` | 403 | yes |

## 6. Assumptions & trade-offs

1. **SQLite default, Postgres-ready.** The schema avoids Postgres-only column types so
   the same migration file works on both. Serialization-level behaviour differs slightly
   between engines; the conditional-update claim is what makes the guarantee portable.
2. **One active loan per copy** is enforced in code (transaction), not via a partial
   unique index, because SQLite and Postgres express that constraint differently and the
   transaction already provides the guarantee.
3. **Staff cannot borrow** — the brief assigns borrowing to students. Staff can return
   and view any loan.
4. **Registration always yields `student`.** Staff accounts are provisioned out of band
   (the seed script creates the first one).
5. **Fine assessed on return** rather than accruing in real time; `GET /loans/me`
   reports status (`overdue`) but the fine only materializes when the book comes back.
6. **Access tokens only** — no refresh token, as specified; `JWT_EXPIRES_IN` controls
   lifetime.
7. **Copy deletion is not exposed**; staff mark copies `lost`/`maintenance` instead,
   preserving loan history.
8. **Pagination caps** at `limit ≤ 100` to keep list endpoints bounded.
