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

## Verificación

```bash
cd backend
npm run typecheck && npm run lint && npm test
```

> Los archivos `.env` están excluidos del repositorio. Usar `.env.example` como plantilla.
