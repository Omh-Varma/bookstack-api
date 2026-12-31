# BookStack API

A backend API for a VIT Vellore Central Library task (catalogue, physical copies, borrowing, returns, renewals, and overdue fines) with Swagger docs at `/docs` and a health check at `/`.

- Repository: https://github.com/Omh-Varma/bookstack-api
- Local API Docs: http://localhost:3000/docs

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
