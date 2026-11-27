# CargooTruck

> Plataforma de **emparejamiento de viajes de carga con retorno**, con
> verificación de identidad y **KYC documental**, **backhaul matching**,
> **pool booking**, **bookings + escrow**, **GPS + PostGIS** y
> **rastreo en vivo**. App web + app Android.

## Visión

> **Mover la carga por el camino más completo, no el más corto.** Unir cada
> viaje de ida con su retorno, con confianza verificable, para reducir km vacío
> y aumentar ingresos sin sacrificar seguridad. Una sola verdad (backend
> autoritativo), identidad real (cédula + RIF + KYC), money en céntimos + escrow,
> web + app Android, todo auditable y **humano siempre por encima**.
>
> Detalle completo en [`VISION.md`](VISION.md).

## Acerca del proyecto

**CargooTruck** conecta transportistas, choferes, cargadores y administradores
para mover carga eficientemente en ambos sentidos de una ruta: el viaje de ida
y el **retorno** (backhaul), reduciendo kilometraje vacío.

**Qué hace**

- **Identidad y KYC**: cédula venezolana `V/E`, RIF `J/G/P`, consulta a
  `api.cedula.com.ve`, RIF registry **SENIAT** (3 pasos con CAPTCHA humano,
  sin evasión; `rif-registry`), documentos KYC con revisión ADMIN
  (`compliance_documents`) y **flujo de acceso por OpenStreetMap** en backend
  (desactivado en la interfaz; próximo paso **Google/Apple**).
- **Gestión de flota**: empresas, choferes, vehículos (`CHUTO`, `GANDOLA`,
  `CAVA`; grados de licencia `3ER_GRADO`, `4TO_GRADO`, `5TO_GRADO`,
  `TITULO_SUPERIOR`).
- **Cargas y viajes**: publicar/reservar carga, propuestas, `MarketMatching`,
  **backhaul matching** (retorno dentro de kg/m³ libres, en orden), **pool
  booking**, `operations-readmodel`, espacios, tracking.
- **Bookings + escrow**: saldo **35%** por adelantado sobre el neto, `Money`
  en céntimos enteros (`NUMERIC(14,2)`, nunca floats), liquidaciones,
  `complete-delivery-with-pod`, outbox transaccional.
- **GPS + PostGIS**: `GEOGRAPHY`, SRID 4326, **Socket.IO** tiempo real,
  `/operations/snapshot`, mapa (Google con fallback **Leaflet + OSM** sin clave).
- **Anomalías**, workers (BullMQ, MQTT, outbox relay, backhaul/matching/pool).
- **App Android** (`mobile/android`): WebView a pantalla completa, splash
  propio, inicio directo en `/login`, **huella**, etc.

**Arquitectura**: backend **NestJS** + TypeScript estricto, **Clean
Architecture / DDD ligero** (`domain`/`application`/`infrastructure`/
`presentation`, sin acoplar `domain` a NestJS/TypeORM/pg), PostgreSQL 16 +
PostGIS 3.4, Redis + BullMQ, MQTT, **migraciones SQL propias** (`0XX_*.sql`,
checksums SHA-256; `synchronize:false`, `entities:[]`), **Outbox** + eventos
de dominio, `runInTransaction()`, nada de HTTP dentro de transacciones.
Frontend **TanStack Start + Vite** (SSR, server functions, cookie httpOnly
`srv_access_token`, `useLegacyOperations` sobre `/operations/snapshot`).
App Android **Java puro**, sin AndroidX.

**Idioma**: identificadores/ficheros en inglés; comentarios, tests, dominio y
documentación en **español**; constantes de dominio en español. Node 20.

## Estructura

- `backend/` — API NestJS (Clean Architecture / DDD ligero). PostgreSQL 16 +
  PostGIS 3.4, Redis + BullMQ, MQTT, Socket.IO, Outbox transaccional. Fases 0–5.
- `frontend/` — interfaz TanStack Start + Vite. 13 pantallas + `/login`.
- `mobile/android/` — app Android nativa (Java, Gradle 8.12 + AGP 8.9.1,
  `com.cargootruck.app`, sin dependencias externas). Ver § "App Android (APK)".
- `AGENTS.md`, `backend/.cursorrules`, `ESTRUCTURA_FRONTEND.md`, `STACK_CV.md`,
  `VISION.md`, `.github/` (contribuir, seguridad, código de conducta, plantillas)
  — guías del repositorio.
- `index.php` — referencia PHP original de consulta al SENIAT (sólo documental).

## Arranque del backend

```bash
cd backend
cp .env.example .env
npm install
docker compose up -d
npm run migration:run
npm run start:dev
```

## Arranque del frontend

`frontend/` es TanStack Start + Vite. Las server functions necesitan la URL del
backend en el **servidor** (nunca en el navegador):

```bash
cd frontend
npm install
# .env (gitignored): BACKEND_API_URL=http://localhost:3000
npm run dev
```

Con `docker compose -f backend/docker-compose.yml up -d` no hace falta: el
servicio `frontend` ya recibe `BACKEND_API_URL=http://backend:3000` y expone
`http://localhost:5173`, mientras la API queda en `http://localhost:3000`.

## Conexión a la API real

Todas las pantallas operativas consultan `GET /operations/snapshot` (JWT en
cookie HttpOnly `srv_access_token`) mediante `src/lib/operations.functions.ts`
+ `src/lib/live-data.ts`. Ya no se usan datos de ejemplo para flota, viajes,
cargas, reservas, escrow, telemetría, anomalías, seguridad ni KYC. Detalle en
`backend/README.md` → «Read-model operativo».

## Google Maps · `RefererNotAllowedMapError`

El SDK de Maps JavaScript se carga con una **clave de navegador** restringida por
referente HTTP. Si la consola muestra `RefererNotAllowedMapError` y
`Your site URL to be authorized: http://localhost:5173/...`, el problema **no es
del código**: la clave no tiene autorizado ese origen. En desarrollo **ya está
resuelto** con el fallback a OpenStreetMap; los pasos siguientes son sólo para
quien quiera conservar Google Maps.

1. En [Google Cloud Console → Credenciales](https://console.cloud.google.com/apis/credentials),
   edita la clave de la **Maps JavaScript API** y añade a *Restricciones de
   referente HTTP*:
   - `http://localhost:5173/*`
   - `http://127.0.0.1:5173/*`
   - `https://tu-dominio/*` (y `https://*.lovable.app/*` si usas el preview)
2. Habilita **Maps JavaScript API** en esa clave; los cambios tardan unos minutos.
3. Si la clave es la del conector de Lovable y no puedes editarla, crea una clave
   propia y ponla en `frontend/.env` como `VITE_GOOGLE_MAPS_BROWSER_KEY`
   (tiene prioridad). Plantilla en `frontend/.env.example`.

**Degradación automática (por defecto en local)**: `useMaps()` intenta Google y,
si la clave es rechazada, pasa sin intervención a **Leaflet + OpenStreetMap**,
que no necesita clave ni referente. En `localhost` ni siquiera se intenta la
clave del conector de Lovable (sólo autorizada para sus dominios de preview),
evitando el error en consola. El aviso «Google Maps no disponible · usando
OpenStreetMap» incluye el motivo y un botón *Reintentar*. En «Publicar carga»
además hay entrada **manual de latitud y longitud**, así que se puede publicar
incluso sin teselas. El cálculo de rutas (Routes API v2 vía server function) usa
otra clave de servidor y no se ve afectado por los referentes.

## QR de acceso del chofer

En la **torre de control** y en el **detalle de cada viaje** hay un QR que abre la
pantalla del chofer en el teléfono (`/app/viajes/<id>`, o `/app/gps` si no hay
viaje activo). Al escanearlo, si no hay sesión, `/login?next=...` devuelve al
chofer exactamente a ese viaje después de autenticarse.

Para que un teléfono pueda abrirlo en desarrollo local:

```bash
# backend/.env  (el compose usa esta variable para el binding del puerto)
FRONTEND_BIND=0.0.0.0

# frontend/.env  (URL alcanzable desde la LAN, NO localhost)
VITE_PUBLIC_APP_URL=http://192.168.1.10:5173
```

Después recrea los servicios: `docker compose -f backend/docker-compose.yml up -d`.
Si el enlace sigue apuntando a `localhost`, el propio QR muestra una advertencia:
`localhost` sólo existe dentro del equipo que sirve la web.

## Acceso con OpenStreetMap (desactivado en la interfaz)

> **Estado actual:** el botón **Entrar con OpenStreetMap** se retiró de `/login`
> y de la app móvil. Próximamente el acceso será con **Google** y **Apple**.
> El backend (`/auth/osm/*`, migración `014`, `OSM_ENABLED`) se conserva para
> reutilizar el patrón de OAuth: con `OSM_ENABLED=false` (valor actual) los
> endpoints responden 503 y no hay red.

El flujo que queda implementado en el backend usa OAuth 2.0 (authorization
code + `state`) y no sustituye la identidad del sistema: la cédula y el KYC
siguen siendo obligatorios. El vínculo OSM ↔ cédula vive en `osm_identities`.

1. Registra la aplicación en <https://www.openstreetmap.org/oauth2/applications>.
2. **Redirect URI exacta**: `http://localhost:5173/auth/osm/callback` en
   desarrollo (OSM no acepta comodines; `https://localhost` no sirve porque el
   servidor de Vite es HTTP) y `https://tu-dominio/auth/osm/callback` en producción.
3. Permisos mínimos: `openid` y `read_prefs`. No marques `write_api`,
   `write_blocks`, `write_diary`, `send_messages` ni ningún permiso de edición.
4. Copia las credenciales a `backend/.env` (gitignored):

```bash
OSM_ENABLED=true
OSM_CLIENT_ID=...
OSM_CLIENT_SECRET=...
OSM_REDIRECT_URI=http://localhost:5173/auth/osm/callback
OSM_SCOPES=openid read_prefs
```

5. Recrea el backend para que lea el `.env` y aplica la migración `014`:
   `docker compose -f backend/docker-compose.yml up -d --build`

Flujo: `POST /auth/osm/start` (state de un solo uso, guardado como SHA-256) →
OSM → `/auth/osm/callback` → `POST /auth/osm/exchange` (canje del `code` con el
secreto, sólo en el backend) → `POST /auth/osm/session` (JWT) o, si la cuenta no
está vinculada, un token de vinculación de 15 min que se consume automáticamente
al iniciar sesión o al terminar el registro. El navegador nunca ve el
`client_secret` ni el `access_token` de OSM.

Con `OSM_ENABLED=false` se usa `NullOsmOAuthClient`: cero red, el botón no
aparece y los endpoints responden 503.

> Si el secreto se compartió por un canal inseguro, regenéralo en OSM y
> actualiza `OSM_CLIENT_SECRET`; el valor viejo deja de funcionar al instante.

## App Android (APK)

`mobile/android/` es una app nativa mínima (Java, sin dependencias externas)
que abre la web de CargooTruck en un WebView a pantalla completa:

- Arranca directo en `/login` (sin landing) y muestra un splash propio con la
  foto del camión, la hora y la fecha de la app mientras carga.
- Si el servidor no responde, deja escribir otra dirección sin recompilar.

```bash
cd mobile/android
./gradlew :app:assembleDebug                     # URL por defecto: gradle.properties
./gradlew :app:assembleRelease -PappUrl=https://tu-dominio
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

La app **no** empaqueta la web: necesita el servidor accesible desde el teléfono
(misma red, `FRONTEND_BIND=0.0.0.0`). El callback de OAuth hacia `localhost` se
reescribe al host configurado, así que un login externo seguiría funcionando.

## Verificación

```bash
cd backend
npm run typecheck && npm run lint && npm test && npm run build

cd ../frontend
npx tsc --noEmit && npm run lint && npm test && npm run build
```

> Los archivos `.env` están excluidos del repositorio. Usar `.env.example` como plantilla.
