# CargooTruck

Plataforma **Sin Retorno Vacío**: emparejamiento de viajes de carga con retorno,
con verificación de identidad y KYC documental.

## Estructura

- `backend/` — API NestJS (TypeScript estricto, Clean Architecture / DDD ligero).
  PostgreSQL 16 + PostGIS 3.4, Redis + BullMQ, MQTT, Socket.IO, Outbox transaccional.
  Fases 0–5, `api.cedula.com.ve` (cédulas `V/E`), `rif-registry` (SENIAT, RIF `J/G/P`)
  y KYC documental (`compliance_documents`).
- `frontend/` — interfaz TanStack Start + Vite.
- `AGENTS.md`, `ESTRUCTURA_FRONTEND.md` — guías del repositorio.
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

## Verificación

```bash
cd backend
npm run typecheck && npm run lint && npm test && npm run build

cd ../frontend
npx tsc --noEmit && npm run lint && npm test && npm run build
```

> Los archivos `.env` están excluidos del repositorio. Usar `.env.example` como plantilla.
