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

**Check a test's target before running it.** `run_security_suite.js` connects straight to the database in `DATABASE_URL` and inserts, updates and deletes rows. Ask the user before running it. Git history still contains an old production connection string; never reuse or copy it.

The production frontend is `https://rpl-uts-frontend.vercel.app`, the API `https://backend-node-weld.vercel.app/api`.

## Backend architecture

- Entry points: `src/server.js` (local) and `api/index.js` (Vercel serverless); both use `src/app.js`.
- `src/routes/api.js` is the single route table, all under `/api`, with role guards declared per route. Controllers hold the SQL and Zod schemas directly; there is no model or service layer.
- Roles are `admin`, `teknisi`, `user`. Shared routes (e.g. `/pengaduan`, `/maintenance`) also filter rows by role inside the controller, so a new endpoint needs both the route guard and the ownership filter.
- The API is a port of a Laravel/Sanctum backend and **keeps its contract**: `id|plaintext` bearer tokens stored as SHA-256 in `personal_access_tokens`, bcrypt `$2y$` hashes, and Laravel-style 422 `{ message, errors }` bodies (`ZodError` and `validationError()` are formatted by `middleware/errorHandler.js`). Throw `HttpError` for other statuses.
- Serverless constraints: the pool is cached per warm instance with `max: 3`; login rate limiting lives in the `login_attempts` table, not in memory.
- `db/schema.sql` is a dump of the live schema (`scripts/dump_schema.js`). There are no migrations; schema changes are applied to Supabase and should stay non-destructive. Foreign keys are `ON DELETE CASCADE`, so deleting a building removes its rooms, devices and complaints.

### Domain rules spread across controllers

- `perangkats.status` is derived state: a new complaint sets `Rusak`, scheduling maintenance sets `Maintenance`, and it returns to `Bagus` only on completion when nothing else is still active.
- Complaint status is `Menunggu` → `Diproses` → `Selesai`; there is no `Ditolak` (the lecturer rejected it). Skipping straight to `Selesai` is rejected, except that an admin may close an invalid report from `Menunggu` if a note is given. Only an admin can reopen a `Selesai` ticket. `Selesai` blocks reassignment and inspection.
- A reporter can cancel (delete) their own `Menunggu` complaint with `DELETE /pengaduan/:id`; `refreshDeviceStatus` in `pengaduanController.js` recomputes the device status.
- `pengaduans` has `kategori`, `prioritas` and `foto` columns. Older rows only carry the `[Category | Prioritas: X]` prefix in `deskripsi`, so the frontend falls back to it (`services/chartData.js`). `foto` is a base64 data URL (jpeg/png/webp, about 1 MB max, shrunk in the browser); only `GET /pengaduan/:id` returns it. `db/revisi_2026_12.sql` adds the columns and closes old `Ditolak` rows; it has not been applied to Supabase.
- `PUT /me/password` lets any role change their own password and signs out their other sessions.
- One active complaint per user and device, enforced by an app check and the partial unique index `idx_pengaduans_active_user_device`.

## Frontend architecture

- Nearly all UI is in `src/App.jsx`: routing, role navigation, every page. Shared primitives are in `src/components/UI.jsx`.
- Routes are `/:role/*`. `technician` is a URL alias that redirects to `teknisi`.
- All HTTP goes through `src/services/*.js` on the shared axios instance in `services/api.js`, which attaches the token from `localStorage` and redirects to `/login` on 401.
- Auth state lives in `App`; there is no context provider.
- Dashboard charts are computed in `services/chartData.js` from the role-filtered `/pengaduan` list; the category comes from the `kategori` column (older rows: the `[Category | Prioritas: X]` prefix of `deskripsi`). Test: `node --test test/chartData.test.js`.
- `MaintenancePage` serves admin (create schedules) and teknisi (record results). Admin and teknisi dashboards pop up a reminder for schedules in the next 7 days; teknisi see only their own.
- `GET /perangkats/:id` returns complaint and maintenance history to admins only.

## Deployment and config

- The CSP header, including the backend host in `connect-src`, is duplicated in root `vercel.json` and `frontend/vercel.json`. Change both together.
- CORS allows only origins listed in `FRONTEND_URL`.
- `VITE_` variables are baked in at build time, so changing them needs a redeploy.
- The READMEs disagree with each other on the Supabase pooler port (5432 vs 6543), and `backend-node/README.md` says 20 login attempts per IP while `middleware/rateLimit.js` allows 60. Trust the code and the deployed environment variables.

UI text and domain names are in Indonesian, with some English headings.
