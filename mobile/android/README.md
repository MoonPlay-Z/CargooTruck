# CargooTruck Android (`mobile/android`)

App nativa mínima en **Java puro** (sin AndroidX ni dependencias externas).
Monta un `WebView` a pantalla completa que carga la web de CargooTruck, que es
**TanStack Start SSR** con server functions (no se puede empaquetar estática).

## Requisitos
- Android Studio / SDK `compileSdk 36`, `minSdk 26`, JDK 17/21.
- Gradle 8.12 (wrapper incluido) + AGP 8.9.1.
- Un servidor de CargooTruck alcanzable desde el teléfono (misma red LAN,
  `FRONTEND_BIND=0.0.0.0`, puerto 5173) — la app no empaqueta la web.

## Compilar / instalar
```bash
cd mobile/android
./gradlew :app:assembleDebug                                  # app-debug.apk
./gradlew :app:assembleRelease -PappUrl=https://tu-dominio    # release (debug keystore)
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
`applicationId com.cargootruck.app` (`.debug` en depuración), `versionName 1.0.0`.

### Parámetros
- `-PappUrl=...` (o `appUrl` en `gradle.properties`) → `BuildConfig.APP_URL`.
  Por defecto `http://192.168.0.140:5173`.
- URL del servidor en runtime: pantalla de error editable (`SharedPreferences`
  `cargootruck`/`server_url`); acepta `host:puerto`. `http` en LAN +
  `network_security_config` (cleartext sólo a hosts locales/privados).
- Huella (`BiometricConfig`, `SharedPreferences`): `biometric_login_enabled`,
  `biometric_require_confirmation`, `biometric_invalidated_on_enrollment`.
- Permisos: `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_FINE/COARSE_LOCATION`,
  `CAMERA`, `USE_BIOMETRIC`, `USE_FINGERPRINT`.

## Funcionalidad
- **Sin landing**: arranca en `/login`. Pantalla completa (barras ocultas).
- **Splash propio**: foto de camión `splash_truck.jpg`, reloj `HH:mm:ss` +
  fecha español, mínimo **1 s** + fundido 320 ms; fondo oscuro sin destello;
  **splash nativo Android 12+** (`windowSplashScreen*`); no oculta pantalla de
  error si la carga falla.
- **Inicio con huella**: `android.hardware.biometrics.BiometricPrompt` (API 28+,
  sin AndroidX). Restaura la sesión web persistida; no guarda contraseña;
  validaciones `canAuthenticate` → `BiometricStatus`; puente
  `window.CargooTruckBiometric`. Ver raíz `AGENTS.md`.
- **KYC**: selector de archivos. **Ubicación**. **OSM**: `handleUrl` reescribe
  `localhost:5173`→host real; esquemas `tel/mailto/whatsapp`. Cookies httpOnly
  persistentes. Historial de WebView; **back**.
- Pantalla de error si no conecta. `CargooTruckAndroid/1.0` UA.

## Estructura
`app/src/main/java/com/cargootruck/app/MainActivity.java`,
`BiometricAuth.java`, `BiometricConfig.java`; `AndroidManifest.xml`;
`res/` (tema, colores, `splash_truck.jpg`, icono adaptativo `ic_launcher*`,
`network_security_config.xml`, `strings.xml`).

Docs generales: raíz `README.md`, `AGENTS.md`. Comentarios en español.
