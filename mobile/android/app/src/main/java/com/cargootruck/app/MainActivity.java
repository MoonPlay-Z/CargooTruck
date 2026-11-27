package com.cargootruck.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Shell nativo de CargooTruck.
 *
 * La web (TanStack Start) necesita su servidor: login, KYC y operaciones pasan
 * por server functions, así que la app carga la URL del servidor en un WebView.
 * La app abre directamente en el formulario de acceso (sin landing) y muestra
 * una pantalla de carga propia con reloj mientras la web arranca.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "cargootruck";
    private static final String PREF_SERVER_URL = "server_url";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int LOCATION_PERMISSION_REQUEST = 1002;

    private static final int INK = 0xFF0B0E14;
    private static final int ACCENT = 0xFFCDEB6A;
    private static final int SURFACE = 0xFFFBF9F3;

    private WebView webView;
    private FrameLayout root;
    private FrameLayout splashView;
    private Button biometricLoginButton;
    private Button biometricPasswordButton;
    private LinearLayout errorView;
    private EditText urlInput;
    private ValueCallback<Uri[]> filePathCallback;
    private String serverUrl;

    /** La última navegación falló: la pantalla de error tiene prioridad. */
    private boolean loadFailed;
    /** El splash ya se ocultó: no se vuelve a mostrar al navegar dentro de la web. */
    private boolean splashDismissed;
    /** Tiempo mínimo visible del splash, aunque la web termine de cargar antes. */
    private static final long SPLASH_MIN_MS = 1_000L;
    private long splashShownAt;

    private final Handler clockHandler = new Handler(Looper.getMainLooper());
    private final SimpleDateFormat timeFormat = new SimpleDateFormat("HH:mm:ss", new Locale("es", "VE"));
    private final SimpleDateFormat dateFormat =
            new SimpleDateFormat("EEEE d 'de' MMMM 'de' yyyy", new Locale("es", "VE"));
    private TextView clockTime;
    private TextView clockDate;

    private final Runnable clockTick = new Runnable() {
        @Override
        public void run() {
            if (clockTime == null || clockDate == null) return;
            Date now = new Date();
            clockTime.setText(timeFormat.format(now));
            String date = dateFormat.format(now);
            clockDate.setText(date.substring(0, 1).toUpperCase(new Locale("es", "VE")) + date.substring(1));
            clockHandler.postDelayed(this, 1_000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        serverUrl = readServerUrl();

        root = new FrameLayout(this);
        root.setBackgroundColor(INK);

        webView = buildWebView();
        root.addView(webView, matchParent());

        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);
        root.addView(errorView, matchParent());

        splashView = buildSplash();
        root.addView(splashView, matchParent());
        splashShownAt = android.os.SystemClock.uptimeMillis();

        webView.addJavascriptInterface(new BiometricBridge(), "CargooTruckBiometric");

        setContentView(root);

        // Después de `setContentView`: el DecorView aún no existe antes y
        // `getInsetsController()` devolvería null.
        enterFullscreen();
        applyWindowInsets();
        requestLocationPermissionIfNeeded();
        clockHandler.post(clockTick);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else if (shouldGateWithBiometric()) {
            // No cargar la web todavía: pedir huella (o permitir usar contraseña).
            updateBiometricUi();
        } else {
            webView.loadUrl(serverUrl + "/login");
            updateBiometricUi();
        }
    }

    /** Huella activada + sensor con huella registrada → bloquear hasta autenticar. */
    private boolean shouldGateWithBiometric() {
        return BiometricConfig.isEnabled(this) && BiometricConfig.canUseBiometricLogin(this);
    }

    /* ── Pantalla completa ───────────────────────────────────────────────── */

    private void enterFullscreen() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getDecorView().getWindowInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    /* ── WebView ─────────────────────────────────────────────────────────── */

    @SuppressLint("SetJavaScriptEnabled")
    private WebView buildWebView() {
        WebView view = new WebView(this);
        // Evita el destello blanco mientras la web no ha pintado nada.
        view.setBackgroundColor(INK);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        // La web es responsive; el UA permite detectar la app si algún día hace falta.
        settings.setUserAgentString(settings.getUserAgentString() + " CargooTruckAndroid/1.0");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view, true);

        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return handleUrl(url);
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                loadFailed = false;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                // `onPageFinished` también se dispara con la página de error del
                // WebView: sólo se oculta el aviso si la carga fue correcta.
                if (!loadFailed) {
                    hideError();
                    dismissSplash();

                    // Sesión iniciada (web va a /app): ofrecer activar huella una vez.
                    Uri uri = Uri.parse(url);
                    String path = uri.getPath() == null ? "" : uri.getPath();
                    if (path.equals(BiometricConfig.POST_LOGIN_PATH)
                            || path.startsWith(BiometricConfig.POST_LOGIN_PATH + "/")) {
                        offerBiometricEnable();
                    }
                }
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    loadFailed = true;
                    dismissSplash();
                    showError();
                }
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView v, int errorCode, String description, String failingUrl) {
                loadFailed = true;
                dismissSplash();
                showError();
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                // El seguimiento del viaje necesita la posición del chofer.
                callback.invoke(origin, true, false);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.grant(request.getResources());
            }

            @Override
            public boolean onShowFileChooser(
                    WebView v,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        return view;
    }

    /**
     * Mantiene la navegación dentro de la app, excepto esquemas externos
     * (tel:, mailto:, whatsapp:, geo:).
     *
     * OSM registra el callback como `http://localhost:5173/...`; dentro del
     * WebView `localhost` es el teléfono, así que se reescribe al host real
     * del servidor configurado para que el login con OpenStreetMap funcione.
     */
    private boolean handleUrl(String rawUrl) {
        Uri uri = Uri.parse(rawUrl);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();

        if (scheme.equals("http") || scheme.equals("https")) {
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            if (host.equals("localhost") || host.equals("127.0.0.1")) {
                webView.loadUrl(rewriteLocalhost(uri));
                return true;
            }
            return false;
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // Esquema sin app instalada: se ignora en lugar de romper la sesión.
        }
        return true;
    }

    private String rewriteLocalhost(Uri uri) {
        Uri base = Uri.parse(serverUrl);
        Uri.Builder builder = uri.buildUpon();
        builder.scheme(base.getScheme() == null ? "http" : base.getScheme());
        builder.encodedAuthority(base.getEncodedAuthority());
        return builder.build().toString();
    }

    /* ── Pantalla de carga (splash) ──────────────────────────────────────── */

    private FrameLayout buildSplash() {
        FrameLayout splash = new FrameLayout(this);

        ImageView background = new ImageView(this);
        background.setImageResource(R.drawable.splash_truck);
        background.setScaleType(ImageView.ScaleType.CENTER_CROP);
        splash.addView(background, matchParent());

        // Degradado para que el reloj y el logotipo se lean sobre la foto.
        View scrim = new View(this);
        GradientDrawable gradient = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xE60B0E14, 0x660B0E14, 0x400B0E14, 0xF20B0E14});
        scrim.setBackground(gradient);
        splash.addView(scrim, matchParent());

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(28);
        content.setPadding(pad, dp(56), pad, dp(52));

        clockTime = new TextView(this);
        clockTime.setTextSize(46);
        clockTime.setTextColor(Color.WHITE);
        clockTime.setGravity(Gravity.CENTER);
        clockTime.setLetterSpacing(0.04f);
        clockTime.setText("--:--:--");
        content.addView(clockTime);

        clockDate = new TextView(this);
        clockDate.setTextSize(14);
        clockDate.setTextColor(ACCENT);
        clockDate.setGravity(Gravity.CENTER);
        clockDate.setPadding(0, dp(6), 0, 0);
        content.addView(clockDate);

        View spacer = new View(this);
        content.addView(spacer, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        TextView monogram = new TextView(this);
        monogram.setText("CT");
        monogram.setTextSize(18);
        monogram.setGravity(Gravity.CENTER);
        monogram.setTextColor(INK);
        monogram.setBackground(roundedBox(ACCENT, 14, 0));
        content.addView(monogram, new LinearLayout.LayoutParams(dp(56), dp(56)));

        TextView brand = new TextView(this);
        brand.setText(R.string.app_name);
        brand.setTextSize(24);
        brand.setTextColor(Color.WHITE);
        brand.setGravity(Gravity.CENTER);
        brand.setPadding(0, dp(14), 0, 0);
        content.addView(brand);

        TextView status = new TextView(this);
        status.setText(R.string.splash_loading);
        status.setTextSize(13);
        status.setTextColor(0xFFB9BFCB);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(6), 0, dp(18));
        content.addView(status);

        ProgressBar progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        progress.getIndeterminateDrawable().setColorFilter(ACCENT, android.graphics.PorterDuff.Mode.SRC_IN);
        progress.setBackground(roundedBox(0x33FFFFFF, 2, 0));
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(160), dp(4));
        progressParams.gravity = Gravity.CENTER_HORIZONTAL;
        content.addView(progress, progressParams);

        /* Botones de acceso con huella (visibilidad en updateBiometricUi). */
        biometricLoginButton = new Button(this);
        biometricLoginButton.setText(R.string.biometric_login);
        biometricLoginButton.setAllCaps(false);
        biometricLoginButton.setOnClickListener(v -> startBiometricLogin());
        LinearLayout.LayoutParams bioParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bioParams.topMargin = dp(16);
        content.addView(biometricLoginButton, bioParams);

        biometricPasswordButton = new Button(this);
        biometricPasswordButton.setText(R.string.biometric_use_password);
        biometricPasswordButton.setAllCaps(false);
        biometricPasswordButton.setBackgroundColor(Color.TRANSPARENT);
        biometricPasswordButton.setTextColor(ACCENT);
        biometricPasswordButton.setOnClickListener(v -> loadPasswordLogin());
        LinearLayout.LayoutParams pwParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        content.addView(biometricPasswordButton, pwParams);

        splash.addView(content, matchParent());

        // Aparición suave + un leve zoom sobre el camión (efecto Ken Burns).
        background.setAlpha(0f);
        background.animate().alpha(1f).setDuration(600L).start();
        background.setScaleX(1.0f);
        background.setScaleY(1.0f);
        background.animate()
                .scaleX(1.08f)
                .scaleY(1.08f)
                .setDuration(9_000L)
                .setInterpolator(new AccelerateDecelerateInterpolator())
                .start();

        content.setAlpha(0f);
        content.setTranslationY(dp(12));
        content.animate().alpha(1f).translationY(0f).setDuration(500L).setStartDelay(120L).start();

        return splash;
    }

    /* ── Inicio de sesión con huella ─────────────────────────────────────── */

    /** Muestra u oculta los botones nativos según la capacidad del dispositivo. */
    private void updateBiometricUi() {
        boolean can = BiometricConfig.canUseBiometricLogin(this);
        if (biometricLoginButton != null) {
            biometricLoginButton.setVisibility(can ? View.VISIBLE : View.GONE);
        }
        if (biometricPasswordButton != null) {
            // "Usar contraseña" sólo tiene sentido cuando bloqueamos con huella.
            biometricPasswordButton.setVisibility(
                    can && BiometricConfig.isEnabled(this) ? View.VISIBLE : View.GONE);
        }
    }

    /** Autentica con huella y restaura la sesión web persistida. */
    private void startBiometricLogin() {
        BiometricAuth.authenticate(
                this,
                BiometricConfig.TITLE_LOGIN,
                BiometricConfig.SUBTITLE_LOGIN,
                BiometricConfig.NEGATIVE_LOGIN,
                new BiometricAuth.Callback() {
                    @Override
                    public void onSuccess() {
                        runOnUiThread(() -> {
                            hideError();
                            dismissSplash();
                            webView.loadUrl(serverUrl + BiometricConfig.POST_LOGIN_PATH);
                        });
                    }

                    @Override
                    public void onFailed() {
                        // Huella no reconocida: el diálogo sigue abierto para reintentar.
                    }

                    @Override
                    public void onError(int code, CharSequence message) {
                        // Cancelación / bloqueo / negativa → acceso con contraseña.
                        runOnUiThread(MainActivity.this::loadPasswordLogin);
                    }

                    @Override
                    public void onUnavailable(BiometricConfig.BiometricStatus status) {
                        runOnUiThread(MainActivity.this::loadPasswordLogin);
                    }
                });
    }

    /** Ofrece activar el inicio con huella tras un login con contraseña. */
    private void offerBiometricEnable() {
        if (!BiometricConfig.canUseBiometricLogin(this)) return;
        if (BiometricConfig.isEnabled(this) || BiometricConfig.askedAfterLogin(this)) return;

        BiometricConfig.setAskedAfterLogin(this, true);
        BiometricAuth.authenticate(
                this,
                BiometricConfig.TITLE_ENABLE,
                BiometricConfig.SUBTITLE_ENABLE,
                BiometricConfig.NEGATIVE_ENABLE,
                new BiometricAuth.Callback() {
                    @Override
                    public void onSuccess() {
                        BiometricConfig.setEnabled(MainActivity.this, true);
                        runOnUiThread(MainActivity.this::updateBiometricUi);
                    }

                    @Override
                    public void onFailed() { }

                    @Override
                    public void onError(int code, CharSequence message) { }

                    @Override
                    public void onUnavailable(BiometricConfig.BiometricStatus status) { }
                });
    }

    /** Fallback: formulario de acceso con contraseña. */
    private void loadPasswordLogin() {
        hideError();
        dismissSplash();
        webView.loadUrl(serverUrl + BiometricConfig.FALLBACK_PATH);
    }

    /** Puente nativo para la web (`window.CargooTruckBiometric`). */
    public class BiometricBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return BiometricConfig.isSupported();
        }

        @JavascriptInterface
        public boolean isAvailable() {
            return BiometricConfig.canUseBiometricLogin(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isEnabled() {
            return BiometricConfig.isEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public void setEnabled(boolean enabled) {
            BiometricConfig.setEnabled(MainActivity.this, enabled);
            runOnUiThread(MainActivity.this::updateBiometricUi);
        }

        @JavascriptInterface
        public boolean requireConfirmation() {
            return BiometricConfig.requireConfirmation(MainActivity.this);
        }

        @JavascriptInterface
        public void setRequireConfirmation(boolean require) {
            BiometricConfig.setRequireConfirmation(MainActivity.this, require);
        }

        /** Estado actual de biométrica (ver BiometricConfig.BiometricStatus). */
        @JavascriptInterface
        public String status() {
            return BiometricConfig.canAuthenticate(MainActivity.this).name();
        }

        /** Iniciar sesión con huella desde la web. */
        @JavascriptInterface
        public void login() {
            runOnUiThread(MainActivity.this::startBiometricLogin);
        }

        /** Pedir permiso/activar huella desde la web. */
        @JavascriptInterface
        public void enable() {
            runOnUiThread(MainActivity.this::offerBiometricEnable);
        }
    }

    /**
     * Se oculta una sola vez, con desvanecido, para no tapar la web al navegar.
     *
     * La web suele terminar de cargar en menos de 1 s (o al instante si ya está
     * en caché), así que se espera lo que falte para que el splash se vea.
     */
    private void dismissSplash() {
        if (splashView == null || splashDismissed) return;
        splashDismissed = true;

        long elapsed = android.os.SystemClock.uptimeMillis() - splashShownAt;
        long remaining = SPLASH_MIN_MS - elapsed;
        if (remaining > 0) {
            splashView.postDelayed(this::fadeOutSplash, remaining);
        } else {
            fadeOutSplash();
        }
    }

    private void fadeOutSplash() {
        if (splashView == null) return;
        splashView.animate()
                .alpha(0f)
                .setDuration(320L)
                .withEndAction(() -> {
                    splashView.setVisibility(View.GONE);
                    clockHandler.removeCallbacks(clockTick);
                })
                .start();
    }

    /* ── Pantalla de error / configuración del servidor ──────────────────── */

    private LinearLayout buildErrorView() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(SURFACE);
        int pad = dp(24);
        layout.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(R.string.error_title);
        title.setTextSize(20);
        title.setTextColor(0xFF23262F);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        TextView message = new TextView(this);
        message.setText(R.string.error_message);
        message.setTextSize(14);
        message.setTextColor(0xFF5B6270);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0, dp(8), 0, dp(20));
        layout.addView(message);

        urlInput = new EditText(this);
        urlInput.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        urlInput.setSingleLine(true);
        urlInput.setText(serverUrl);
        urlInput.setHint(R.string.error_url_hint);
        layout.addView(urlInput, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button connect = new Button(this);
        connect.setText(R.string.error_connect);
        connect.setOnClickListener(v -> {
            String candidate = normalizeUrl(urlInput.getText().toString());
            if (candidate == null) {
                urlInput.setError(getString(R.string.error_invalid_url));
                return;
            }
            serverUrl = candidate;
            preferences().edit().putString(PREF_SERVER_URL, candidate).apply();
            hideError();
            webView.loadUrl(candidate + "/login");
        });
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        buttonParams.topMargin = dp(12);
        layout.addView(connect, buttonParams);

        Button retry = new Button(this);
        retry.setText(R.string.error_retry);
        retry.setOnClickListener(v -> {
            hideError();
            webView.reload();
        });
        layout.addView(retry, buttonParams);

        return layout;
    }

    private void showError() {
        if (errorView == null) return;
        errorView.setVisibility(View.VISIBLE);
        webView.setVisibility(View.INVISIBLE);
        urlInput.setText(serverUrl);
    }

    private void hideError() {
        if (errorView == null) return;
        errorView.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
    }

    private String readServerUrl() {
        String stored = preferences().getString(PREF_SERVER_URL, null);
        String normalized = normalizeUrl(stored == null ? BuildConfig.APP_URL : stored);
        return normalized == null ? BuildConfig.APP_URL : normalized;
    }

    /** Acepta `host:puerto` o una URL completa; devuelve `null` si no es usable. */
    private String normalizeUrl(String raw) {
        if (raw == null) return null;
        String value = raw.trim();
        if (value.isEmpty()) return null;
        if (!value.startsWith("http://") && !value.startsWith("https://")) {
            value = "http://" + value;
        }
        Uri uri = Uri.parse(value);
        if (uri.getHost() == null || uri.getHost().isEmpty()) return null;
        return value.replaceAll("/+$", "");
    }

    private SharedPreferences preferences() {
        return getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /* ── Ciclo de vida ───────────────────────────────────────────────────── */

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (errorView != null && errorView.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
            return;
        }
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Las barras pueden reaparecer al volver de segundo plano o del teclado.
        if (hasFocus) {
            enterFullscreen();
        }
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        clockHandler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    /* ── Utilidades ──────────────────────────────────────────────────────── */

    /**
     * Con `targetSdk 36` Android dibuja a pantalla completa (edge-to-edge).
     * Las barras están ocultas a propósito; sólo se reserva el alto del teclado
     * para que los formularios sigan visibles al escribir.
     */
    private void applyWindowInsets() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(0, 0, 0, ime.bottom);
                return insets;
            });
        } else {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                view.setPadding(0, 0, 0, insets.getSystemWindowInsetBottom());
                return insets;
            });
        }
        root.requestApplyInsets();
    }

    private void requestLocationPermissionIfNeeded() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        requestPermissions(
                new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                LOCATION_PERMISSION_REQUEST);
    }

    private GradientDrawable roundedBox(int color, int radiusDp, int strokeColor) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) {
            drawable.setStroke(dp(1), strokeColor);
        }
        return drawable;
    }

    private FrameLayout.LayoutParams matchParent() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
