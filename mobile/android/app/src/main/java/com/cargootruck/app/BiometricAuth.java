package com.cargootruck.app;

import android.app.Activity;
import android.content.Context;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;

import java.util.concurrent.Executor;

/**
 * Envoltorio de {@code android.hardware.biometrics.BiometricPrompt} (API 28+,
 * sin AndroidX). Autentica con huella antes de iniciar sesión o activar huella.
 *
 * <p>Validaciones: comprueba {@link BiometricConfig#canAuthenticate(Context)}
 * antes de mostrar el diálogo; soporta cancelación ({@link CancellationSignal});
 * distingue {@code onAuthenticationSucceeded}, {@code onAuthenticationFailed}
 * (huella no reconocida, puede reintentar) y {@code onAuthenticationError}
 * (cancelación, bloqueo temporal, hardware, etc.).
 */
public final class BiometricAuth {

    /** Código de error de Android: usuario canceló. */
    public static final int BIOMETRIC_ERROR_USER_CANCELED = 10;

    /**
     * Biométrica fuerte (clase 3, p. ej. huella). No expuesto como constante por
     * la plataforma; valor según documentación de Android (`AUTH_BIOMETRIC_STRONG`).
     */
    public static final int AUTH_BIOMETRIC_STRONG = 0x000F;

    private BiometricAuth() {}

    /** Resultado de un intento. */
    public interface Callback {
        /** Huella reconocida. */
        void onSuccess();
        /** Huella no reconocida; el sistema permite reintentar. */
        void onFailed();
        /** Error o cancelación definitiva (con mensaje del sistema). */
        void onError(int code, CharSequence message);
        /** No se pudo ni mostrar el diálogo (validación previa falló). */
        void onUnavailable(BiometricConfig.BiometricStatus status);
    }

    /**
     * Muestra el diálogo nativo de huella.
     *
     * @param title     título
     * @param subtitle  subtítulo
     * @param negative  texto del botón negativo (cancelar / usar contraseña)
     * @param callback  resultado
     */
    public static void authenticate(
            Activity activity,
            String title,
            String subtitle,
            String negative,
            Callback callback) {

        // Validación previa: no mostrar diálogo si no hay huella usable.
        BiometricConfig.BiometricStatus status = BiometricConfig.canAuthenticate(activity);
        if (status != BiometricConfig.BiometricStatus.SUCCESS) {
            callback.onUnavailable(status);
            return;
        }

        if (Build.VERSION.SDK_INT < BiometricConfig.MIN_API) {
            callback.onUnavailable(BiometricConfig.BiometricStatus.UNSUPPORTED);
            return;
        }

        Executor executor = activity.getMainExecutor();
        CancellationSignal cancellation = new CancellationSignal();

        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(activity)
                .setTitle(title)
                .setSubtitle(subtitle)
                .setConfirmationRequired(BiometricConfig.requireConfirmation(activity))
                .setNegativeButton(negative, executor, (dialog, which) ->
                        callback.onError(BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED, "Cancelado"));

        // API 30+: restringir a biométrica fuerte (huella/clase 3).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) { // 30
            builder.setAllowedAuthenticators(AUTH_BIOMETRIC_STRONG);
        }

        BiometricPrompt prompt = builder.build();

        prompt.authenticate(cancellation, executor, new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                callback.onSuccess();
            }

            @Override
            public void onAuthenticationFailed() {
                // Huella no reconocida; el diálogo sigue abierto para reintentar.
                callback.onFailed();
            }

            @Override
            public void onAuthenticationError(int errorCode, CharSequence errString) {
                callback.onError(errorCode, errString);
            }
        });
    }
}
