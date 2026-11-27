# Seguridad

## Reportar una vulnerabilidad
No abras un issue público con detalles. Reporta de forma privada a los
mantenedores del repositorio (GitHub Security Advisories / contacto privado).
Te responderemos con confirmación, evaluación y plan; agradecemos divulgación
responsable. No exfiltres datos, no accedas a sistemas que no son tuyos, no
degrades servicios.

## Alcance
App web, API NestJS, app Android, migraciones, integraciones (SENIAT, cédula,
KYC, mapas, pagos/escrow, MQTT, Redis, PostgreSQL/PostGIS).

## Reglas internas
- `.env` gitignored; nunca subir secretos. `backend/.env.example` sólo plantilla.
- `JWT_SECRET` ≥32 aleatorios en producción; `openssl rand -hex 48`.
- **Cédula/KYC/RIF/SENIAT**: sin evasión de CAPTCHA; sin crear usuarios sin
  cédula; `osm_identities` no sustituye identidad; secretos de proveedor nunca
  al cliente; cookies `srv_access_token` **httpOnly**.
- **App Android**: sin contraseña almacenada; sesión persistida por
  `CookieManager`; huella no expone secreto; permisos mínimos; `allowBackup=false`.
- Si algo parece haber filtrado un secreto: **rótalo** (rotar `JWT_SECRET`
  invalida JWT; recrear contenedores) y **no lo reimprimas**.
