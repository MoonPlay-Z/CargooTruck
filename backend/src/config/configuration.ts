/**
 * Configuración tipada y centralizada. Nunca leer `process.env` fuera de aquí
 * (salvo los scripts de migración y el bootstrap).
 */
export const configuration = () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-only-insecure-secret',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  },
  database: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://srv:srv_dev_password@localhost:5432/sin_retorno_vacio',
    host: process.env.POSTGRES_HOST ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    database: process.env.POSTGRES_DB ?? 'sin_retorno_vacio',
    username: process.env.POSTGRES_USER ?? 'srv',
    password: process.env.POSTGRES_PASSWORD ?? 'srv_dev_password',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  mqtt: {
    url: process.env.MQTT_URL ?? 'mqtt://localhost:1883',
    username: process.env.MQTT_USERNAME ?? '',
    password: process.env.MQTT_PASSWORD ?? '',
    enabled: process.env.MQTT_ENABLED === 'true',
  },
  adapters: {
    fcmEnabled: process.env.FCM_ENABLED === 'true',
    s3Enabled: process.env.S3_ENABLED === 'true',
  },
  seniat: {
    enabled: process.env.SENIAT_ENABLED === 'true',
    baseUrl: process.env.SENIAT_BASE_URL ?? 'https://contribuyente.seniat.gob.ve/BuscaRif',
    timeoutMs: Number(process.env.SENIAT_TIMEOUT_MS ?? 8000),
    cacheTtlSeconds: Number(process.env.SENIAT_CACHE_TTL_DAYS ?? 30) * 86_400,
    lookupTtlSeconds: Number(process.env.RIF_LOOKUP_TTL_SECONDS ?? 600),
    cooldownSeconds: Number(process.env.SENIAT_COOLDOWN_SECONDS ?? 300),
    // Foro: el JSESSIONID caduca tras ~15 min de INACTIVIDAD.
    captchaSessionTtlSeconds: Number(process.env.SENIAT_CAPTCHA_SESSION_TTL_SECONDS ?? 900),
  },
  osm: {
    enabled: process.env.OSM_ENABLED === 'true',
    clientId: process.env.OSM_CLIENT_ID ?? '',
    clientSecret: process.env.OSM_CLIENT_SECRET ?? '',
    // Debe coincidir EXACTAMENTE con la URI registrada en openstreetmap.org.
    redirectUri: process.env.OSM_REDIRECT_URI ?? 'http://localhost:5173/auth/osm/callback',
    authorizeUrl:
      process.env.OSM_AUTHORIZE_URL ?? 'https://www.openstreetmap.org/oauth2/authorize',
    tokenUrl: process.env.OSM_TOKEN_URL ?? 'https://www.openstreetmap.org/oauth2/token',
    userInfoUrl:
      process.env.OSM_USERINFO_URL ?? 'https://api.openstreetmap.org/api/0.6/user/details.json',
    scopes: process.env.OSM_SCOPES ?? 'openid read_prefs',
    timeoutMs: Number(process.env.OSM_TIMEOUT_MS ?? 8000),
    stateTtlSeconds: Number(process.env.OSM_STATE_TTL_SECONDS ?? 600),
    linkTtlSeconds: Number(process.env.OSM_LINK_TTL_SECONDS ?? 900),
    ticketTtlSeconds: Number(process.env.OSM_TICKET_TTL_SECONDS ?? 120),
  },
  platform: {
    commissionBps: Number(process.env.PLATFORM_COMMISSION_BPS ?? 1000),
    escrowAdvanceBps: Number(process.env.ESCROW_ADVANCE_BPS ?? 3500),
    backhaulMarginMin: Number(process.env.BACKHAUL_OPERATIONAL_MARGIN_MIN ?? 120),
    fleetPoolWindowMin: Number(process.env.FLEET_POOL_ASSIGNMENT_WINDOW_MIN ?? 30),
    defaultMaxDetourKm: Number(process.env.DEFAULT_MAX_DETOUR_KM ?? 35.0),
  },
  identityLookup: (() => {
    const configured =
      Boolean(process.env.CEDULA_API_APP_ID) && Boolean(process.env.CEDULA_API_TOKEN);
    const requestedMode = process.env.CEDULA_API_MODE ?? 'optional';
    return {
      configured,
      // Sin credenciales el modo queda 'off' para que la API arranque sin `.env`.
      mode: (configured ? requestedMode : 'off') as 'required' | 'optional' | 'off',
      baseUrl: process.env.CEDULA_API_BASE_URL ?? 'https://api.cedula.com.ve/api/v1',
      appId: process.env.CEDULA_API_APP_ID ?? '',
      token: process.env.CEDULA_API_TOKEN ?? '',
      timeoutMs: Number(process.env.CEDULA_API_TIMEOUT_MS ?? 3000),
      localQuotaPerHour: Number(process.env.CEDULA_API_LOCAL_QUOTA_PER_HOUR ?? 60),
      cacheTtlSeconds: Number(process.env.IDENTITY_LOOKUP_CACHE_TTL_DAYS ?? 30) * 86_400,
      lookupTtlSeconds: Number(process.env.IDENTITY_LOOKUP_TTL_SECONDS ?? 600),
      intentTtlSeconds: Number(process.env.IDENTITY_INTENT_TTL_SECONDS ?? 300),
      ratePerIp: Number(process.env.IDENTITY_LOOKUP_RATE_PER_IP ?? 5),
      ratePerDocument: 3,
      secret: process.env.IDENTITY_LOOKUP_SECRET ?? 'dev-only-identity-lookup-secret',
    };
  })(),
});

export type AppConfiguration = ReturnType<typeof configuration>;
