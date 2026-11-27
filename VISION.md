# Visión — CargooTruck

## En una frase

**Mover la carga por el camino más completo, no el más corto**: unir cada viaje
de ida con su retorno, con confianza verificable, para que ningún kilómetro —ni
ninguna carga— quede vacío, y para que transportistas, choferes, cargadores y
empresas ganen más con menos desgaste.

## Contexto

Venezuela necesita logística de carga que funcione con realidades propias: red
vial mixta, cédula `V/E`, RIF `J/G/P`, transportistas independientes, chuto y
gandola, pagos por adelantado con escrow, y mercados locales. CargooTruck nace
para resolver el **kilometraje vacío** y la **confianza** a la vez.

## Hacia dónde vamos

1. **Backhaul máximo.** Reducir km vacío emparejando retornos dentro de kg/m³
   libres, en orden, sin sacrificar seguridad. Mercado + pool + matching.
2. **Confianza de primera.** Identidad verificada (cédula + RIF SENIAT + KYC
   documental), GPS PostGIS + rastreo en vivo, escrow, POD, anomalías. Cada
   movimiento auditable (Outbox + migraciones + tests). Nada se finge.
3. **Acceso simple, seguro.** Login por cédula/email + contraseña; **Google /
   Apple**; huella/biométrica en móvil; OSM hoy sólo como backend reutilizable.
   La cédula sigue siendo la identidad; nunca se crean usuarios sin ella.
4. **Web + móvil, misma verdad.** Una sola API (`/operations/snapshot`, server
   functions); web TanStack Start; app Android nativa que carga la misma web;
   sin duplicar reglas de negocio. Backend autoritativo en dinero/KYC/matching.
5. **Operación en el país.** Español, constantes de dominio en español, money
   en céntimos (`NUMERIC(14,2)`), SENIAT sin evasión de CAPTCHA, datos del
   usuario seguros (cookies httpOnly, no contraseñas en el móvil, Keystore).
6. **Sostenible.** Clean Architecture/DDD, límites de capas, sin hacks, tests,
   migraciones inmutables, `runInTransaction`+Outbox, humanos siempre pueden
   revisar/corregir (también la app: logs visibles, sin ocultar acciones).

## Para quién

- **Transportistas y empresas** de transporte de carga en Venezuela (y regional).
- **Choferes**: trabajo claro, rastreo, pago; sin km vacío.
- **Cargadores**: publicar carga, elegir, escrow, ver POD.
- **Administradores/ADMIN**: KYC, RIF, flota, operaciones, anomalías.

## No es

- No sustituye cédula/KYC/legal. No evade CAPTCHA/SENIAT. No promete money sin
  escrow real. No sustituye a conductores humanos ni a la autoridad.

## Principios

Capable + honest + trustworthy. **No hay atajos**: tests a prueba, datos reales,
errores visibles, `README` veraz. Humano siempre por encima; nada oculto.
