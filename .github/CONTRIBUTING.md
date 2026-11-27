# Contribuir a CargooTruck

Gracias. Lee [`AGENTS.md`](../AGENTS.md), [`backend/.cursorrules`](../backend/.cursorrules)
(reglas de arquitectura + dominio en español) y [`VISION.md`](../VISION.md).

## Idioma
Identificadores y nombres de archivo en **inglés**; comentarios, tests, README,
documentación y constantes de dominio en **español**. Constantes de dominio
españolas: `CHUTO`, `GANDOLA`, `CAVA`, `3ER_GRADO`, `4TO_GRADO`, `5TO_GRADO`,
`TITULO_SUPERIOR`.

## Reglas duras (no romper)
- **Sin atajos**: no hacer tests pasar rompiendo código, no silenciar errores, no
  datos falsos. Decir qué se hizo y qué no.
- Backend Clean Architecture/DDD; `domain` sin NestJS/TypeORM/pg/bullmq/ioredis/
  class-validator; `application` no importa `infrastructure`; inyección por
  token/interfaz. `no-explicit-any` prohibido; preferir `interface`.
- **No HTTP dentro de `runInTransaction()`**; toda escritura + evento de dominio
  vía `runInTransaction()` + **Outbox** (nunca encolar antes del commit); BullMQ
  `jobId` sin `:` → `safeJobId`.
- **Migraciones SQL propias** `0XX_*.sql`; `synchronize:false`; no editar
  migración ya aplicada (añadir nueva numerada); checksums SHA-256.
- **Money** `NUMERIC(14,2)` / `Money` en céntimos enteros; nunca floats.
- **RIF SENIAT**: sin evasión de CAPTCHA; `TextDecoder('windows-1252')`; una
  solicitud acotada; HTTPS.
- App Android sin AndroidX; permisos mínimos; no guardar contraseña; huella
  restaura sesión persistida.

## Verificación (orden)
Backend desde `backend/`: `npm run typecheck` → `npm run lint` → `npm run test:unit`
→ `npm run test:integration` (integración necesita Docker daemon; Testcontainers).
Frontend desde `frontend/`: `npx tsc --noEmit` → `npm run lint` → `npm test` →
`npm run build`. Android: `cd mobile/android && ./gradlew :app:assembleDebug`.
Node 20.

## Flujo
1. Rama desde `main`. Commits claros (`feat/fix/docs/chore(...)`, español).
2. No subas `.env`, secretos, `node_modules`, `dist`, APKs, `local.properties`.
3. No reescribas historia pública (no force-push/amend/squash en `main`).
4. Tests en `test/unit` / `test/integration`, nunca junto a `src/`.

## Estilo
Prettier; comentarios útiles en español; `_` para args sin usar.
