package com.neonfit.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + APP_HOST + "/assets/index.html";
    private static final int BACKGROUND = Color.rgb(8, 13, 33);
    private WebView webView;
    private AdsController ads;

    @Override
    @SuppressLint("SetJavaScriptEnabled") // Only the bundled, offline game can load.
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BACKGROUND);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView = new WebView(this);
        webView.setBackgroundColor(BACKGROUND);
        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        webView.setWebChromeClient(new WebChromeClient());
        FrameLayout bannerHost = new FrameLayout(this);
        bannerHost.setBackgroundColor(BACKGROUND);
        ads = new AdsController(this, webView, bannerHost);

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        String backScript = readBackScript();
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assets.shouldInterceptRequest(request.getUrl());
                if (response != null) return response;
                // No network fallback, including for missing bundled files.
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                        new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                return !"https".equals(url.getScheme()) || !APP_HOST.equals(url.getHost())
                        || !("/assets/index.html".equals(url.getPath())
                        || (!request.isForMainFrame() && "/assets/privacy.html".equals(url.getPath())));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url.equals(APP_URL)) view.evaluateJavascript(backScript, null);
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (ads != null) ads.destroy();
                ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                webView = null;
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(R.string.reload_message)
                        .setPositiveButton(R.string.reload, (dialog, which) -> recreate())
                        .setNegativeButton(R.string.close, (dialog, which) -> finish())
                        .setCancelable(false)
                        .show();
                return true;
            }
        });
        // Separate layout rows: the banner never covers the board or controls.
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        int initialBannerHeight = Math.round(62 * getResources().getDisplayMetrics().density);
        root.addView(bannerHost, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, initialBannerHeight));
        setContentView(root);
        root.requestApplyInsets();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        webView.loadUrl(APP_URL);
        startWithAgeScreen();
    }

    private void startWithAgeScreen() {
        android.content.SharedPreferences audience = getSharedPreferences("neonfit.audience.v1", MODE_PRIVATE);
        if (audience.contains("ageGroup")) {
            ads.start();
            return;
        }
        String[] labels = getResources().getStringArray(R.array.age_groups);
        String[] values = {"under13", "13to17", "18plus", "unknown"};
        // No preselected answer, incentive, or age-dependent game restriction.
        // Store only a broad age band on the device, never a birth date.
        new AlertDialog.Builder(this)
                .setTitle(R.string.age_title)
                .setSingleChoiceItems(labels, -1, (dialog, index) -> {
                    audience.edit().putString("ageGroup", values[index]).apply();
                    dialog.dismiss();
                    ads.start();
                })
                .setCancelable(false)
                .show();
    }

    private String readBackScript() {
        try (InputStream input = getResources().openRawResource(R.raw.android_back);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString(StandardCharsets.UTF_8.name());
        } catch (IOException error) {
            throw new IllegalStateException("Bundled navigation script is missing", error);
        }
    }

    private void handleBack() {
        if (ads != null && ads.isShowing()) return;
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        webView.evaluateJavascript(
                "typeof window.neonFitAndroidBack === 'function' && window.neonFitAndroidBack()",
                handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    @Override
    @SuppressLint("GestureBackNavigation") // API 33+ uses the registered OnBackInvokedCallback above.
    @SuppressWarnings("deprecation") // Android 8–12 hardware/gesture back.
    public void onBackPressed() {
        handleBack();
    }

    @Override
    protected void onPause() {
        if (ads != null) ads.onPause();
        if (webView != null) {
            webView.onPause();
            // pauseTimers() pauses every WebView in the process, including AdMob.
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        if (ads != null) ads.onResume();
    }

    @Override
    protected void onDestroy() {
        if (ads != null) ads.destroy();
        if (webView != null) {
            ((ViewGroup) webView.getParent()).removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
