package com.renmai.shouji;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Minimal offline WebView shell for 人脉助手.
 *
 * The web app is bundled under assets/www and served locally through
 * https://appassets.androidplatform.net/... (intercepted in-process, so no
 * network permission or network access is needed). That stable HTTPS origin
 * keeps localStorage persistent across app restarts.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + APP_HOST + "/index.html";
    private static final String PAPER = "#F4F1EA";
    private static final String SURFACE = "#FFFDF9";
    private static final String EXTRA_OPEN_ROUTE = "open_route";
    private static final int REQUEST_CODE_NOTIFICATIONS = 4201;
    private static final String PREF_ASKED_NOTIFICATION = "asked_notification_permission";

    private static final String BACK_SCRIPT =
        "(function(){var o=document.getElementById('overlay-root');" +
        "if(o&&o.classList.contains('is-open')){" +
        "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));" +
        "return 'dialog';}" +
        "return 'none';})()";

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBars();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(PAPER));
        webView.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.setWebViewClient(new LocalAssetClient());
        // 卡片长按删除由网页层处理；关闭 WebView 原生长按菜单/文字选择，
        // 避免原生在长按过程中接管触摸、弹出菜单并派发 pointercancel。输入框保留原生长按。
        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View view) {
                WebView.HitTestResult result = webView.getHitTestResult();
                int type = result != null ? result.getType() : WebView.HitTestResult.UNKNOWN_TYPE;
                return type != WebView.HitTestResult.EDIT_TEXT_TYPE;
            }
        });
        webView.addJavascriptInterface(new ReminderBridge(), "RenmaiNative");
        setContentView(webView);

        String initialRoute = savedInstanceState == null ? consumeOpenRoute(getIntent()) : null;
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(initialRoute != null ? START_URL + initialRoute : START_URL);
        }
        maybeRequestNotificationPermissionOnFirstLaunch();
    }

    private void maybeRequestNotificationPermissionOnFirstLaunch() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences preferences = ReminderScheduler.prefs(this);
        if (preferences.getBoolean(PREF_ASKED_NOTIFICATION, false)) return;
        preferences.edit().putBoolean(PREF_ASKED_NOTIFICATION, true).apply();
        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_CODE_NOTIFICATIONS);
    }

    private String consumeOpenRoute(Intent intent) {
        if (intent == null) return null;
        String route = intent.getStringExtra(EXTRA_OPEN_ROUTE);
        if (route == null) return null;
        intent.removeExtra(EXTRA_OPEN_ROUTE);
        if (!route.matches("^#[A-Za-z0-9_\\-/]*$")) return null;
        return route;
    }

    private void openRouteInWebView(String route) {
        if (webView == null || route == null) return;
        String quoted = JSONObject.quote(route);
        webView.evaluateJavascript(
            "(function(){try{if(location.hash!==" + quoted + "){location.hash=" + quoted + ";}}catch(e){}})()",
            null);
    }

    private void notifyNativeChange() {
        if (webView == null) return;
        webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('renmai:nativechange'));", null);
    }

    private final class ReminderBridge {

        @JavascriptInterface
        public void syncAnniversaries(String payload) {
            ReminderScheduler.sync(MainActivity.this, payload);
        }

        @JavascriptInterface
        public String getReminderStatus() {
            return ReminderScheduler.getStatusJson(MainActivity.this);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_CODE_NOTIFICATIONS);
                    } else {
                        notifyNativeChange();
                    }
                }
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent intent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    } else {
                        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                    }
                    try {
                        startActivity(intent);
                    } catch (Exception error) {
                        // No settings screen available on this device/ROM; ignore.
                    }
                }
            });
        }

        @JavascriptInterface
        public void sendTestNotification() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (ReminderScheduler.areNotificationsEnabled(MainActivity.this)) {
                        ReminderScheduler.showTestNotification(MainActivity.this);
                        notifyNativeChange();
                    } else if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_CODE_NOTIFICATIONS);
                    } else {
                        notifyNativeChange();
                    }
                }
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String route = consumeOpenRoute(intent);
        if (route != null) openRouteInWebView(route);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CODE_NOTIFICATIONS) {
            notifyNativeChange();
        }
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor(PAPER));

        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Android 8.0+ supports dark navigation icons on a light bar.
            window.setNavigationBarColor(Color.parseColor(SURFACE));
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        } else {
            // Android 7.x only has light navigation icons, so keep the bar dark.
            window.setNavigationBarColor(Color.parseColor("#15423D"));
        }
        decor.setSystemUiVisibility(flags);
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(BACK_SCRIPT, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if ("\"dialog\"".equals(value)) {
                    return;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) {
            webView.saveState(outState);
        }
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        notifyNativeChange();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class LocalAssetClient extends WebViewClient {

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            notifyNativeChange();
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            return uri == null || !APP_HOST.equals(uri.getHost());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !APP_HOST.equals(uri.getHost())) {
                return null;
            }

            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            if (!path.startsWith("/") || path.contains("..") || path.contains("\\")) {
                return notFound();
            }

            try {
                InputStream stream = getAssets().open("www" + path);
                Map<String, String> headers = new HashMap<String, String>();
                headers.put("Cache-Control", "no-store");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse(
                    mimeTypeFor(path), "UTF-8", 200, "OK", headers, stream);
            } catch (IOException error) {
                return notFound();
            }
        }
    }

    private WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-store");
        byte[] body = "Not found".getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse(
            "text/plain", "UTF-8", 404, "Not Found", headers, new ByteArrayInputStream(body));
    }

    private static String mimeTypeFor(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".md") || lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }
}
