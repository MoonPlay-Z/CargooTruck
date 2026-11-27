package com.cargootruck.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.biometrics.BiometricManager;
import android.os.Build;

/**
 * Parámetros y validaciones para el inicio de sesión con huella (biométrica).
 *
 * <p>Sin AndroidX: usa la API de plataforma {@code android.hardware.biometrics}.
 * "Iniciar sesión con huella" restaura la sesión web ya persistida en el
 * WebView (cookie httpOnly {@code srv_access_token}); la contraseña NO se
 * almacena. El backend revalida el token con {@code /auth/me}; si expiró,
 * la web vuelve a pedir credenciales.
 */
public final class BiometricConfig {

    private BiometricConfig() {}

    /* ── Parámetros ──────────────────────────────────────────────────────── */

    /** Preferencias nativas (compartidas con {@code MainActivity}). */
    public static final String PREFS = "cargootruck";

    /** Clave: inicio de sesión con huella activado. */
    public static final String PREF_ENABLED = "biometric_login_enabled";

    /** Clave: exigir confirmación explícita tras reconocer la huella. */
    public static final String PREF_REQUIRE_CONFIRMATION = "biometric_require_confirmation";

    /** Clave: invalidar la huella si se registra una nueva (Keystore). */
    public static final String PREF_INVALIDATED_ON_ENROLLMENT = "biometric_invalidated_on_enrollment";

    /** Clave interna: ya se preguntó una vez si activar huella tras login con contraseña. */
    public static final String PREF_ASKED_AFTER_LOGIN = "biometric_asked_after_login";

    /** API mínima para {@code android.hardware.biometrics.BiometricPrompt}. */
    public static final int MIN_API = Build.VERSION_CODES.P; // 28

    /** Biométrica fuerte (clase 3); valor documentado de Android. */
    public static final int AUTH_BIOMETRIC_STRONG = 0x000F;

    /** Biométrica débil; valor documentado de Android. */
    public static final int AUTH_BIOMETRIC_WEAK = 0x00FF;

    /** Credencial del dispositivo; valor documentado de Android. */
    public static final int AUTH_DEVICE_CREDENTIAL = 0x8000;

    /** Error documentado de Android (`BIOMETRIC_ERROR_UNSUPPORTED`). */
    public static final int BIOMETRIC_ERROR_UNSUPPORTED = -2;

    /** Por defecto: NO exigir confirmación adicional tras reconocer la huella. */
    public static final boolean DEFAULT_REQUIRE_CONFIRMATION = false;

    /** Por defecto: invalidar si el usuario registra una huella nueva. */
    public static final boolean DEFAULT_INVALIDATED_ON_ENROLLMENT = true;

    /** Textos en español. */
    public static final String TITLE_LOGIN = "Iniciar sesión con huella";
    public static final String SUBTITLE_LOGIN = "Confirma tu identidad con tu huella";
    public static final String NEGATIVE_LOGIN = "Usar contraseña";
    public static final String TITLE_ENABLE = "Activar inicio con huella";
    public static final String SUBTITLE_ENABLE = "Confirma tu huella para activar el acceso rápido";
    public static final String NEGATIVE_ENABLE = "Ahora no";

    /** Ruta tras restaurar sesión con huella. */
    public static final String POST_LOGIN_PATH = "/app";
    /** Ruta de acceso con contraseña (fallback). */
    public static final String FALLBACK_PATH = "/login";

    /* ── Estado de biométrica (resultado de canAuthenticate) ─────────────── */

    public enum BiometricStatus {
        /** Huella disponible y registrada. */
        SUCCESS,
        /** No hay sensor biométrico. */
        NO_HARDWARE,
        /** Sensor no disponible ahora (p. ej. en uso o temporalmente caído). */
        HW_UNAVAILABLE,
        /** Hay sensor pero ninguna huella/credencial registrada. */
        NONE_ENROLLED,
        /** Requiere actualización de seguridad del sistema. */
        SECURITY_UPDATE_REQUIRED,
        /** No soportado (API < 28 o tipo no permitido). */
        UNSUPPORTED,
        /** Estado desconocido. */
        UNKNOWN
    }

    /* ── Preferencias ────────────────────────────────────────────────────── */

    public static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean isEnabled(Context context) {
        return preferences(context).getBoolean(PREF_ENABLED, false);
    }

    public static void setEnabled(Context context, boolean enabled) {
        preferences(context).edit().putBoolean(PREF_ENABLED, enabled).apply();
    }

    public static boolean requireConfirmation(Context context) {
        return preferences(context).getBoolean(PREF_REQUIRE_CONFIRMATION, DEFAULT_REQUIRE_CONFIRMATION);
    }

    public static void setRequireConfirmation(Context context, boolean require) {
        preferences(context).edit().putBoolean(PREF_REQUIRE_CONFIRMATION, require).apply();
    }

    public static boolean invalidatedOnEnrollment(Context context) {
        return preferences(context)
                .getBoolean(PREF_INVALIDATED_ON_ENROLLMENT, DEFAULT_INVALIDATED_ON_ENROLLMENT);
    }

    public static void setInvalidatedOnEnrollment(Context context, boolean invalidate) {
        preferences(context).edit().putBoolean(PREF_INVALIDATED_ON_ENROLLMENT, invalidate).apply();
    }

    public static boolean askedAfterLogin(Context context) {
        return preferences(context).getBoolean(PREF_ASKED_AFTER_LOGIN, false);
    }

    public static void setAskedAfterLogin(Context context, boolean asked) {
        preferences(context).edit().putBoolean(PREF_ASKED_AFTER_LOGIN, asked).apply();
    }

    /* ── Validaciones ────────────────────────────────────────────────────── */

    /** ¿La API del dispositivo soporta BiometricPrompt? */
    public static boolean isSupported() {
        return Build.VERSION.SDK_INT >= MIN_API;
    }

    /** ¿Hay hardware biométrico (p. ej. sensor de huella)? */
    public static boolean isHardwareAvailable(Context context) {
        return context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
    }

    /**
     * Valida si se puede autenticar ahora. Usa {@code BiometricManager} en
     * API 29+ y, en API 28, comprueba hardware + huellas registradas.
     */
    public static BiometricStatus canAuthenticate(Context context) {
        if (!isSupported()) return BiometricStatus.UNSUPPORTED;
        if (!isHardwareAvailable(context)) return BiometricStatus.NO_HARDWARE;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) { // 29
                BiometricManager manager = context.getSystemService(BiometricManager.class);
                if (manager == null) return BiometricStatus.NO_HARDWARE;
                int result;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) { // 30
                    result = manager.canAuthenticate(AUTH_BIOMETRIC_STRONG);
                } else {
                    result = manager.canAuthenticate();
                }
                return mapStatus(result);
            }

            // API 28: sin BiometricManager; usar FingerprintManager.
            android.hardware.fingerprint.FingerprintManager fm =
                    context.getSystemService(android.hardware.fingerprint.FingerprintManager.class);
            if (fm == null) return BiometricStatus.NO_HARDWARE;
            if (!fm.isHardwareDetected()) return BiometricStatus.NO_HARDWARE;
            if (!fm.hasEnrolledFingerprints()) return BiometricStatus.NONE_ENROLLED;
            return BiometricStatus.SUCCESS;
        } catch (SecurityException e) {
            // Falta permiso USE_BIOMETRIC o el servicio lo rechaza: no mostrar huella.
            return BiometricStatus.UNKNOWN;
        } catch (RuntimeException e) {
            return BiometricStatus.UNKNOWN;
        }
    }

    /** ¿Se puede ofrecer/usar el inicio con huella? */
    public static boolean canUseBiometricLogin(Context context) {
        return isSupported() && canAuthenticate(context) == BiometricStatus.SUCCESS;
    }

    /** Traduce códigos de {@code BiometricManager} a {@link BiometricStatus}. */
    public static BiometricStatus mapStatus(int result) {
        if (result == BiometricManager.BIOMETRIC_SUCCESS) return BiometricStatus.SUCCESS;
        if (result == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) return BiometricStatus.NO_HARDWARE;
        if (result == BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE) return BiometricStatus.HW_UNAVAILABLE;
        if (result == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) return BiometricStatus.NONE_ENROLLED;
        if (result == BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED) {
            return BiometricStatus.SECURITY_UPDATE_REQUIRED;
        }
        if (result == BIOMETRIC_ERROR_UNSUPPORTED) return BiometricStatus.UNSUPPORTED;
        return BiometricStatus.UNKNOWN;
    }

    /** Mensaje en español para un estado no satisfactorio. */
    public static String statusMessage(BiometricStatus status) {
        switch (status) {
            case SUCCESS: return "Huella disponible.";
            case NO_HARDWARE: return "Este dispositivo no tiene sensor de huella.";
            case HW_UNAVAILABLE: return "El sensor de huella no está disponible ahora.";
            case NONE_ENROLLED: return "No hay ninguna huella registrada. Regístrala en los ajustes del sistema.";
            case SECURITY_UPDATE_REQUIRED: return "El sistema necesita una actualización de seguridad.";
            case UNSUPPORTED: return "El inicio con huella no es compatible con este dispositivo.";
            case UNKNOWN:
            default: return "No se pudo verificar la huella.";
        }
    }
}
