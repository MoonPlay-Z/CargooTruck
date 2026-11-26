# Sin Retorno Vacío — Backend

Marketplace B2B / freelancer de carga completa (FTL) que elimina retornos vacíos
(*backhaul*) mediante corredores multi-estado, gestión de flotas empresariales,
trazabilidad en tiempo real, seguridad activa y custodia financiera (Escrow).

> **Estado de entrega:** **TODAS las fases implementadas** (0, 1, 1b, 2, 3, 4 y 5).
> Backend completo del monolito modular; pendientes sólo integraciones
> operativas externas (CAPTCHA, rotación de credenciales, consumidores FCM reales).

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Node.js 20 + NestJS 10 + TypeScript `strict: true` |
| Datos | PostgreSQL 16 + PostGIS 3.4 (`GEOGRAPHY`, SRID 4326) + TypeORM 0.3 |
| SQL nativo | `QueryRunner` para PostGIS y `SELECT ... FOR UPDATE` |
| Colas | BullMQ + Redis 7 (AOF) |
| Tiempo real | MQTT (Eclipse Mosquitto 2) + WS + FCM (adaptadores `Null*` en dev) |
| Tests | Jest + Testcontainers (PostGIS + Redis reales) |

## Arranque

```bash
cp .env.example .env
make up
```

`make up` construye e inicia frontend, API, PostGIS, Redis y Mosquitto. Las migraciones
SQL se aplican antes de iniciar la API. La web queda en `http://localhost:5173` y la
API en `http://localhost:3000`.

Para reiniciar la API y la web sin reiniciar la base de datos ni repetir migraciones:

```bash
make restart
```

El código de backend y frontend se monta para desarrollo con recarga automática.

### `JWT_SECRET`

El `.env` es local y está **gitignorado**; nunca se sube al repositorio. Genera un
secreto propio antes de arrancar:

```bash
openssl rand -hex 48          # 96 caracteres hexadecimales
# y pégalo en .env → JWT_SECRET=<valor>
```

- `src/config/configuration.ts` lo expone como `jwt.secret`; lo usan
  `JwtAuthGuard`, `JwtAccessTokenSigner` y `TelemetryGateway` (WS).
- Sin `.env` en desarrollo se usa `dev-only-insecure-secret` **sólo para dev**.
- En producción `envValidationSchema()` **falla el arranque** si el secreto tiene
  menos de 32 caracteres o es un valor por defecto/plantilla
  (`dev-only-insecure-secret`, `cambia-este-secreto-en-produccion`, `secret`,
  `changeme`). En producción inyéctalo desde el gestor de secretos de la
  plataforma, no desde un `.env` commiteado.
- **Rotarlo invalida todos los JWT emitidos**: los usuarios deben iniciar sesión
  de nuevo. Tras cambiarlo, recrea el contenedor para que relea `env_file`:
  `docker compose up -d --force-recreate --no-deps backend`.

Verificación:

```bash
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration      # requiere Docker en ejecución
```

## Estructura

```
src/
  config/                       entorno tipado y validado
  shared/
    domain/                     BaseEntity, AggregateRoot, StateMachine, VOs, errores
    application/                UseCase + puertos + tokens DI (sin NestJS)
    infrastructure/             DataSource, TransactionManager, PostGisHelper,
                                Outbox → BullMQ, migraciones SQL, adaptadores Null*
    presentation/               GlobalExceptionFilter, JwtAuthGuard, @CurrentActor
  modules/
    iam-kyc/                    domain / application / infrastructure / presentation
    identity-lookup/            domain / application / infrastructure / presentation
    trips/                      domain / application / infrastructure / presentation
    fleet-dispatch/             domain / application / infrastructure / presentation
    backhaul-engine/            domain / application / infrastructure / presentation
    bookings-escrow/            domain / application / infrastructure / presentation
    telemetry-security/         domain / application / infrastructure / presentation
test/                           unit / integration / fixtures
```

Regla de dependencias (forzada por ESLint): `domain/` no importa NestJS, TypeORM ni
librerías externas; `application/` sólo conoce interfaces; `infrastructure/` implementa;
`presentation/` inyecta por **token**.

## Identidad — claves naturales

| Tabla | PRIMARY KEY | Forma canónica |
|---|---|---|
| `users` | `cedula` | `^[VE][0-9]{6,9}$` |
| `legal_subjects`, `carrier_companies`, `shipper_profiles` | `rif` | `^[VEJGPC][0-9]{9}$` |
| `vehicles`, `trailers` | `plate` | `^[A-Z0-9]{5,10}$` |

- Normalización en el VO **y** en trigger `BEFORE INSERT OR UPDATE` (sin ella el `UNIQUE` no protege).
- Claves **inmutables**: trigger rechaza `UPDATE` de la PK. Las tablas append-only guardan
  un *snapshot* de texto (sin FK) para que una rectificación no reescriba la bitácora.
- El freelancer registra sólo su cédula; el RIF se deriva:
  `letra + lpad(dígitos, 8, '0') + dígito verificador`.
- El RIF del freelancer viene de **`data.rif` de api.cedula.com.ve** cuando hay `lookupId`.
  Como *fallback* offline se usa `ci_to_rif()` — algoritmo **verificado** del código GPLv3
  del proveedor (`get_data/registro_civil.js`), en
  `src/shared/domain/value-objects/rif-check-digit.ts`.

## Verificación externa de identidad (`identity-lookup`)

Plan **FREE USER**: 75 consultas/hora, incluye nombres/apellidos y RIF. La API **sólo
consulta cédulas de personas naturales**; el RIF jurídico `J-` se registra en modo
`MANUAL` y exige el documento `RIF` en KYC.

Flujo de **dos fases** (ninguna llamada HTTP dentro de `runInTransaction()`):

```
POST /identity/intent   → nonce opaco (TTL 5 min, un solo uso, sin consumo de cuota)
POST /identity/lookup   → { cedula, nonce } → datos precargados + lookupId (TTL 10 min)
POST /iam-kyc/freelance → { cedula, lookupId, ... } → consume el lookupId (GETDEL) y escribe
```

Defensas: nonce + rate limit por IP/documento + **guardia de cuota local 60/h**
(margen sobre 75) + cooldown ante `MAX_NUM_REQUEST` + caché **AES-256-GCM** (el AOF
de Redis está activo, así que jamás se guarda PII en claro). `ICaptchaPort` queda
listo para Turnstile/hCaptcha.

Degradación `optional`: si el proveedor cae o hay opt-out (`RECORD_NOT_FOUND`) el
registro continúa en `MANUAL`/`PENDING` y emite `IdentityLookupDeferredEvent` al
**Outbox** → relay → cola `identity-lookup-retry`. El reintento **nunca corrige el RIF**
(es inmutable): sólo enriquece `full_name` o marca `DISCREPANCY_REVIEW`, que
`ApproveEntityKycUseCase` bloquea.

Credenciales **sólo en `.env`** (`CEDULA_API_APP_ID`, `CEDULA_API_TOKEN`,
`IDENTITY_LOOKUP_SECRET`), redactadas en logs por `redactUrl()`. Verificación TLS
por defecto. CI nunca llama a la API real: fixtures sintéticos, sin token ni PII real.

> Verificación externa ≠ KYC: `identity_source` es independiente de
> `carrier_companies.verification_status`.

## Convenciones de integridad

- Todo movimiento de Escrow / reserva / asignación usa `TransactionManager.runInTransaction()`
  con `SET LOCAL app.current_company_id` y `SELECT ... FOR UPDATE` **ordenado por PK**
  (`COLLATE "C"`) para evitar deadlocks entre fases.
- Los eventos de dominio se persisten en `outbox_events` **dentro de la misma transacción**
  y un worker BullMQ los releva con `FOR UPDATE SKIP LOCKED`.
- Dinero: `NUMERIC(14,2)` en SQL y VO `Money` en centavos enteros. Comisión 8–12%
  descontada del payout; anticipo operativo 35%.
- PII: `GlobalExceptionFilter` nunca devuelve cédula/RIF/placa. Para salas WS, trazas y
  JWT de transporte se recomienda un `tenant_ref` opaco (`sha256(rif + pepper)`).

## Fase 2 · flota, viajes y retorno automático

- **`trips`** (`007_fleet_dispatch.sql`): `geography(LineString,4326)` + índice GIST,
  enum canónico de 11 estados, `max_detour_km` default 35, `operational_margin_min` 120.
- **`trip_assignments`**: bitácora auditable con
  `idx_one_active_assignment_per_trip (trip_id) WHERE is_active = TRUE` y trigger
  *close-only* (sólo desactivar). Proyección `trips.vehicle_id/driver_id` sincronizada
  en la misma transacción.
- **Trinomio** (`TrinomioValidator`, puro): pertenencia + `VERIFIED` en los 4 actores,
  `license_grade >= required_license_grade`, sin solapamiento `[start_at, adjusted_eta]`
  ni estados bloqueantes, y auto-asignación de `default_driver_id`.
- **Orden de bloqueo único** `trips → vehicles(plate) → carrier_company_members(id)`
  compartido por `AssignFleetUnitUseCase` y `ReassignFleetUnitUseCase` (anti-deadlock
  con Fase 3).
- **Relevo**: desactiva la asignación anterior, crea la nueva, libera/ocupa unidades y
  **conserva intactos contrato y Escrow**; emite `FleetUnitAssignedEvent`.
- **Retorno automático**: `CreateOneWayTripUseCase` → Outbox → relay → cola
  `backhaul-radar` → `GenerateBackhaulSlotProcessor`. Invierte B→A y los vértices
  (`ST_Reverse` vía `IRouteGeometryProvider`), calcula
  `return_available_at = original_eta + margen`, crea el `BACKHAUL` en `AVAILABLE_IDLE`
  heredando compañía y unidad asignada, y emite `BackhaulSlotCreatedEvent`.
  `idx_one_backhaul_per_parent` hace idempotente al worker.

## Fase 3 · matching, reserva atómica y Escrow

- **`shipment_requests`** (`008_bookings_escrow.sql`): publicada por `SHIPPER`,
  puntos `geography(Point,4326)` con GIST, ventana de pickup, `offered_price_usd`
  `NUMERIC(14,2)` y estados `OPEN/MATCHED/IN_PROGRESS/COMPLETED/CANCELLED`.
  Cierra las FKs diferidas de Fase 2 (`trips.shipment_request_id`).
- **Matching** (`FindCompatibleBackhaulsUseCase` + `MatchingRepository`): query
  PostGIS nativa con `ST_DWithin` en metros, `ST_LineLocatePoint` para
  `f_origin < f_dest` (DIRECTO / MULTI-ESTADO / INTRA-ESTADUAL sin retrocesos),
  `ST_Distance` para el desvío y ranking por desvío / cobertura / tarifa neta.
  Capacidad efectiva `COALESCE(tr.body_type, v.body_type)` + `LEAST(...)` para
  CHUTO+remolque, y rama `FLEET_POOL` para flotas sin unidad asignada.
  Se dispara vía Outbox al publicar carga **o** al crear un BACKHAUL.
- **Reserva atómica** (`ConfirmBackhaulBookingUseCase`): `FOR UPDATE` sobre
  `trips` y `shipment_requests`, re-validación dentro del lock, índices parciales
  únicos anti-doble-reserva. `UNIT_ASSIGNED` confirma de inmediato;
  `FLEET_POOL` da 30 min para `AssignFleetUnitUseCase`
  (`AdvancePoolBookingUseCase` confirma o expira).
- **Escrow**: comisión 8–12% **descontada del payout**, `net = gross - commission`,
  anticipo 35% del neto, `escrow_movements` / `balance_movements` append-only,
  CHECK de identidad contable. `ReleaseOperationalAdvanceUseCase` verifica la
  geocerca de carga con `IRouteGeometryProvider`; `CompleteDeliveryWithPodUseCase`
  valida guía firmada + PIN hasheado (scrypt) y acredita el saldo final;
  `WithdrawCarrierBalanceUseCase` + `CompanyRoleGuard` restringen retiros a
  `COMPANY_OWNER`.

## Fase 4 · state machine, detenciones y accidentes

- **`TripStateMachine`** (`trips/domain`, sobre la tabla canónica de 11 estados
  fijada en Fase 0): transiciones estrictas con
  `InvalidStateTransitionDomainError`, auto-transiciones al reportar otra parada
  estando pausado, y `RESUME` / `CLEAR_SECURITY` para reanudar.
- **Bitácora inmutable `trip_stop_events`** (`009_trip_stop_events.sql`): índice
  GIST, categorías `ROUTINE/INCIDENT/ACCIDENT/SECURITY`, trigger *close-only*
  (sólo `ended_at` + `actual_duration_min`), actores como snapshot de texto y
  **sin endpoints de edición/borrado**. `road_closure_reports` para cierres de vía.
- **`ReportStopEventUseCase`**: +30/+50/+420/+20 min de rutina, estimación de
  reparación, +90 min de G1 con fotos de vehículo y precintos; `ROAD_CLOSURE`
  alerta si ≥ 2 camiones distintos en 2 km / 30 min; propagación inteligente al
  BACKHAUL hijo (`FleetSwapSuggested` para flotas con repuesto,
  `ShipperReprogramSuggested` para freelancer o sin unidades).
- **Accidentes por grados**: G1 → `PAUSED_INCIDENT`; G2 → `OUT_OF_SERVICE` +
  liberación del retorno + `CargoRescueRequired` (GPS); G3 → `OUT_OF_SERVICE` +
  liberación + `escrow_ledger = DISPUTED_FROZEN` + alerta crítica.
- **`ResumeTripFromPauseUseCase`**: sustituye la estimación por la duración real
  (`ended_at − started_at`) y recalibra el `adjusted_eta` del viaje y del
  BACKHAUL vinculado (ETA + margen operativo).

## Fases

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Docker, esqueleto, `shared/`, migraciones base | ✅ |
| 1 | `iam-kyc`: identidad, tenants, flotas, KYC, guards | ✅ |
| 1b | `identity-lookup`: verificación/autocompletado, migración 006, caché cifrada, retry | ✅ |
| 2 | `fleet-dispatch`, `trips`, worker `generate-backhaul-slot` | ✅ |
| 3 | Matching PostGIS, reserva atómica, Escrow, POD | ✅ |
| 4 | `TripStateMachine`, `trip_stop_events`, accidentes G1/G2/G3, relevo preventivo | ✅ |
| 5 | Telemetría WS/MQTT, seguridad silenciosa, anomalías | ✅ |
| 1c | `rif-registry`: RIF jurídico (SENIAT), API 3 pasos CAPTCHA/consulta, migraciones 012+013 | ✅ |
| 1d | `iam-kyc`: KYC documental (carga, revisión ADMIN, consulta) | ✅ |
| 6 | `operations-readmodel`: `GET /operations/snapshot` + frontend sin datos de ejemplo | ✅ |

## Read-model operativo (`operations-readmodel`)

El frontend consultaba `src/lib/mock.ts` en 13 pantallas. Para sustituirlo por
datos reales **sin reescribir cada pantalla** se añadió un módulo de **sólo
lectura** que consolida en una única respuesta el estado de la operación:

```bash
GET /operations/snapshot        # JWT obligatorio (JwtAuthGuard)
→ { companyRif, generatedAt, counts,
    vehicles, trailers, members, trips, bookings, shipments,
    balance, balanceMovements, telemetry, anomalies,
    corridorBlocks, roadClosures, kyc }
```

- **Aislamiento multi-tenant**: `ADMIN` ⇒ `companyRif=null` (visión global);
  `SHIPPER` / `CARRIER_MEMBER` ⇒ `requireTenant(actor)` y TODAS las consultas
  filtran por `company_id` / `carrier_company_id` / subconsulta sobre `trips`.
- **Sólo `SELECT`**: no hay `runInTransaction()`, ni Outbox, ni escrituras.
  Las escrituras siguen en sus módulos de Fases 1–5 (`POST /bookings/confirm`,
  `POST /trips/:tripId/stops`, `POST /iam-kyc/documents`, …).
- Importes `NUMERIC` ⇒ siempre `string` (nunca `float`); coordenadas PostGIS
  ⇒ `ST_Y/ST_X` sobre `::geometry`; último punto por vehículo con
  `DISTINCT ON (vehicle_plate)`.
- `Promise.all` de 13 consultas acotadas (`LIMIT 100/200`), índices existentes.
- Test de integración (`operations-readmodel.integration.spec.ts`) sobre
  PostGIS efímero: dos tenants, ADMIN global y rechazo de actor sin tenant.

En el frontend, `src/lib/operations.functions.ts` valida la respuesta con Zod y
`src/lib/live-data.ts` la adapta a las formas que ya consumen las pantallas
(`trips`, `vehicles`, `alerts`, `bookings`, `threats`, …). Una sola `useQuery`
compartida (`useLegacyOperations`) sustituye los imports de `mock.ts` en
`/app`, `/app/viajes`, `/app/control`, `/app/escrow`, `/app/flota`,
`/app/remolques`, `/app/reservas`, `/app/rutas`, `/app/seguridad`,
`/app/anomalias`, `/app/espacio` y `/app/viajes/$tripId`. `mock.ts` queda sólo
para catálogos (`BODY_TYPES`, `LICENSES`) y formateadores (`usd`, `kg`).

> Las **acciones** de esas pantallas (confirmar reserva, retirar saldo, dar de
> alta un vehículo, reportar parada/amenaza) siguen siendo locales a la espera
> de cablear sus `POST`; la **lectura** ya es 100% real. El hero de la landing
> usa el póster JPG (el `truck_highway_forward.mp4` remoto devolvía 404).

## KYC documental (`iam-kyc`)

`ApproveEntityKycUseCase` exige documentos `APPROVED` y vigentes; hasta ahora no
había forma de crearlos por HTTP. La API expone el flujo completo:

```bash
# Transportista (JWT de COMPANY_OWNER / FLEET_DISPATCHER)
POST /iam-kyc/documents
  { "entityType":"CARRIER_COMPANY", "entityId":"V300542847",
    "documentType":"RIF", "contentType":"application/pdf",
    "issuedAt":"2026-01-01", "expiresAt":"2028-12-31" }
  → { documentId, uploadUrl, publicUrl, bucket, auditStatus:"PENDING_REVIEW" }

GET  /iam-kyc/documents?entityType=CARRIER_COMPANY&entityId=V300542847

# ADMIN
GET  /admin/kyc/documents                      # cola PENDING_REVIEW
POST /admin/kyc/documents/review
  { "documentId":"<uuid>", "decision":"APPROVED" }   # o REJECTED + rejectionReason
POST /admin/kyc/approve
  { "entityType":"CARRIER_COMPANY", "entityId":"V300542847" }
```

- `entityId` se normaliza **según el tipo**: `Rif` (COMPANY/SHIPPER), `Plate`
  (VEHICLE/TRAILER) o UUID (MEMBER, conservando sus guiones).
- **Aislamiento multi-tenant**: el actor sólo registra/consulta documentos de
  entidades de SU empresa (`CompanyMismatchDomainError` si no). El ADMIN revisa
  cualquier entidad.
- `presignUpload()` ocurre **fuera** de `runInTransaction()` (con S3 real es HTTP);
  `INSERT` + evento al Outbox **dentro**. `chk_exactly_one_subject` garantiza un
  único dueño por documento.
- Documentos obligatorios: empresa `RIF`+`CARGO_POLICY`, industria `RIF`,
  miembro `DRIVER_LICENSE`+`MEDICAL_CERT`, vehículo `RCV`+`VEHICLE_TITLE`,
  remolque `TRAILER_TITLE`.
- Un documento `REJECTED` **nunca** pasa a `APPROVED` como efecto colateral de
  aprobar el KYC (sólo se sellan los ya aprobados).
- En desarrollo el adaptador es `NullObjectStoragePort` (`null://upload/...`);
  en producción se sustituye el binding en `shared.module.ts`.

## Verificación de RIF de empresas (`rif-registry`)

Complementa a `identity-lookup`: las cédulas `V/E` siguen consultándose en
`api.cedula.com.ve`; los RIF jurídicos `J/G/P` se verifican contra el registro
oficial del SENIAT. **RIF canónico de validación: `J310156140`**
(`test/fixtures/company-rif.ts`), usado en "Registra tu empresa".
El endpoint SENIAT responde por **HTTPS** (`200`); `http://` sólo redirige (`302`).

### API en 3 pasos: separar el CAPTCHA de la consulta

Diseño tomado del hilo *"API consulta rif seniat Venezuela"* (La Web del
Programador). El único endpoint vigente es el formulario con CAPTCHA; un
`JSESSIONID` resuelto sirve para **N consultas** mientras no caduque por
**inactividad** (~15 min, hallazgo de Cems); la respuesta es
`text/html;charset=windows-1252`; y la **dirección fiscal NO está** en la
respuesta (sólo en el QR del comprobante físico).

```bash
# 1. MOSTRAR la imagen al operador (proxy de Captcha.jpg; guarda JSESSIONID
#    + cookiesession1 + cookies del WAF). Nunca se expone el Cookie al cliente.
GET  /rif-registry/captcha
  → { captchaId, imageBase64: "data:image/jpeg;base64,...", expiresAt, autoSolved }

# 2. El OPERADOR teclea EXACTAMENTE lo que ve. El CAPTCHA es case-sensitive
#    (`1ep2dn`, `1rve75`): NO se normaliza a mayúsculas ni se recorta.
POST /rif-registry/captcha/solve  { "captchaId": "...", "code": "1ep2dn" }
  → { captchaId, solved: true, expiresAt }

# 3. CONSULTAR N veces con la MISMA sesión (1 solo intento HTTP por llamada).
POST /rif-registry/lookup  { "rif": "J310156140" }
  → { lookupId, rif, outcome, legalName, registro, needNewCaptcha, expiresAt, fromCache }
```

- **Sin evasión automática de CAPTCHA**: no hay OCR, ni Tesseract/Imagick,
  ni descarga automática de `Captcha.jpg`, ni bucles infinitos, ni
  `set_time_limit(600)`. `ICaptchaReader` es el puerto OPCIONAL para *analizar*
  la imagen y es `NullCaptchaReader` **por defecto** ⇒ siempre intervención
  humana. Si el código no coincide, la sesión se **invalida** y
  `needNewCaptcha=true` (se pide imagen nueva; jamás se reintenta en bucle).
- `SENIAT_ENABLED=false` (default) ⇒ `NullRifRegistryProvider`: `GET /captcha`
  devuelve `503 SENIAT_UNAVAILABLE`, `POST /lookup` ⇒ `UNAVAILABLE`, y el
  registro de empresas degrada limpiamente a `MANUAL`. **Cero red en CI.**
- Un solo intento HTTP con timeout; cooldown; caché Redis; `lookupId` de un
  solo uso (`GETDEL`). En cooldown se sirve el último `FOUND` de la auditoría
  antes de dar `UNAVAILABLE` (*replicación de datos* del foro).
- `p_rif` se normaliza ("complete con ceros a la izquierda") y el DV se valida
  localmente con `hasValidRifCheckDigit()` **antes** de cualquier red.

**Dos calculadores separados a propósito**: `computeRifCheckDigit()`
(`ci_to_rif`, deriva RIF de cédula, residuo 1 ⇒ DV 1) y
`hasValidRifCheckDigit()` (regla SENIAT, residuos 0 y 1 ⇒ DV 0). No unificar.

El parser (`seniat-response.parser.ts`) extrae razón social, siglas,
`REGISTRO VENCIDO`/`ACTIVO`, actividad económica, condición y agente de
retención. Tolera los **paréntesis anidados** del HTML real
(`NOMBRE (SIGLAS) (NOMBRE (SIGLAS))`); ante cualquier cambio de maquetación
devuelve `null` y degrada, **nunca inventa datos**. Auditoría APPEND-ONLY en
`rif_registry_lookups` (migraciones `012` + `013`).

```bash
POST /iam-kyc/transport-company { ..., "rifLookupId": "<devuelto arriba>" }
```

`POST /iam-kyc/transport-company` autocompleta `legal_name` y marca
`legal_subjects.identity_source = EXTERNALLY_VERIFIED` cuando el lookup fue
`FOUND`; sin lookup usa el `legalName` del DTO y queda `MANUAL`.
`ApproveEntityKycUseCase` coteja la razón social contra la última auditoría
`rif_registry_lookups` y bloquea con `IdentityDiscrepancyError` si difiere.

> **Validación real (25/11/2026)**: con `SENIAT_ENABLED=true` y un CAPTCHA leído
> por un operador, `J310156140` devolvió `COMPU OFERTAS T&T, C.A.` (`ACTIVO`),
> y `J070339047` devolvió `SERVICIOS GAUNA, C.A.` / `SERGAUCA`, ambos con la
> **misma** sesión CAPTCHA. Los fixtures de test usan razones sociales ficticias.

## Fase 5 · telemetría, seguridad silenciosa y anomalías

- **Ingesta** (`010_telemetry_security.sql`): `vehicle_telemetry_logs` particionado
  por mes (índices GIST/BRIN), `TelemetryGateway` (Socket.io) y
  `MqttTelemetrySubscriber` (`telemetry/+`). Valida `driverId` contra la asignación
  **activa** en `trip_assignments`, actualiza `vehicles.current_location` /
  `last_heartbeat_at` y emite a salas aisladas: `trip:{tripId}` (industria),
  `company:{rif}` (OWNER/DISPATCHER) y `control-tower` (ADMIN).
- **Seguridad por 4 niveles**: N1 mantiene `IN_TRANSIT` y sube el muestreo GPS de
  30 s a **3 s** + zona de riesgo; N2 `PAUSED_INCIDENT` + verificación de
  precintos; N3 `SECURITY_ALERT` + **modo silencioso** (HTTP 200 `{status:'ok'}`
  neutro, cero eventos a la app del chofer) + liberación del BACKHAUL +
  `escrow_ledger = SECURITY_FROZEN` + alertas a Torre de Control/empresa/industria;
  N4 `SECURITY_ALERT → OUT_OF_SERVICE` + bloqueo del corredor con coordenadas.
- **Anomalías** (`AnomalyDetectorProcessor`, BullMQ `repeat` 60 s + lock Redis
  `SET NX`): desvío de ruta (`ST_Distance > max_detour_km*1000 + 2000`), parada
  no justificada (< 3 km/h sostenida ≥ 10 min sin pausa activa y fuera de
  geocercas seguras) y heartbeat perdido (> 8 min). `detectAnomalies` es una
  función pura; los resultados se registran en `anomaly_events` de forma idempotente.
