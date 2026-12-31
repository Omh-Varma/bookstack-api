# BookStack API

A backend API for a VIT Vellore Central Library task (catalogue, physical copies, borrowing, returns, renewals, and overdue fines) with Swagger docs at `/docs` and a health check at `/`.

> **Note:** I am a first-year student still learning backend engineering, so I used AI tools (Bolt.new and chat assistants) to generate, debug, and set up most of this codebase, schema, tests, and config fixes. I am not claiming prior production backend experience.

## Tech Stack
- Node.js + TypeScript
- Express 4
- Prisma 6
- SQLite (PostgreSQL-ready config)
- Zod
- JWT (`jsonwebtoken` + `bcryptjs`)
- Swagger UI (`swagger-ui-express`)
- Vitest + Supertest

## Quick Start
```bash
cp .env.example .env
npm install
npx prisma db push
npm run seed
npm run dev
