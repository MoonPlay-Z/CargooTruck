# Estructura lógica del frontend — Sin Retorno Vacío

## 1. Objetivo

Este documento define las pantallas, formularios, botones, estados, permisos y eventos de interfaz necesarios para construir el frontend sobre el backend actual.

Convenciones:

- API REST base: `/`.
- Las rutas protegidas requieren `Authorization: Bearer <JWT>`.
- Los errores se muestran sin exponer cédulas, RIF, placas ni datos internos.
- El frontend debe enviar valores enteros o cadenas decimales con máximo dos decimales para dinero y pesos.
- Las coordenadas son latitud/longitud en WGS84, rango lat `-90` a `90` y lng `-180` a `180`.
- Las claves naturales se muestran normalizadas: cédulas y RIF sin puntuación, y placas en mayúsculas.
- El frontend no decide estados ni cálculos financieros críticos: los valida y muestra el resultado del backend.

## 2. Roles y navegación

## 2.1 Roles globales

| Rol | Uso principal |
|---|---|
| `SHIPPER` | Publica carga, revisa ofertas/reservas y seguimiento |
| `CARRIER_MEMBER` | Chofer, propietario o miembro de una transportadora |
| `ADMIN` | Torre de control y aprobación administrativa |

## 2.2 Roles dentro de una empresa

| Rol | Permisos visibles |
|---|---|
| `COMPANY_OWNER` | Administración, flota, miembros, asignación, KYC y retiros |
| `FLEET_DISPATCHER` | Miembros, flota, asignación y viajes |
| `COMPANY_DRIVER` | Operación del viaje, paradas, telemetría y amenazas |

Un freelancer puede tener simultáneamente `COMPANY_OWNER` y `COMPANY_DRIVER`.

## 2.3 Menú por rol

```text
Público
├── Iniciar sesión
├── Registro
│   ├── Freelancer
│   └── Empresa transportista
└── Salud del sistema

SHIPPER
├── Dashboard
├── Publicar carga
├── Mis cargas
├── Reservas
└── Seguimiento de viaje

COMPAÑÍA — Owner / Dispatcher
├── Dashboard
├── Mi empresa
│   ├── Datos y verificación
│   └── Miembros
├── Flota
│   ├── Vehículos
│   └── Remolques
├── Viajes
│   ├── Crear viaje
│   ├── Asignar unidad
│   └── Operación
├── Reservas y backhaul
├── Escrow y saldo
└── Retiros

COMPAÑÍA — Driver
├── Viaje activo
├── Reportar parada
├── Reanudar viaje
├── Reportar amenaza
└── Completar entrega

ADMIN
├── Torre de control
├── Viajes y alertas
├── Anomalías
├── Seguridad
└── Aprobación KYC
```

## 3. Flujo de registro e identidad

## 3.1 Vista: Iniciar sesión

El backend todavía no expone endpoint HTTP de login. El JWT debe obtenerse fuera de esta integración actual o mediante una futura pantalla de autenticación.

Campos:

| Campo | Tipo | Validación |
|---|---|---|
| Usuario/cédula o email | Texto | Según autenticador futuro |
| Contraseña | Password | `minLength: 10` |

Acciones:

- `Ingresar`
- `Crear cuenta`
- `¿Olvidaste tu contraseña?` — requiere una integración backend futura

## 3.2 Vista: Registro de freelancer

Ruta sugerida: `/registro/freelancer`

Endpoint público: `POST /iam-kyc/freelance`

Flujo recomendado:

1. Solicitar identidad:
   - `POST /identity/intent`
   - Recibir nonce opaco de 5 minutos.
2. Consultar cédula:
   - `POST /identity/lookup`
   - Enviar `cedula`, `nonce` y, opcionalmente, CAPTCHA.
   - Guardar temporalmente `lookupId`.
3. Completar el registro con datos personales y vehículo opcional.

Formulario:

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| Cédula | Texto | Sí | `^[VE][0-9]{6,9}$` |
| Nombre legal | Texto | No, autocompletable | mínimo 2 caracteres |
| Email | Email | Sí | Email válido |
| Contraseña | Password | Sí | mínimo 10 |
| Teléfono | Teléfono | No | Texto |
| Grado de licencia | Select | Sí | `3ER_GRADO`, `4TO_GRADO`, `5TO_GRADO`, `TITULO_SUPERIOR` |
| Lookup ID | Interno | Condicional | oculto, mínimo 8 caracteres |

Sección opcional: vehículo inicial

| Campo | Tipo | Requerido |
|---|---|---|
| Placa | Texto mayúsculas | Sí dentro de la sección |
| Tipo de carrocería | Select | Sí |
| Peso máximo | Número decimal | Sí |
| Volumen máximo | Número decimal | Sí |
| Licencia requerida | Select | Sí |
| Es tractora | Checkbox | No |

Tipos de carrocería:

- Vehículo: `CAVA`, `PLATAFORMA`, `GRANELERO`, `CHUTO`, `350`, `NPR`, `GANDOLA`
- Remolque: `CAVA`, `PLATAFORMA`, `GRANELERO`, `GANDOLA`

Acciones:

- `Verificar cédula`
- `Continuar registro`
- `Registrar freelancer`
- `Volver`

Estados:

- Sin verificar
- Verificando identidad
- Datos precargados
- Consulta degradada/manual
- Registro enviado
- Pendiente de revisión KYC

## 3.3 Vista: Registro de empresa

Ruta sugerida: `/registro/empresa`

Endpoints públicos:

- `POST /iam-kyc/verify-rif`
- `POST /iam-kyc/transport-company`
- `POST /iam-kyc/shipper`

| Campo | Tipo | Validación |
|---|---|---|
| RIF | Texto | `^[VEJGPC][0-9]{9}$`; validar dígito verificador con `POST /iam-kyc/verify-rif` |
| Razón social | Texto | mínimo 2; completar manualmente contra el documento RIF |
| Cédula del propietario/representante | Texto | `^[VE][0-9]{6,9}$` |
| Email del propietario/representante | Email | Email válido |
| Contraseña | Password | mínimo 10 |
| Teléfono | Teléfono | Opcional |

Acciones:

- `Verificar RIF`: confirma formato y dígito verificador; no consulta el registro SENIAT
- `Registrar empresa emisora` o `Registrar empresa transportista`
- `Cancelar`

Documentos obligatorios posteriores:

- Emisora: `RIF`
- Transportista: `RIF`, `CARGO_POLICY`

## 3.4 Vista: Panel KYC

Rutas sugeridas:

- `/admin/kyc`
- `/configuracion/verificacion`

Endpoint protegido: `POST /admin/kyc/approve`

Formulario de aprobación:

| Campo | Valores |
|---|---|
| Tipo de entidad | `CARRIER_COMPANY`, `MEMBER`, `VEHICLE`, `TRAILER` |
| ID de entidad | RIF, cédula, placa o UUID según el tipo |

Documentos obligatorios por entidad:

| Entidad | Documentos |
|---|---|
| Empresa transportista | `RIF`, `CARGO_POLICY` |
| Miembro | `DRIVER_LICENSE`, `MEDICAL_CERT` |
| Vehículo | `RCV`, `VEHICLE_TITLE` |
| Remolque | `TRAILER_TITLE` |

Estados de documento:

- `PENDING_REVIEW`
- `APPROVED`
- `REJECTED`

Estados de verificación:

- `PENDING_VERIFICATION`
- `VERIFIED`
- `REJECTED`

Acciones:

- `Subir documento` — requiere integración/frontend y endpoint backend de carga que hoy no existe
- `Enviar a revisión`
- `Aprobar`
- `Rechazar`
- `Volver`

Reglas visibles:

- El KYC requiere todos los documentos obligatorios aprobados y vigentes.
- Verificación externa no equivale a KYC aprobado.
- Una discrepancia de RIF bloquea la aprobación.

## 4. Empresa y flota

## 4.1 Vista: Miembros de la flota

Acceso: `COMPANY_OWNER` o `FLEET_DISPATCHER`

Endpoint: `POST /fleet/members`

Formulario:

| Campo | Tipo | Validación |
|---|---|---|
| Cédula | Texto | `^[VE][0-9]{6,9}$` |
| Email | Email | válido |
| Contraseña | Password | mínimo 10 |
| Teléfono | Teléfono | Opcional |
| Rol de empresa | Select | `COMPANY_OWNER`, `FLEET_DISPATCHER`, `COMPANY_DRIVER` |
| Grado de licencia | Select | requerido condicionalmente para chofer |
| Lookup ID | Interno | opcional, mínimo 8 |

Acciones:

- `Agregar miembro`
- `Buscar y precargar identidad`
- `Cancelar`

## 4.2 Vista: Alta de vehículo

Acceso: `COMPANY_OWNER` o `FLEET_DISPATCHER`

Endpoint: `POST /fleet/vehicles`

Formulario:

| Campo | Tipo | Requerido |
|---|---|---|
| Placa | Texto mayúsculas | Sí |
| Tipo de carrocería | Select | Sí |
| Peso máximo kg | Decimal | Sí |
| Volumen máximo m³ | Decimal | Sí |
| Licencia requerida | Select | Sí |
| Chofer predeterminado | Selector de miembro | No |
| Es tractora | Checkbox | No |

Sección opcional de remolque:

| Campo | Tipo |
|---|---|
| Placa | Texto mayúsculas |
| Tipo de carrocería | Select |
| Peso máximo kg | Decimal |

Acciones:

- `Registrar vehículo`
- `Agregar remolque`
- `Eliminar remolque del borrador`
- `Cancelar`

Estados de unidad:

- `AVAILABLE_IDLE`
- `ASSIGNED`
- `IN_TRANSIT`
- `OUT_OF_SERVICE`
- `MAINTENANCE`

Estados del chofer:

- `AVAILABLE`
- `ON_TRIP`
- `MANDATORY_REST`
- `OUT_OF_SERVICE`
- `INACTIVE`

## 4.3 Vista: Lista de flota

Hoy no existe endpoint GET de flota. Debe construirse con una API futura.

Tabla sugerida:

- Placa
- Tipo
- Peso máximo
- Volumen máximo
- Licencia requerida
- Chofer asignado
- Estado operativo
- Estado KYC
- Acciones

Acciones sugeridas:

- `Ver detalle`
- `Asignar chofer`
- `Asignar a viaje`
- `Relevar unidad`
- `Ver documentos`
- `Dar de baja` — si se expone una operación futura

## 5. Cargas y reservas

## 5.1 Vista: Publicar carga

Acceso: `SHIPPER`

Endpoint: `POST /shipments`

Formulario:

| Campo | Tipo | Validación |
|---|---|---|
| Origen: latitud | Número | `-90` a `90` |
| Origen: longitud | Número | `-180` a `180` |
| Destino: latitud | Número | `-90` a `90` |
| Destino: longitud | Número | `-180` a `180` |
| Carrocería requerida | Select | catálogo backend |
| Peso kg | Decimal | dos decimales máximo |
| Volumen m³ | Decimal opcional | dos decimales máximo |
| Inicio de ventana pickup | Fecha/hora | ISO 8601 |
| Fin de ventana pickup | Fecha/hora | ISO 8601 posterior |
| Precio ofrecido USD | Decimal | dos decimales máximo |

Acciones:

- `Seleccionar origen en mapa`
- `Seleccionar destino en mapa`
- `Calcular ruta` — requiere proveedor de mapa/ruta
- `Publicar carga`
- `Guardar borrador` — requiere almacenamiento local o backend

Estados de carga:

- `OPEN`
- `MATCHED`
- `IN_PROGRESS`
- `COMPLETED`
- `CANCELLED`

## 5.2 Vista: Coincidencias de backhaul

No existe endpoint GET de coincidencias en el backend actual. El matching se dispara automáticamente al publicar la carga o crear un slot de backhaul.

Tabla sugerida de resultados futuros:

- Viaje/origen/destino
- Desvío
- Cobertura
- Tarifa neta
- Tipo de unidad compatible
- Peso disponible
- ETA disponible
- Modo de reserva
- Distancia a la ruta

Acciones futuras:

- `Reservar unidad asignada`
- `Reservar flota pool`
- `Ver ruta`
- `Ver detalle del viaje`

## 5.3 Confirmación de reserva

Acceso: usuario autenticado propietario de la operación

Endpoint: `POST /bookings/confirm`

| Campo | Tipo | Valores |
|---|---|---|
| ID de solicitud de carga | Texto/UUID | requerido |
| ID del viaje | Texto/UUID | requerido |
| Modo | Select | `UNIT_ASSIGNED`, `FLEET_POOL` |

Comportamiento:

- `UNIT_ASSIGNED`: confirma el viaje inmediatamente y lo lleva a `EN_ROUTE_TO_PICKUP`.
- `FLEET_POOL`: queda `PENDING_ASSIGNMENT` con una ventana de 30 minutos.

Estados de reserva:

- `PENDING_ASSIGNMENT`
- `CONFIRMED`
- `EXPIRED`
- `CANCELLED`

Botones:

- `Confirmar reserva`
- `Asignar unidad ahora`
- `Cancelar reserva`

## 6. Viajes y backhaul

## 6.1 Crear viaje de ida

Acceso: `COMPANY_OWNER` o `FLEET_DISPATCHER`

Endpoint: `POST /trips/one-way`

Formulario:

| Campo | Tipo | Requerido |
|---|---|---|
| Origen lat/lng | 2 números | Sí |
| Destino lat/lng | 2 números | Sí |
| Vértices del corredor | Mapa, mínimo 2 puntos | Sí |
| Desvío máximo km | Decimal | No |
| Inicio | Fecha/hora ISO | Sí |
| ETA original | Fecha/hora ISO | Sí |
| ETA ajustada | Fecha/hora ISO | No |
| Placa del vehículo | Texto | No |
| Placa del remolque | Texto | No |
| ID del chofer | Texto | No |
| ID de solicitud de carga | Texto | No |
| Margen operativo | Entero minutos | No |

Acciones:

- `Trazar corredor en mapa`
- `Agregar vértice`
- `Eliminar último vértice`
- `Crear viaje`
- `Cancelar`

Al confirmar se crea automáticamente el posible backhaul B→A y se programa el margen operativo, normalmente 120 minutos.

## 6.2 Asignar unidad

Endpoint: `POST /fleet-dispatch/assign`

| Campo | Tipo | Requerido |
|---|---|---|
| ID del viaje | UUID | Sí |
| Placa del vehículo | Texto | Sí |
| Placa del remolque | Texto | No |
| ID del chofer | UUID | No |

Acciones:

- `Asignar unidad`
- `Asignar chofer predeterminado`
- `Cancelar`

Validaciones visibles:

- Trinomio vehículo, remolque y chofer compatible.
- Licencia suficiente.
- Actores KYC `VERIFIED`.
- Sin solapamiento horario.
- Vehículo y chofer disponibles.

## 6.3 Reasignar unidad

Endpoint: `POST /fleet-dispatch/reassign`

Mismos campos que asignación más:

| Campo | Valores |
|---|---|
| Motivo | `FLEET_SWAP_MECHANICAL`, `DRIVER_SHIFT_ROTATION` |

Acciones:

- `Reasignar`
- `Confirmar relevo`
- `Cancelar`

La reasignación conserva contrato y Escrow.

## 6.4 Estados del viaje

| Estado | Significado | Acciones habituales |
|---|---|---|
| `AVAILABLE_IDLE` | Disponible para asignación | Asignar unidad |
| `EN_ROUTE_TO_PICKUP` | Camino al origen | Reportar parada, amenaza |
| `AT_PICKUP_LOADING` | Cargando | Reportar parada, amenaza |
| `IN_TRANSIT` | En movimiento | Reportar parada, amenaza, entrega |
| `PAUSED_ROUTINE` | Pausa rutinaria | Reanudar |
| `PAUSED_INCIDENT` | Incidente | Reanudar, reporte adicional |
| `AT_DELIVERY_UNLOADING` | Descargando | Completar entrega |
| `SECURITY_ALERT` | Alerta de seguridad | Seguimiento/control |
| `OUT_OF_SERVICE` | Fuera de servicio | Rescatar/restaurar según proceso |
| `DELIVERED` | Entregado | Ver comprobante |
| `CANCELLED_BY_INCIDENT` | Cancelado | Ver motivo |

## 6.5 Vista de operación del viaje

Debe mostrar:

- Estado actual con cronología
- ETA original y ETA ajustada
- Origen, destino y corredor
- Unidad y chofer asignados
- Carga asociada
- Estado de Escrow
- Estado de backhaul hijo
- Ubicación actual
- Último heartbeat
- Anomalías abiertas
- Paradas registradas

Acciones según estado y rol:

- `Asignar/Reasignar unidad`
- `Reportar parada`
- `Reanudar viaje`
- `Reportar amenaza`
- `Liberar anticipo`
- `Completar entrega`
- `Abrir mapa`
- `Abrir bitácora`

No mostrar botones de edición o eliminación sobre paradas: la bitácora es append-only y el backend no permite PUT/PATCH/DELETE.

## 7. Paradas e incidentes

## 7.1 Reportar parada

Endpoint: `POST /trips/:tripId/stops`

Formulario:

| Campo | Tipo | Requerido |
|---|---|---|
| Tipo de parada | Select | Sí |
| Latitud | Número | Sí |
| Longitud | Número | Sí |
| Duración estimada | Entero 0–10080 minutos | Solo mecánica/cierre |
| Fotos del vehículo | Lista de URLs S3 | Según regla |
| Fotos de precintos | Lista de URLs S3 | Según regla |
| Modo silencioso | Texto | Opcional |

Catálogo:

| Código | Categoría | Impacto |
|---|---|---|
| `REFUELING` | Rutinaria | +30 min |
| `MEAL_BREAK` | Rutinaria | +50 min |
| `MANDATORY_REST` | Rutinaria | +420 min; marca descanso obligatorio |
| `CHECKPOINT_INSPECTION` | Rutinaria | +20 min |
| `MINOR_MECHANICAL` | Incidente | Usa duración estimada |
| `ROAD_CLOSURE` | Incidente | Alerta si 2 camiones en 2 km/30 min |
| `ACCIDENT_G1_MINOR` | Accidente | Pausa; requiere fotos y precintos; +90 min |
| `ACCIDENT_G2_MODERATE` | Accidente | Fuera de servicio; libera backhaul; trasbordo |
| `ACCIDENT_G3_CRITICAL` | Accidente | Fuera de servicio; libera backhaul; congela Escrow |
| `SUSPICIOUS_ACTIVITY` | Seguridad | Alerta |
| `ROBBERY_ATTEMPT` | Seguridad | Alerta |
| `ROBBERY_IN_PROGRESS` | Seguridad | Libera backhaul y congela Escrow |
| `ATTACK_CRITICAL` | Seguridad | Alerta crítica y fuera de servicio |

Acciones:

- `Usar ubicación actual`
- `Seleccionar ubicación en mapa`
- `Subir fotos`
- `Confirmar reporte`
- `Cancelar`

Si se reporta otra parada estando pausado, la bitácora se acumula y el estado puede mantenerse o escalar según la regla.

## 7.2 Reanudar viaje

Endpoint: `POST /trips/:tripId/resume`

Campos:

| Campo | Tipo | Requerido |
|---|---|---|
| Fecha/hora de finalización | ISO 8601 | Opcional |

Acciones:

- `Reanudar ahora`
- `Registrar hora de término`
- `Cancelar`

La duración real sustituye la estimación y recalcula el ETA del viaje y del backhaul.

## 8. Escrow, anticipo y entrega

## 8.1 Resumen financiero

Tarjetas sugeridas:

- Precio bruto
- Comisión plataforma
- Payout neto
- Anticipo operativo
- Saldo disponible
- Estado de Escrow

Estados de Escrow:

- `HELD`
- `ADVANCE_RELEASED`
- `DISPUTED_FROZEN`
- `SECURITY_FROZEN`
- `RELEASED`
- `REFUNDED`

Reglas visibles:

- Comisión estimada: 8–12%, descontada del payout.
- Anticipo operativo: 35% del neto.
- Dinero mostrado en USD con máximo dos decimales.

## 8.2 Liberar anticipo operativo

Endpoint: `POST /bookings/advance`

Formulario:

| Campo | Tipo |
|---|---|
| ID de reserva | Texto |
| Ubicación actual lat/lng | Dos números |

Acciones:

- `Usar ubicación actual`
- `Solicitar anticipo`

El backend valida la geocerca de carga.

## 8.3 Completar entrega con POD

Endpoint: `POST /bookings/complete`

Formulario:

| Campo | Tipo | Validación |
|---|---|---|
| ID de reserva | Texto | requerido |
| URL de guía firmada | URL S3 | mínimo 1 |
| PIN receptor | PIN | exactamente 6 dígitos |
| Nombre receptor | Texto | mínimo 2 |
| Cédula/RIF receptor | Texto | opcional |

Acciones:

- `Subir guía firmada`
- `Capturar firma` — requiere integración futura
- `Confirmar entrega`
- `Cancelar`

El PIN debe ingresarse de forma segura y no debe persistirse en almacenamiento local.

## 8.4 Retiro de saldo

Solo `COMPANY_OWNER`.

Endpoint: `POST /bookings/withdraw`

| Campo | Tipo |
|---|---|
| Monto USD | Decimal con máximo dos decimales |

Acciones:

- `Retirar`
- `Cancelar`

Mostrar confirmación y saldo posterior estimado.

## 9. Seguridad y telemetría

## 9.1 Niveles de amenaza

| Nivel | Código | Comportamiento visible |
|---|---:|---|
| 1 | `SUSPICIOUS_ACTIVITY` | Mantiene viaje; muestreo 3 s; marca zona de riesgo |
| 2 | `ROBBERY_ATTEMPT` | Pausa por incidente; verifica precintos |
| 3 | `ROBBERY_IN_PROGRESS` | Alerta de seguridad; modo silencioso; congela Escrow |
| 4 | `ATTACK_CRITICAL` | Seguridad crítica; fuera de servicio; bloquea corredor |

Endpoint de reporte: `POST /security/threats`

Formulario:

| Campo | Tipo | Requerido |
|---|---|---|
| ID del viaje | Texto | Sí |
| Nivel | Select | Sí |
| Latitud | Número | Sí |
| Longitud | Número | Sí |
| Modo silencioso | Checkbox | Opcional |
| Fotos | Lista de URLs | Nivel 4 según backend |
| Fotos de precintos | Lista de URLs | Opcional |

En nivel 3 o 4 con `silentMode=true`, el frontend debe mostrar únicamente una respuesta neutra y evitar alertas visibles hacia el chofer.

Acciones:

- `Reportar amenaza`
- `Activar ubicación`
- `Llamar ayuda` — integración externa futura
- `Cancelar`

## 9.2 Telemetría

Endpoint HTTP: `POST /telemetry`

El cliente móvil o dispositivo puede enviar:

| Campo | Tipo |
|---|---|
| Placa del vehículo | Texto |
| ID del viaje | Texto |
| ID del chofer | Texto |
| Latitud | Número |
| Longitud | Número |
| Velocidad km/h | Número |
| Rumbo | Entero 0–360, opcional |
| Batería | Entero 0–100, opcional |
| Timestamp | Fecha/hora |
| Oculta | Booleano |
| Intervalo de muestreo | Entero 1–60 |

El modo oculto devuelve siempre `{ "status": "ok" }` y no se representa como telemetría normal en la app del chofer.

## 9.3 Socket.IO

Conexión:

- Protocolo: Socket.IO
- Autenticación: `auth.token = <JWT>`
- SHIPPER puede añadir `query.tripId`

Salas:

| Sala | Participantes |
|---|---|
| `trip:<tripId>` | Industria/SHIPPER |
| `company:<rif>` | OWNER/DISPATCHER |
| `control-tower` | ADMIN |

Eventos conocidos:

| Evento | Sala | Uso |
|---|---|---|
| `telemetry.position` | viaje/empresa/control-tower | Mapa y posición |
| `telemetry.hidden` | control-tower | Telemetría silenciosa |
| `telemetry.sampling` | viaje/control-tower | Cambio de muestreo |
| `security.alert` | viaje | Alerta para industria |
| `security.risk-zone` | empresa vecina | Zona de riesgo |
| `security.critical` | control-tower/empresa | Evento crítico |
| `anomaly.detected` | control-tower/empresa | Anomalía |

Anomalías:

- `ROUTE_DEVIATION`
- `UNJUSTIFIED_STOP`
- `HEARTBEAT_LOST`
- `AUTO_ANOMALY_DETECTED`

## 10. Torre de control

Vistas sugeridas para `ADMIN`:

- Mapa operativo de viajes activos
- Lista de alertas críticas
- Lista de anomalías
- Eventos de seguridad por nivel
- Telemetría silenciosa
- Estado de corredores bloqueados
- KYC pendiente

Acciones:

- `Abrir viaje`
- `Confirmar/limpiar incidente`
- `Ver ubicación`
- `Ver historial`
- `Bloquear corredor`
- `Desbloquear corredor` — operación futura
- `Aprobar KYC`

No exponer acciones que el backend aún no tenga endpoint.

## 11. Componentes reutilizables

- `AppShell`: navegación, selección de empresa y perfil.
- `RoleMenu`: navegación calculada por actor JWT.
- `MapPicker`: selección de origen/destino y recorrido.
- `RouteBuilder`: puntos mínimos y vértices.
- `VehicleSelector`: unidad, remolque y chofer compatible.
- `StatusBadge`: estados de viaje, carga, reserva, KYC y Escrow.
- `KycDocumentList`: documentos requeridos/aprobados.
- `MoneySummary`: bruto, comisión, payout y anticipo.
- `PinInput`: seis dígitos, mascarado.
- `PhotoUploader`: URLs S3 y vista previa.
- `TripTimeline`: estados y paradas.
- `RealtimeMap`: posición y eventos Socket.IO.
- `IncidentForm`: catálogo de paradas y campos condicionales.
- `ConfirmationDialog`: acciones financieras y críticas.
- `EmptyState`, `Skeleton`, `ErrorState`, `Toast`.

## 12. Catálogos de UI

## 12.1 Roles y permisos

- Globales: `SHIPPER`, `CARRIER_MEMBER`, `ADMIN`
- Empresa: `COMPANY_OWNER`, `FLEET_DISPATCHER`, `COMPANY_DRIVER`

## 12.2 KYC

- Documentos: `RIF`, `DRIVER_LICENSE`, `MEDICAL_CERT`, `RCV`, `CARGO_POLICY`, `VEHICLE_TITLE`, `TRAILER_TITLE`
- Auditoría: `PENDING_REVIEW`, `APPROVED`, `REJECTED`
- Entidades: `CARRIER_COMPANY`, `SHIPPER_PROFILE`, `MEMBER`, `VEHICLE`, `TRAILER`

## 12.3 Licencias

- `3ER_GRADO`
- `4TO_GRADO`
- `5TO_GRADO`
- `TITULO_SUPERIOR`

## 12.4 Estados de viaje

- `AVAILABLE_IDLE`
- `EN_ROUTE_TO_PICKUP`
- `AT_PICKUP_LOADING`
- `IN_TRANSIT`
- `PAUSED_ROUTINE`
- `PAUSED_INCIDENT`
- `AT_DELIVERY_UNLOADING`
- `SECURITY_ALERT`
- `OUT_OF_SERVICE`
- `DELIVERED`
- `CANCELLED_BY_INCIDENT`

## 13. Validaciones y comportamiento de formularios

- Desactivar botones de envío durante la petición.
- Mostrar errores por campo y resumen superior.
- Bloquear el envío si faltan datos requeridos o la validación falla.
- Normalizar cédulas/RIF/placas antes de enviar.
- Usar entradas decimales como cadenas; no enviar números flotantes para precios o pesos.
- Validar fechas como ISO 8601.
- Mantener ventana de pickup: fin posterior al inicio.
- Mantener ETA ajustada posterior o igual a la hora actual cuando tenga sentido operativo.
- No permitir editar o borrar paradas existentes.
- Ocultar botones no autorizados, además de esperar el permiso del backend.
- Confirmar acciones destructivas o financieras.
- Mantener un identificador de solicitud para evitar doble clic en reservas y retiros.

## 14. Estados globales de interfaz

- Carga inicial
- Vacío
- Error de red
- Sin permisos
- Sesión expirada
- Validación
- Operación pendiente
- Operación completada
- Operación parcial/degradada
- Datos desactualizados
- Conexión WebSocket desconectada

## 15. Pautas responsive

- Escritorio: navegación lateral, tablas densas y mapa doble panel.
- Tablet: navegación plegable y tablas con columnas prioritarias.
- Mobile:
  - Formularios en una sola columna.
  - Acciones principales fijas al pie.
  - Chofer: botones grandes para telemetría, parada y amenaza.
  - Vista de viaje con mapa superior y estado inferior.
  - Admin: mapa prioritario y panel deslizable de alertas.

## 16. Realtime y notificaciones

- Reconectar Socket.IO automáticamente.
- Evitar duplicar eventos por re-render.
- Actualizar posición sin reiniciar el mapa completo.
- Notificaciones locales para estados críticos.
- En modo silencioso no mostrar eventos hacia el chofer.
- Mantener el último estado conocido si se pierde la conexión.
- Mostrar indicador de latencia/heartbeat.

## 17. Accesibilidad

- Estados de viaje no se representan solo por color.
- Botones críticos con confirmación y etiquetas claras.
- Contraste suficiente para alertas rojas/naranjas.
- Inputs con etiquetas persistentes.
- Campos con mensajes de error asociados.
- Navegación por teclado.
- Modal con foco, Escape y retorno al botón de origen.
- Mapas con alternativa textual de coordenadas y rutas.
- Iconos acompañados de texto.

## 18. Seguridad de frontend

- Mantener el JWT en una cookie `HttpOnly`, `SameSite=Lax`; no exponerlo a JavaScript ni guardarlo en `localStorage`.
- No guardar el PIN receptor.
- No mostrar PII completa en logs o trazas.
- No incluir cédula, RIF, placa o token en URLs públicas.
- Cerrar sesión ante 401.
- Ocultar datos por rol y tenant.
- No intentar ocultar permisos: el backend sigue siendo la autoridad.
- Limpiar datos sensibles al cambiar de empresa o cerrar sesión.

## 19. Capacidades backend existentes que aún no tienen GET

El backend implementa muchas operaciones POST, pero no expone endpoints GET de consulta para estas vistas:

- Recuperación de contraseña
- Lista de miembros
- Lista de vehículos
- Detalle de vehículo
- Detalle de carga
- Lista de reservas
- Detalle de reserva
- Lista de viajes
- Detalle de viaje
- Historial de paradas
- Historial de Escrow/saldo
- Matching disponible
- Upload de documentos
- Historial KYC
- Anomalías
- Lista de alertas

Estas vistas deberán quedar como mock o requerir endpoints nuevos antes de integrarse plenamente.

Excepciones actuales: `GET /health` devuelve el estado básico del servicio, `GET /auth/me` valida el JWT y devuelve el actor, y `GET /shipments` lista cargas abiertas para transportistas o propias para empresas emisoras. `GET /fleet/verification-probe` valida que el actor cumpla la verificación.

## 20. Verificación de compatibilidad con el frontend existente

### Resultado

**La integración es parcial y no se debe considerar terminada.** Se conectaron autenticación con JWT del backend, registros públicos y publicación/consulta de cargas. El JWT se guarda en una cookie `HttpOnly`. Los módulos de flota, viajes, reservas, KYC documental, GPS, alertas y Escrow todavía muestran datos demostrativos o no tienen consultas necesarias.

### Estado observado

| Área | Frontend actual | Backend | Resultado |
|---|---|---|---|
| Transporte REST | Server Functions server-side con URL configurable, validación Zod y errores `code/message/traceId` | JSON REST NestJS y filtro global tipado | Compatible para endpoints conectados |
| Autenticación | Server Function de login y cookie `HttpOnly`; `/app` requiere sesión backend y mapea roles | `POST /auth/login`, `GET /auth/me`; JWT con claims aceptados por `JwtAuthGuard` | Integrado; selección explícita de RIF cuando hay varios tenants |
| Registro freelancer | Server Functions llaman intent, lookup y registro; permite modo manual si lookup no está disponible | Existen `POST /identity/intent`, `/identity/lookup` y `/iam-kyc/freelance` | Integrado; requiere `BACKEND_API_URL` |
| Registro de transportista | Server Function valida el RIF con `POST /iam-kyc/verify-rif` y registra con `POST /iam-kyc/transport-company` | Valida formato/dígito; razón social se recibe manualmente | Integrado; no consulta SENIAT y KYC documental sigue pendiente |
| Registro empresa emisora | Server Function valida el RIF con `POST /iam-kyc/verify-rif` y registra con `POST /iam-kyc/shipper` | Crea legal subject, usuario y perfil SHIPPER pendientes de verificación | Integrado; no consulta SENIAT ni habilita publicar hasta verificación |
| Publicar carga | Server Function envía puntos, carrocería, peso, ventana y precio al backend | `POST /shipments` valida perfil SHIPPER verificado y persiste en PostgreSQL/PostGIS | Integrado a nivel de contrato; falta probar contra backend/PostGIS arrancado |
| Mercado de cargas | `GET /shipments` usa sesión backend; sin escrituras Supabase ni postulaciones ficticias | Muestra cargas abiertas a transportistas y propias a SHIPPER; el matching es automático | Integrado para lectura básica; no expone detalle ni coincidencias |
| Miembros y vehículos | Datos de ejemplo y cambios en estado React | Existen `POST /fleet/members` y `/fleet/vehicles` | Backend disponible, frontend no conectado |
| Viajes y despacho | Viajes de ejemplo; los formularios cambian pasos/estado local | Existen `POST /trips/one-way`, `/fleet-dispatch/assign` y `/fleet-dispatch/reassign` | Backend disponible, frontend no conectado |
| Paradas y amenazas | Selectores con códigos simplificados; acciones locales | Backend exige códigos canónicos y coordenadas; rutas POST disponibles | Incompatible |
| Telemetría/GPS | GPS local para navegación; el botón de compartir y la lista de vehículos no consultan ni escriben Supabase | `POST /telemetry` exige `vehicleId`, `tripId`, `driverId`, lat/lng, velocidad y timestamp | Pendiente hasta tener IDs verificados y sesión operativa |
| KYC | Cola y aprobaciones en estado local; carga de documentos sin endpoint | Existe `POST /admin/kyc/approve`; no hay consultas ni carga de documentos | Solo acción de backend disponible, no integrada |
| Escrow/retiros | Resumen/mock y botones sin llamada API | Existen `POST /bookings/advance`, `/complete` y `/withdraw` | Backend disponible, frontend no conectado |
| Tiempo real | Sin conexión Socket.IO en la aplicación | Gateway Socket.IO valida JWT y distribuye eventos a salas | No integrado |
| Salud | `/salud` consulta `GET /health` mediante Server Function | Devuelve estado básico del servicio | Integrado; configura `BACKEND_API_URL` |

### Diferencias de contrato que bloquean la conexión

1. **Token y roles:** el backend espera claims `sub`, `globalRole`, `companyId`, `companyRoles` y `memberIds`. El login backend emite esos claims; el frontend los recibe solo en servidor y los transporta en cookie `HttpOnly`.
2. **Carga:** el formulario ahora envía `origin`/`destination` con coordenadas obligatorias, `requiredBodyType`, `weightKg`, `volumeM3`, `pickupWindowStart`, `pickupWindowEnd` y `offeredPriceUsd`. Campos no persistidos por el backend se retiraron del formulario conectado.
3. **Empresa:** el backend acepta registros de transportista y de empresa emisora. Ambos quedan pendientes de KYC; no hay API de carga documental ni se debe habilitar la publicación al emisor antes de la verificación.
4. **Paradas:** la UI usa `COMBUSTIBLE`, `ALIMENTACION`, `DESCANSO`, `FALLA_MECANICA`, `ALCABALA` y `OTRO`; el backend espera códigos como `REFUELING`, `MEAL_BREAK`, `MANDATORY_REST`, `MINOR_MECHANICAL`, `CHECKPOINT_INSPECTION` y otros. Además se deben enviar coordenadas y adjuntos cuando correspondan.
5. **Seguridad:** la UI usa `BAJO`, `MEDIO`, `ALTO`, `CRITICO`; el backend espera `SUSPICIOUS_ACTIVITY`, `ROBBERY_ATTEMPT`, `ROBBERY_IN_PROGRESS` o `ATTACK_CRITICAL`.
6. **Estados:** datos mock incluyen `STOPPED` y `LOADING`, que no son estados canónicos. El backend usa `PAUSED_ROUTINE`, `PAUSED_INCIDENT` y `AT_PICKUP_LOADING`; `CONFIRMED` es solo un alias de compatibilidad que se traduce a `EN_ROUTE_TO_PICKUP`.
7. **Dinero:** la pantalla conectada muestra el precio ofrecido; comisión y payout deben consultarse del backend cuando se implemente la lectura de Escrow. No usar la estimación fija de las vistas demostrativas como valor contable.

### Orden recomendado para cerrar las brechas

Configuración añadida: definir `BACKEND_API_URL` en el entorno del servidor TanStack Start (ver `frontend/.env.example`). No exponerlo como secreto de browser ni copiar credenciales del backend al frontend.

1. **Completado:** autenticación propia del backend, cookie `HttpOnly`, registro emisor y fuente de verdad PostgreSQL para la lista/publicación de cargas.
2. Implementar consultas protegidas y carga documental que necesitan las pantallas, o mantener esos módulos marcados como demo hasta que existan.
3. Conectar despacho, paradas, seguridad, telemetría y Escrow; mapear estados/códigos canónicos usando endpoints reales.
4. Ejecutar pruebas de integración contra Postgres/PostGIS y validación E2E con backend arrancado; las pruebas locales disponibles no sustituyen esa verificación.
