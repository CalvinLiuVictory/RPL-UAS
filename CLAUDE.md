# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

CampusCare: campus facility complaint and maintenance system. `frontend/` (React 19 + Vite SPA, Tailwind 4) and `backend-node/` (Express 4, ES modules, `pg`, no ORM) are separate npm projects, deployed as two Vercel projects, with Supabase PostgreSQL. There is no root `package.json`.

## Commands

Backend (`cd backend-node`):

- `npm install`, then copy `.env.example` to `.env`
- `npm run dev` — port 8000, `node --watch`
- `npm run test:contract` — needs a running server (`NODE_URL`, default `http://localhost:8000/api`) with the seeded accounts

Frontend (`cd frontend`):

- `npm run dev` — port 5173; `.env` needs `VITE_API_URL=http://localhost:8000/api`
- `npm run build`, `npm run lint`

There is no test runner for the backend and no single-test filter. Each file in `backend-node/test/` is a standalone script run with `node test/<file>.js`.

**Check a test's target before running it.** `run_security_suite.js`, `fase5_suite.js` and `test_item5_vercel.js` connect straight to the database in `DATABASE_URL` and insert, update and delete rows. The last two also drive the production Vercel URLs. `scripts/fase1_cleanup.js` deletes data. Ask the user before running any of these. Git history still contains an old production connection string; never reuse or copy it.

The browser tests import `puppeteer-core`, which is not in `package.json`, and expect Chrome at `/usr/bin/google-chrome-stable`.

## Backend architecture

- Entry points: `src/server.js` (local) and `api/index.js` (Vercel serverless); both use `src/app.js`.
- `src/routes/api.js` is the single route table, all under `/api`, with role guards declared per route. Controllers hold the SQL and Zod schemas directly; there is no model or service layer.
- Roles are `admin`, `teknisi`, `user`. Shared routes (e.g. `/pengaduan`, `/maintenance`) also filter rows by role inside the controller, so a new endpoint needs both the route guard and the ownership filter.
- The API is a port of a Laravel/Sanctum backend and **keeps its contract**: `id|plaintext` bearer tokens stored as SHA-256 in `personal_access_tokens`, bcrypt `$2y$` hashes, and Laravel-style 422 `{ message, errors }` bodies (`ZodError` and `validationError()` are formatted by `middleware/errorHandler.js`). Throw `HttpError` for other statuses.
- Serverless constraints: the pool is cached per warm instance with `max: 3`; login rate limiting lives in the `login_attempts` table, not in memory.
- `db/schema.sql` is a dump of the live schema (`scripts/dump_schema.js`). There are no migrations; schema changes are applied to Supabase and should stay non-destructive. Foreign keys are `ON DELETE CASCADE`, so deleting a building removes its rooms, devices and complaints.

### Domain rules spread across controllers

- `perangkats.status` is derived state: a new complaint sets `Rusak`, scheduling maintenance sets `Maintenance`, and it returns to `Bagus` only on completion when nothing else is still active.
- Complaint status is `Menunggu` → `Diproses` → `Selesai`. Skipping straight to `Selesai` is rejected, and only an admin can reopen a finished one.
- One active complaint per user and device, enforced by an app check and the partial unique index `idx_pengaduans_active_user_device`.

## Frontend architecture

- Nearly all UI is in `src/App.jsx`: routing, role navigation, every page. Shared primitives are in `src/components/UI.jsx`.
- Routes are `/:role/*`. `technician` is a URL alias that redirects to `teknisi`.
- All HTTP goes through `src/services/*.js` on the shared axios instance in `services/api.js`, which attaches the token from `localStorage` and redirects to `/login` on 401.
- `context/AuthContext.jsx` and `data/mockData.js` are not imported anywhere; auth state lives in `App`.
- Dashboard charts are computed in `services/chartData.js` from the role-filtered `/pengaduan` list; the category comes from the `[Category | Prioritas: X]` prefix of `deskripsi`. Test: `node --test test/chartData.test.js`.
- Maintenance endpoints and service functions exist but `App.jsx` has no maintenance page.

## Deployment and config

- The CSP header, including the backend host in `connect-src`, is duplicated in root `vercel.json` and `frontend/vercel.json`. Change both together.
- CORS allows only origins listed in `FRONTEND_URL`.
- `VITE_` variables are baked in at build time, so changing them needs a redeploy.
- The READMEs disagree with each other on the Supabase pooler port (5432 vs 6543), and `backend-node/README.md` says 20 login attempts per IP while `middleware/rateLimit.js` allows 60. Trust the code and the deployed environment variables.

UI text and domain names are in Indonesian, with some English headings.
