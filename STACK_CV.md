# Stack técnico — Sin Retorno Vacío / CargooTruck

> Documento para CV y portafolio. Datos verificados contra `package.json`,
> `docker-compose.yml`, las migraciones SQL y la suite de pruebas (26/11/2026).
> Proyecto: plataforma B2B de carga FTL con emparejamiento de retornos
> (*backhaul*), verificación de identidad, KYC documental, Escrow y seguridad activa.

---

## 1. Listo para pegar en el CV

### Línea de stack (cabecera / resumen)

**Backend:** Node.js 20 · TypeScript 5 (`strict`) · NestJS 10 · PostgreSQL 16 + PostGIS 3.4 · Redis 7 + BullMQ 5 · Socket.IO 4 · MQTT · JWT · TypeORM (SQL nativo) · Jest + Testcontainers · Docker Compose
**Frontend:** React 19 · TanStack Start / Router / Query 5 · Vite 8 · TypeScript 5 · Tailwind CSS 4 · Zod 4 · Radix UI · React Three Fiber · Vitest

### Entrada de experiencia (bullets)

- Diseñé e implementé un backend de **9 módulos de negocio** con **Clean Architecture / DDD ligero** (4 capas por módulo), dominio libre de framework e inyección de dependencias por tokens/interface, reforzada con reglas de ESLint por capa.
- Modelé el dominio logístico: **máquina de 11 estados de viaje**, matching de retornos con **PostGIS `GEOGRAPHY` SRID 4326**, reservas atómicas, Escrow, KYC documental y detección de anomalías; persistencia en **13 migraciones SQL versionadas** con checksum SHA-256.
- Garanticé consistencia transaccional con **Outbox transaccional → BullMQ**, `SELECT … FOR UPDATE` con orden de bloqueo fijo y un `TransactionManager` basado en `AsyncLocalStorage`; cero llamadas HTTP dentro de transacciones.
- Implementé **aislamiento multi-tenant** en todas las consultas, autenticación **JWT** en cookie HttpOnly, claves naturales inmutables (cédula, RIF, placa) y manejo de dinero en enteros/`NUMERIC(14,2)` sin floats.
- Integré servicios externos: `api.cedula.com.ve` (cédulas `V/E`) y registro **SENIAT** (RIF `J/G/P`) con CAPTCHA resuelto por operador, sin OCR ni evasión automática, con caché Redis, cooldown y degradación controlada.
- Conecté **13 pantallas** del frontend a un *read-model* real (`GET /operations/snapshot`) usando server functions, validación **Zod** y **React Query**, eliminando los datos de demostración sin reescribir las vistas.
- Sostuve **359 pruebas automatizadas** (333 backend + 26 frontend), incluyendo integración real sobre PostGIS 16-3.4 y Redis 7 efímeros con **Testcontainers**, además de `typecheck`, `lint` y `build` en CI local.

### Palabras clave (ATS)

`TypeScript` `Node.js` `NestJS` `PostgreSQL` `PostGIS` `Redis` `BullMQ` `Socket.IO` `MQTT` `Docker` `Clean Architecture` `DDD` `CQRS` `Outbox Pattern` `Multi-tenancy` `ACID` `JWT` `React` `TanStack Start` `Vite` `Tailwind CSS` `Zod` `Jest` `Testcontainers` `Vitest`

---

## 2. Detalle por capa

| Área | Tecnologías y versiones reales |
|---|---|
| **Runtime backend** | Node.js ≥20 (`node:20-alpine`), TypeScript 5.7 (`strict: true`), NestJS 10.4 (common, core, config, websockets, platform-express, platform-socket.io) |
| **Persistencia** | PostgreSQL 16 + PostGIS 3.4 (`postgis/postgis:16-3.4`), TypeORM 0.3 usado **sólo como `DataSource`** con SQL nativo (`synchronize:false`, `entities:[]`, sin decoradores), `pg` 8, PostGIS `GEOGRAPHY`/`ST_Distance`/`ST_MakePoint`/`ST_Y`/`ST_X` |
| **Colas / caché** | Redis 7 (`redis:7-alpine`, AOF), BullMQ 5.34 + ioredis 5; Outbox relay, workers de matching, pool-booking, anomalías (repeat 60 s + lock `SET NX`) |
| **Tiempo real** | Socket.IO 4.8 (`TelemetryGateway`, salas por tenant), MQTT 5 (`mqtt`, `eclipse-mosquitto:2`, tema `telemetry/+`) |
| **Seguridad / auth** | `jsonwebtoken` 9 (JWT en cookie HttpOnly), `class-validator` + `class-transformer`, validación de entorno (`JWT_SECRET` ≥32 chars en producción), guardas por rol global y rol de empresa |
| **Frontend** | React 19.2, TanStack Start 1.168 / Router 1.170 / Query 5.101, Vite 8, Nitro 3 (SSR), TypeScript 5.8, Tailwind CSS 4, Zod 4, Radix UI, React Hook Form, Lucide, Recharts, Sonner |
| **3D / mapas** | React Three Fiber 9 + drei 10 + three 0.187 (carga lazy, `ssr:false`), Google Maps JS + Routes API v2 vía server function (claves sólo en servidor) |
| **Infra** | Docker Compose (postgis, redis, mosquitto, migrate, backend, frontend), volúmenes con nombres de proyecto, healthchecks, migraciones idempotentes |
| **Calidad** | ESLint 9 (flat config, límites de capa), Prettier 3, Jest 29 + ts-jest, Testcontainers 10, Vitest 4 + Testing Library + jsdom |
| **Externos** | `api.cedula.com.ve` (identidad), SENIAT `BuscaRif` (RIF, parseo `windows-1252` con `TextDecoder`), S3 presign, FCM — estos tres últimos con adaptadores `Null*` |

---

## 3. Patrones y decisiones de arquitectura

- **4 capas por módulo** (`domain/`, `application/`, `infrastructure/`, `presentation/`); ESLint prohíbe importar NestJS/TypeORM/pg/BullMQ en `domain/` e `infrastructure/` desde `application/`.
- **Inyección por token** (`Symbol`) e interfaces; nunca clases concretas entre capas. `no-explicit-any`, `interface` sobre `type`, argumentos sin usar con `_`.
- **Outbox transaccional**: cada escritura y su evento de dominio se confirman en la misma transacción; el relay publica en BullMQ. `safeJobId(prefix, value)` porque BullMQ no admite `:` en `jobId`.
- **ACID**: `SELECT … FOR UPDATE` con orden de bloqueo fijo para evitar *deadlocks*; `TransactionManager` con `AsyncLocalStorage`; **prohibido HTTP dentro de `runInTransaction()`**.
- **Multi-tenancy**: `companyId` (RIF) en el `ActorContext` derivado del JWT; todos los repositorios filtran por tenant, salvo la visión global de `ADMIN`.
- **CQRS ligero**: `operations-readmodel` concentra 13 consultas de sólo lectura (`Promise.all`, `DISTINCT ON`, `LIMIT`) separado de los módulos de escritura.
- **Dinero exacto**: `Money` en centavos enteros / `NUMERIC(14,2)`; nunca punto flotante.
- **Migraciones SQL manuales** en orden de fichero, con checksum SHA-256 en `schema_migrations`; editar una ya aplicada lanza error.
- **Resiliencia**: un solo intento HTTP con timeout, caché Redis, cooldown, `lookupId` de un solo uso (`GETDEL`) y degradación a `MANUAL`/`PENDING` cuando el proveedor externo no está disponible.
- **Validación de dígito verificador** de RIF con dos calculadores separados a propósito (regla `ci_to_rif` vs. regla SENIAT), auditoría APPEND-ONLY.

---

## 4. Métricas verificables

| Métrica | Valor |
|---|---|
| Módulos de negocio (backend) | 9 |
| Archivos TypeScript en `backend/src` | 219 |
| Migraciones SQL versionadas | 13 (`001`–`013`) |
| Rutas HTTP declaradas en controladores | 20 |
| Estados de la máquina de viaje | 11 |
| Clases de eventos de dominio | 41 |
| Pruebas backend | **333** en 33 suites (unitarias + integración) |
| Pruebas frontend | **26** en 6 suites |
| Pantallas migradas de mock a API real | 13 |
| Verificación completa | `typecheck` → `lint` → `test` → `build` en ambos proyectos |

---

## 5. Alcance real (para entrevistas)

Incluir esto evita sobrevender el proyecto y suele jugar a favor en la entrevista técnica:

- **Adaptadores `Null*`**: FCM, S3 (presignado simulado) y las integraciones externas reales no están cableadas; SENIAT está desactivado por defecto (`SENIAT_ENABLED=false`) para que CI no haga red.
- **Escrituras del panel**: la lectura es 100% real, pero acciones como confirmar reserva, retirar saldo, dar de alta vehículos/miembros/remolques o reportar paradas/amenazas siguen siendo locales a la espera de cablear sus `POST`.
- **Telemetría en vivo**: el gateway Socket.IO existe, pero el panel sondea el read-model en vez de suscribirse.
- **Estado**: monolito modular de desarrollo con datos de prueba; no es un despliegue en producción.

---

## 6. Versión corta en inglés (opcional)

> **Sin Retorno Vacío** — Full-stack TypeScript marketplace for FTL freight with automated backhaul matching. Built a modular **NestJS 10 / Node 20** backend (Clean Architecture + DDD, transactional Outbox with BullMQ/Redis, PostgreSQL 16 + PostGIS 3.4, multi-tenant isolation, ACID `FOR UPDATE`, JWT) and a **React 19 / TanStack Start** frontend wired to a live read-model via Zod-validated server functions. 13 SQL migrations, 20 HTTP routes, 11-state trip state machine, **359 automated tests** (Jest + Testcontainers + Vitest), Docker Compose, ESLint layer boundaries.
