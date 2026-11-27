# AGENTS.md — CargooTruck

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

## Acceso con OpenStreetMap — `backend/src/modules/iam-kyc/` (sin entrada en la UI)
- El botón de `/login` y el callback del frontend se eliminaron: el acceso será con **Google** y **Apple**. Queda el backend (`OSM_ENABLED=false` en `.env`, endpoints en 503) como referencia del patrón OAuth.
- OAuth 2.0 authorization code + `state` (SHA-256, un solo uso, TTL 10 min). Endpoints: `GET /auth/osm/availability`, `POST /auth/osm/start`, `POST /auth/osm/exchange`, `POST /auth/osm/session`, `POST /auth/osm/link` (JWT), `GET /auth/osm/status` (JWT).
- La identidad sigue siendo `users.cedula`: OSM sólo es un método de acceso. `osm_identities` (migración `014`) vincula `osm_user_id` ↔ `user_cedula`; nunca se crean usuarios sin cédula.
- El `client_secret` y el `access_token` de OSM no salen del backend; el frontend recibe la sesión en cookie httpOnly.
- `OSM_ENABLED=false` ⇒ `NullOsmOAuthClient` (cero red, endpoints 503, botón oculto). `OSM_ENABLED=true` exige `OSM_CLIENT_ID`/`OSM_CLIENT_SECRET` (validado en `env.validation.ts`).
- La `OSM_REDIRECT_URI` debe coincidir EXACTA con la registrada en openstreetmap.org; en local es `http://localhost:5173/auth/osm/callback` (el dev server es HTTP).

## App Android — `mobile/android/`
- App nativa mínima en **Java** (sin AndroidX ni Capacitor): `MainActivity` monta un `WebView` a pantalla completa y carga la web de CargooTruck. Compila con Gradle 8.12 + AGP 8.9.1, `compileSdk 36`, `minSdk 26`.
- Arranca en `/login` (no hay landing en la app) y muestra un splash propio (`drawable-nodpi/splash_truck.jpg`) con reloj/fecha y barra de carga hasta `onPageFinished`.
- `targetSdk 36` fuerza edge-to-edge: las barras se ocultan en `enterFullscreen()` (después de `setContentView`) y sólo se reserva el inset del teclado.
- URL del servidor: `-PappUrl=...` al compilar o el campo de la pantalla de error (se guarda en `SharedPreferences`). La app no empaqueta la web: necesita el servidor alcanzable.
- `handleUrl()` reescribe `http://localhost:5173/...` (callback OAuth) al host configurado y manda `tel:`/`mailto:`/`whatsapp:` al sistema.

### Inicio con huella (`mobile/android/.../BiometricAuth.java` + `BiometricConfig.java`)
- API de plataforma `android.hardware.biometrics.BiometricPrompt` (API 28+, **sin AndroidX**); permiso `android.permission.USE_BIOMETRIC` (+`USE_FINGERPRINT` API 26-27).
- "Iniciar sesión con huella" restaura la **sesión web ya persistida** (`srv_access_token` httpOnly en `CookieManager`); **no se guarda la contraseña**; el backend revalida con `/auth/me`, si expiró vuelve a `/login`. En éxito carga `/app`; en error/cancelación/no soportado → `/login`.
- **Parámetros**: `BiometricConfig.PREF_ENABLED` (`biometric_login_enabled`, def. false), `PREF_REQUIRE_CONFIRMATION` (`setConfirmationRequired`, def. false), `PREF_INVALIDATED_ON_ENROLLMENT`, `PREF_ASKED_AFTER_LOGIN`, `AUTH_BIOMETRIC_STRONG` (0x000F, `setAllowedAuthenticators` API 30+), `MIN_API=28`, `TITLE_*`/`NEGATIVE_*`, `POST_LOGIN_PATH=/app`, `FALLBACK_PATH=/login`. Puente web `window.CargooTruckBiometric` (`isSupported/isAvailable/isEnabled/setEnabled/login/enable/status`).
- **Validaciones**: `canAuthenticate()` → `BiometricStatus` (`SUCCESS`, `NO_HARDWARE`, `HW_UNAVAILABLE`, `NONE_ENROLLED`, `SECURITY_UPDATE_REQUIRED`, `UNSUPPORTED`, `UNKNOWN`); mapea `BiometricManager` (`BIOMETRIC_SUCCESS/ERROR_*`) y, API 28, `FingerprintManager.isHardwareDetected`/`hasEnrolledFingerprints`; `canUseBiometricLogin`. `try/catch SecurityException|RuntimeException`. Callback `onSucceeded/onFailed/onError`; `CancellationSignal`; botón negativo; `onFailed` (huella no reconocida) deja reintentar; fallo → contraseña.
- Tras login con contraseña en `/app`, ofrece activar huella una vez (`askedAfterLogin`).

## Code conventions (enforced / easy to miss)
- ESLint (`eslint.config.mjs`) forbids `domain/` imports of NestJS/TypeORM/pg/bullmq/ioredis/class-validator and forbids `application/` → `infrastructure/`. Inject across layers by **token/interface**, never concrete classes.
- `no-explicit-any` is an error; prefer `interface` over `type` (`consistent-type-definitions`); unused args must start with `_`.
- Hard rules (full detail in `.cursorrules`): no HTTP inside `runInTransaction()`; every DB write and domain event goes through `runInTransaction()` and the transactional Outbox (never enqueue before commit); BullMQ `jobId` cannot contain `:` → use `safeJobId(prefix, value)`.
- Language: identifiers/filenames in English; domain constants stay Spanish (`CHUTO`, `GANDOLA`, `CAVA`, `3ER_GRADO`); comments, README and tests in Spanish.
