# AI Use — BookStack API

This document records how AI tooling was used to scaffold and iterate on this
submission, per the task's transparency requirement.

## Scope of AI involvement

The project was built in conversation with an AI coding assistant (Bolt, running a
large language model). The assistant generated essentially all of the repository
content: the Prisma schema and migration, the Express/TypeScript application code, the
Zod validators, the Swagger/OpenAPI spec, the Vitest + Supertest suite, the seed script,
and this documentation set.

## How the work actually proceeded

1. **Stack selection.** The task brief fixed most choices (Express + TypeScript,
   Prisma, Zod, Vitest, JWT). The assistant verified the sandbox runtime, pinned
   dependency versions that worked together (Prisma 6 rather than the freshly released
   Prisma 8, whose CLI changed the migration workflow), and chose SQLite as the default
   datasource so the grader can run the project with zero configuration while keeping
   the schema Postgres-portable.

2. **Code generation, file by file.** The assistant wrote the modular structure
   requested by the brief: `src/routes`, `src/controllers`, `src/services`,
   `src/middleware`, `src/utils`, `src/config`, `src/docs`, `prisma/`, `tests/`.
   Business rules from the brief (max 3 loans, 14-day loans, Rs 5/day fines, single
   renewal, 409 on double return) were translated into the loan service and validators.

3. **Concurrency design.** The atomic-claim borrow pattern (conditional
   `UPDATE ... WHERE status='available'` inside a transaction, iterating over candidate
   copies) was chosen to satisfy the "two students cannot borrow the last copy
   simultaneously" rule in a way that works identically on SQLite and PostgreSQL,
   rather than relying on engine-specific row locks.

4. **Iteration against real failures.** Every failure surfaced by the toolchain was
   fixed interactively rather than assumed away:
   - TypeScript errors from Express's query typing and the JWT library's `expiresIn`
     type were resolved with explicit casts and re-generation of the Prisma client.
   - The test harness initially pointed at an uninitialized database; this was fixed by
     an explicit schema push into `prisma/test.db` and a Vitest setup file that loads
     environment variables before any module imports the Prisma client.
   - A routing bug (`PATCH /copies/:copyId` nested inside the books router, 404ing in
     tests) was caught by the suite and fixed by giving copies their own router.
   - The seed script's database path resolution was corrected after the first run
     created the file in the wrong directory.

5. **Verification.** `npm run typecheck` (clean) and `npm test` (24/24 passing,
   including the two concurrency race tests) were run before submission. The server was
   booted and smoke-tested with `curl` against `/`, `/docs`, `/api/v1/books`, and
   `/api/v1/auth/login` to confirm the health check, Swagger UI, catalogue output and
   JWT issuance behave as documented.

## What the human contributed

The task definition itself — domain model, endpoint list, business rules, deliverables
and the required documentation set — came from the human. The human also steered
decisions the brief left open: module layout, the choice of conditional-update over
raw row locks, the lazy overdue-status sync instead of a cron job, and the shape of the
seed data.

## Honest limitations

- The assistant could not exercise the API in a browser; the Swagger UI was verified
  via HTTP responses (`200` on `/docs`, correct JSON on data endpoints), not visually.
- No automated load testing was done beyond the race-condition tests; the concurrency
  guarantee is reasoned about and unit-tested, not stress-tested at scale.
- Secrets handling is minimal by design (single JWT secret in env); any real deployment
  should add key rotation, rate limiting, and HTTPS termination at the proxy.
