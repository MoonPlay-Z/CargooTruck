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

## Verificación

```bash
cd backend
npm run typecheck && npm run lint && npm test && npm run build

cd ../frontend
npx tsc --noEmit && npm run lint && npm test && npm run build
```

> Los archivos `.env` están excluidos del repositorio. Usar `.env.example` como plantilla.
