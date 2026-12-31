# Project memory

## Product intent & audience

- BookStack: production-grade library management backend API for VIT Vellore's Central Library. No frontend; only Swagger UI at `/docs` and JSON health check at `/`.
- Audiences: students (borrow/renew/view own loans) and staff (catalogue management, copy status updates, view all loans).
- Stack: Node.js + Express + TypeScript, Prisma ORM, Zod validation, JWT (access token) + bcryptjs auth, roles `student` | `staff`, Vitest + Supertest.
- Status: implemented and verified — 24 tests passing, clean TS build, server boots with health check and docs.

## Brand personality & voice

- Clean, professional, exam-submission-quality API: consistent `{ error, code, details? }` JSON errors, clear HTTP status codes throughout.

## Visual design & UX direction

- N/A (backend only). Developer-facing UX: Swagger/OpenAPI 3.0 UI at `/docs`, JSON health check at `/`, `.env.example`, README/DESIGN/AI_USE docs.

## Decisions, constraints & rationale

- Domain model separates `Book` (catalogue title) from `BookCopy` (physical copy with unique barcode, status); `Loan` links user + copy with `borrowedAt`, `dueAt`, `returnedAt`, `renewCount`, `fineAmount`, status.
- Business rules enforced: max 3 active loans per student; 14-day loans via `LOAN_DAYS`; Rs 5/day fines via `FINE_PER_DAY`; one renewal per loan unless overdue; 409 on double return; 403 for students on staff routes.
- Concurrency: borrow claims a copy via atomic conditional update inside a DB transaction (avoids race on last copy); tested with 2-way and 6-way concurrent borrows asserting exactly one 201 and rest 409.
- Database: SQLite by default (zero-config local/testing), switchable to PostgreSQL by changing Prisma datasource provider + `DATABASE_URL` — sandbox lacks Supabase credentials.
- Seed script is idempotent: 1 staff, 2 students, 10 engineering textbooks with 3 copies each. Seeded account credentials are demo-only and must not be stored in memory; use `.env.example` and seed docs for setup.
- Book deletion blocked when active loans exist. Endpoints versioned under `/api/v1`; modular structure (`routes`, `controllers`, `services`, `middleware`, `utils`, `prisma/`, `tests/`).
- Commands: `npm run dev`, `npm test` (runs against throwaway test DB).

## Open questions & assumptions

- Postgres/Supabase connection to be provided later; currently SQLite fallback.
- Fine payment flow not modeled (fines recorded as amounts only).
- Assumed email/password registration with default role `student`; staff accounts created via seed/admin means.