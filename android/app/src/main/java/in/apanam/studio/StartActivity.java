package in.apanam.studio;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.ClipData;
import java.util.ArrayList;
import android.net.Uri;
import android.os.Build;
import android.webkit.ValueCallback;
import android.widget.Toast;
import android.view.WindowInsets;
import android.graphics.Color;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.HashMap;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.util.Collections;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

public class StartActivity extends Activity {
    private WebView webView;
    private StudioPlaySubscriptions playSubscriptions;
    private long checkoutEpoch;
    private boolean checkoutPending;
    private boolean destroyed;

    private boolean trustedMembership(String url) {
        if (url == null) return false;
        Uri page = Uri.parse(url);
        return "https".equals(page.getScheme()) && "apanambusiness-ship-it.github.io".equals(page.getHost())
            && page.getPort() == -1 && page.getUserInfo() == null
            && "/cartoon-video-creation/membership.html".equals(page.getPath());
    }

    private void playStatus(String message) {
        if (!destroyed && webView != null && trustedMembership(webView.getUrl()))
            webView.evaluateJavascript("window.APANAM_PLAY_STATUS && window.APANAM_PLAY_STATUS(" + JSONObject.quote(message) + ");", null);
    }

    private void prepareCheckout(String token, String apiKey) {
        if (checkoutPending || destroyed || token.length() > 8192 || apiKey.length() > 8192 || token.isEmpty() || apiKey.isEmpty()) return;
        checkoutPending = true;
        final long epoch = ++checkoutEpoch;
        new Thread(() -> {
            String binding = null;
            boolean testMode = true;
            HttpsURLConnection connection = null;
            try {
                connection = (HttpsURLConnection) new URL("https://jruxafztuvenabqlzefz.supabase.co/functions/v1/studio-play-verify").openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(12000);
                connection.setReadTimeout(45000);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Authorization", "Bearer " + token);
                connection.setRequestProperty("apikey", apiKey);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                try (java.io.OutputStream out = connection.getOutputStream()) {
                    out.write("{\"action\":\"prepare\",\"protocol\":\"production-v1\"}".getBytes(StandardCharsets.UTF_8));
                }
                if (connection.getResponseCode() == 200) {
                    try (java.io.InputStream in = connection.getInputStream()) {
                        byte[] buf = new byte[4096]; int n; java.io.ByteArrayOutputStream data = new java.io.ByteArrayOutputStream();
                        while ((n = in.read(buf)) != -1) { if (data.size() + n > 16384) throw new java.io.IOException(); data.write(buf, 0, n); }
                        JSONObject response = new JSONObject(data.toString("UTF-8"));
                        if (response.optBoolean("ready")) {
                            boolean test = response.optBoolean("testOnly", false);
                            boolean production = response.optBoolean("production", false);
                            if (test != production) {
                                binding = response.optString("accountBinding", null);
                                testMode = test;
                            }
                        }
                    }
                }
            } catch (Exception ignored) { /* Fail closed; never log credentials. */ }
            finally { if (connection != null) connection.disconnect(); }
            final String result = binding;
            final boolean isTest = testMode;
            runOnUiThread(() -> {
                if (destroyed || epoch != checkoutEpoch) return;
                checkoutPending = false;
                if (!trustedMembership(webView.getUrl())) return;
                if (result == null) { playStatus("Google Play checkout अभी तैयार नहीं है। कोई भुगतान नहीं लिया गया।"); return; }
                checkoutPending = true;
                android.app.AlertDialog dialog = new android.app.AlertDialog.Builder(this)
                    .setTitle(isTest ? "Google Play परीक्षण" : "Google Play सदस्यता")
                    .setMessage(isTest ? "केवल license tester और test payment method का उपयोग करें। वास्तविक भुगतान न करें।" : "यह मासिक सशुल्क सदस्यता है। अंतिम मूल्य और नवीनीकरण की जानकारी Google Play पर देखें।")
                    .setNegativeButton("रद्द करें", (d, w) -> playStatus("Checkout रद्द किया गया।"))
                    .setPositiveButton("आगे बढ़ें", (d, w) -> {
                        if (destroyed || epoch != checkoutEpoch || !trustedMembership(webView.getUrl())) return;
                        com.android.billingclient.api.BillingResult response = playSubscriptions.launchSubscription(result);
                        if (response == null || response.getResponseCode() != com.android.billingclient.api.BillingClient.BillingResponseCode.OK) {
                            playSubscriptions.connect();
                            playStatus("Google Play plan अभी उपलब्ध नहीं है। थोड़ी देर बाद दोबारा जाँचें।");
                        } else playStatus(isTest ? "केवल test payment method का उपयोग करें।" : "Google Play पर मूल्य और सदस्यता की शर्तें देखें।");
                    }).create();
                dialog.setOnDismissListener(d -> {
                    if (epoch == checkoutEpoch) checkoutPending = false;
                    // Restore button on cancellation, including Android back.
                    if (!destroyed && epoch == checkoutEpoch && !dialog.isShowing()) webView.evaluateJavascript("var b=document.getElementById('apanamPlaySubscribe');if(b)b.disabled=false;", null);
                });
                dialog.show();
            });
        }, "play-prepare").start();
    }
    static final int PICK_FILE = 4101;
    private ValueCallback<Uri[]> pendingFiles;

    private WebResourceResponse restrictedResponse(String text, String mime, int status) {
        Map<String,String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(mime, "UTF-8", status, status == 403 ? "Forbidden" : "Unavailable", headers,
                new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }

    private WebResourceResponse interceptPayment(WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (PlayPaymentPolicy.blockRequest(url)) return restrictedResponse("External payment is disabled in this Play app.", "text/plain", 403);
        String asset = PlayPaymentPolicy.bundledAsset(url);
        if (asset == null || !"GET".equals(request.getMethod())) return null;
        try {
            String mime = asset.endsWith(".html") ? "text/html" : "application/javascript";
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, getAssets().open("playweb/" + asset));
        } catch (java.io.IOException e) {
            return restrictedResponse("Payment-safe app page unavailable; update the app.", "text/plain", 503);
        }
    }

    private void finishFileSelection(Uri[] files) {
        ValueCallback<Uri[]> callback = pendingFiles;
        pendingFiles = null;
        if (callback != null) callback.onReceiveValue(files);
    }

    boolean chooseFiles(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        finishFileSelection(null);
        pendingFiles = callback;
        try {
            Intent picker = params.createIntent();
            picker.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(picker, PICK_FILE);
        } catch (ActivityNotFoundException | SecurityException error) {
            finishFileSelection(null);
            Toast.makeText(this, "फाइल चुनने वाला ऐप उपलब्ध नहीं है। Files ऐप चालू करें।", Toast.LENGTH_LONG).show();
        }
        return true;
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE) {
            finishFileSelection(selectedFiles(resultCode, data));
        }
    }

    static Uri[] selectedFiles(int resultCode, Intent data) {
        if (resultCode != RESULT_OK || data == null) return null;
        ArrayList<Uri> files = new ArrayList<>();
        ClipData clips = data.getClipData();
        if (clips != null) {
            for (int i = 0; i < clips.getItemCount(); i++) {
                Uri uri = clips.getItemAt(i).getUri();
                if (uri != null && "content".equals(uri.getScheme())) files.add(uri);
            }
        } else if (data.getData() != null && "content".equals(data.getData().getScheme())) {
            files.add(data.getData());
        }
        return files.isEmpty() ? null : files.toArray(new Uri[0]);
    }

    private void navigateBack() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else finish();
    }

    // Legacy devices do not have OnBackInvokedDispatcher.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { navigateBack(); }

    @Override protected void onDestroy() {
        destroyed = true;
        ++checkoutEpoch;
        finishFileSelection(null);
        if (playSubscriptions != null) playSubscriptions.close();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        playSubscriptions = new StudioPlaySubscriptions(this);
        playSubscriptions.setPurchaseTokenListener(token -> runOnUiThread(() -> {
            if (destroyed || webView == null || !trustedMembership(webView.getUrl())) return;
            String js = "window.APANAM_PLAY_VERIFY_TOKEN && window.APANAM_PLAY_VERIFY_TOKEN(" + org.json.JSONObject.quote(token) + ");";
            webView.evaluateJavascript(js, null);
        }));
        playSubscriptions.connect();
        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        // Stable, app-owned marker: web membership must not offer Cashfree in Play builds.
        s.setUserAgentString(s.getUserAgentString() + " APANAMPlayApp/1");
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "APANAM_PLAY_NATIVE", Collections.singleton("https://apanambusiness-ship-it.github.io"),
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (!isMainFrame || destroyed || !trustedMembership(view.getUrl()) || !"https".equals(sourceOrigin.getScheme()) || !"apanambusiness-ship-it.github.io".equals(sourceOrigin.getHost()) || (sourceOrigin.getPort() != -1 && sourceOrigin.getPort() != 443)) return;
                    try {
                        String raw = message.getData();
                        if (raw == null || raw.length() > 18000) return;
                        JSONObject data = new JSONObject(raw);
                        String action = data.optString("action");
                        if ("cancel".equals(action)) { ++checkoutEpoch; checkoutPending = false; }
                        else if ("restore".equals(action)) { playSubscriptions.connect(); playSubscriptions.refreshPurchases(); }
                        else if ("subscribe".equals(action)) prepareCheckout(data.getString("token"), data.getString("apiKey"));
                    } catch (Exception ignored) { playStatus("Google Play अनुरोध पूरा नहीं हुआ।"); }
                });
        }
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                return chooseFiles(callback, params);
            }
        });
        if (Build.VERSION.SDK_INT >= 24) {
            ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return interceptPayment(request);
                }
            });
        }
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                ++checkoutEpoch; checkoutPending = false;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return interceptPayment(request);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (PlayPaymentPolicy.blockRequest(url) || (request.isForMainFrame() && !PlayPaymentPolicy.allowMainNavigation(url))) {
                    Toast.makeText(StartActivity.this, "यह बाहरी लिंक Play ऐप में उपलब्ध नहीं है।", Toast.LENGTH_SHORT).show();
                    return true;
                }
                return false;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (trustedMembership(url)) {
                    playSubscriptions.refreshPurchases();
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showLoadError(error != null ? error.getDescription().toString() : "Unknown error");
            }
        });
        setContentView(webView);
        // Android 15+ draws edge-to-edge: keep controls clear of system bars and keyboard.
        if (Build.VERSION.SDK_INT >= 30) {
            webView.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
        if (savedState == null || webView.restoreState(savedState) == null) {
            webView.loadUrl(BuildConfig.STUDIO_URL);
        }
    }

    private void showLoadError(String detail) {
        TextView message = new TextView(this);
        message.setText("APANAM AI Studio could not load.\n\n" + detail + "\n\nCheck internet connection and Android System WebView, then reopen the app.");
        message.setTextSize(18);
        message.setTextColor(Color.BLACK);
        message.setPadding(48, 64, 48, 64);
        message.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(message);
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }
}
