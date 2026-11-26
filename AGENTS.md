# AGENTS.md — Sin Retorno Vacío

## Where the code is
- The repo root contains `backend/` and `frontend/`. Run the backend commands below from `backend/`.
- `backend/dist/` is compiled output (gitignored) but is present in the working tree — never edit it; edit `src/` and rebuild.
- Node 20 required (`engines: >=20`; Docker images use `node:20-alpine`).

## Read these first
- `backend/.cursorrules` — authoritative architecture + domain rules, written in Spanish. It's a Cursor file, so **read it explicitly** rather than assuming your harness auto-loaded it.
- `backend/README.md` — per-phase domain model and business rules.
- Trust executable sources over prose: `eslint.config.mjs` (layer boundaries), `package.json` (scripts), the SQL migrations.

## Setup & commands (from `backend/`)
```bash
cp .env.example .env
npm install
docker compose up -d          # postgis 16-3.4 / redis 7 / mosquitto
npm run migration:run         # apply versioned SQL migrations
npm run start:dev
```
Full verification (README order): `npm run typecheck` → `npm run lint` → `npm run test:unit` → `npm run test:integration`.
- `npm run build` emits `dist/`; `npm start` runs `dist/main.js`.
- No `format` script exists; `.prettierrc` is config only.

Single test (tests live in `test/unit/` / `test/integration/`, **never** beside `src/`):
```bash
npx jest --config jest.config.ts --selectProjects unit --runInBand test/unit/value-objects.spec.ts
```
`jest.config.ts` defines two `projects` (`unit`, `integration`); `npm test` runs both with `--runInBand`.

## Testing quirks
- `test:integration` needs a running **Docker daemon** but NOT `docker compose up`: `test/helpers/test-database.ts` starts its own ephemeral PostGIS 16-3.4 + Redis 7 via Testcontainers and applies all `0XX_*.sql` directly (no checksum table). 180 s timeout, single worker.
- `test:unit` is pure (no Docker). Path aliases `@config/* @shared/* @modules/* @test/*` are mapped in both `tsconfig.json` and `jest.config.ts`.

## Persistence / migrations (NOT TypeORM migrations)
- Schema is hand-written SQL in `src/shared/infrastructure/persistence/migrations/0XX_*.sql`, applied in filename order by `npm run migration:run`.
- `data-source.ts` uses `synchronize: false`, `entities: []`, `migrations: []`. Repos use raw `QueryRunner` + native SQL (PostGIS `GEOGRAPHY`, SRID 4326). Don't add TypeORM entities/decorators.
- `run-migrations.ts` stores SHA-256 checksums in `schema_migrations`; **editing an already-applied migration throws**. Add a new numbered file instead.
- Money: `NUMERIC(14,2)` in SQL / `Money` VO in integer cents — never floats.

## Runtime gotchas
- Background workers (outbox relay, backhaul/matching/pool-booking, anomaly detector, MQTT subscriber) are started in `main.ts` **only** when `OUTBOX_RELAY_ENABLED=true` or identity lookup is enabled. Off by default, so the API boots without Redis in dev — set `OUTBOX_RELAY_ENABLED=true` in `.env` to exercise queues.
- Dev can start with **no `.env`** (built-in defaults, dev-only JWT secret). Production requires `JWT_SECRET` with **≥32 random chars** and rejects known defaults/placeholders; `CEDULA_API_APP_ID/TOKEN` + `IDENTITY_LOOKUP_SECRET` are required unless `CEDULA_API_MODE=off`. Validation lives in `src/config/env.validation.ts`; read env only through `src/config/configuration.ts` (exception: `main.ts` bootstrap and the migration script, which use `dotenv` directly). `.env` is gitignored — never commit it. Generate with `openssl rand -hex 48`; rotating it invalidates all issued JWTs and requires recreating the compose `backend` container so it re-reads `env_file`.
- FCM / S3 / MQTT use `Null*` adapters by default; real external integrations are not wired.

## RIF registry (SENIAT) — `backend/src/modules/rif-registry/`
- Three-step API: `GET /rif-registry/captcha` (show image) → `POST /rif-registry/captcha/solve` (operator types the case-sensitive code) → `POST /rif-registry/lookup` (N queries reusing one `JSESSIONID`). Full details in `.cursorrules` / `README.md`.
- `SENIAT_ENABLED=false` by default ⇒ `Null*` adapters, zero network; `GET /captcha` = 503, `POST /lookup` = `UNAVAILABLE`, company registration degrades to `MANUAL`.
- No CAPTCHA evasion: `ICaptchaReader` is `NullCaptchaReader` by default (no OCR/Tesseract). One bounded HTTP attempt per lookup; a wrong code invalidates the session instead of retrying.
- SENIAT replies `text/html;charset=windows-1252` and HTTPS only (`http://` returns 302). Parse with `TextDecoder('windows-1252')`, never `response.text()`.
- Migrations `012_rif_registry.sql` + `013_rif_registry_status.sql`; `rif_registry_lookups` is APPEND-ONLY. Canonical validation RIF: `J310156140`.

## KYC documental — `backend/src/modules/iam-kyc/`
- `POST /iam-kyc/documents` (JWT, presignado + `PENDING_REVIEW`) → `POST /admin/kyc/documents/review` (ADMIN) → `POST /admin/kyc/approve`. Also `GET /iam-kyc/documents` and `GET /admin/kyc/documents` (pending queue).
- `ApproveEntityKycUseCase` requires `MANDATORY_DOCUMENTS` already `APPROVED` and not expired. A `REJECTED` document is never auto-approved.
- `entityId` is normalized by entity type (Rif / Plate / member UUID); tenant isolation via `assertDocumentAccess()` in `application/kyc-document-access.ts`.
- Storage presign (HTTP with real S3) must stay outside `runInTransaction()`; the INSERT and Outbox event go inside.

## Code conventions (enforced / easy to miss)
- ESLint (`eslint.config.mjs`) forbids `domain/` imports of NestJS/TypeORM/pg/bullmq/ioredis/class-validator and forbids `application/` → `infrastructure/`. Inject across layers by **token/interface**, never concrete classes.
- `no-explicit-any` is an error; prefer `interface` over `type` (`consistent-type-definitions`); unused args must start with `_`.
- Hard rules (full detail in `.cursorrules`): no HTTP inside `runInTransaction()`; every DB write and domain event goes through `runInTransaction()` and the transactional Outbox (never enqueue before commit); BullMQ `jobId` cannot contain `:` → use `safeJobId(prefix, value)`.
- Language: identifiers/filenames in English; domain constants stay Spanish (`CHUTO`, `GANDOLA`, `CAVA`, `3ER_GRADO`); comments, README and tests in Spanish.
