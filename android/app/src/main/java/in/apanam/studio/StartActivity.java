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
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.view.Gravity;

public class StartActivity extends Activity {
    private WebView webView;
    private StudioDownload downloads;
    private boolean loadErrorVisible;
    static final int PICK_FILE = 4101;
    private ValueCallback<Uri[]> pendingFiles;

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
        } else if (requestCode == StudioDownload.SAVE_FILE && downloads != null) {
            downloads.result(resultCode, data);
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
        if (webView != null && webView.canGoBack()) {
            if (loadErrorVisible) restoreWebView();
            webView.goBack();
        } else finish();
    }

    // Legacy devices do not have OnBackInvokedDispatcher.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { navigateBack(); }

    @Override protected void onDestroy() {
        finishFileSelection(null);
        if (downloads != null) downloads.destroy();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        webView = new WebView(this);
        downloads = new StudioDownload(this, webView);
        webView.setDownloadListener((url, userAgent, disposition, mime, length) -> downloads.start(url, disposition, mime, length));
        webView.setBackgroundColor(Color.WHITE);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                return chooseFiles(callback, params);
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showLoadError(request.getUrl());
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame() && error.getStatusCode() >= 500) showLoadError(request.getUrl());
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

    static String retryUrl(Uri failedUrl) {
        if (failedUrl != null && "https".equalsIgnoreCase(failedUrl.getScheme())
                && failedUrl.getHost() != null && !failedUrl.getHost().isEmpty()
                && failedUrl.getUserInfo() == null) return failedUrl.toString();
        return BuildConfig.STUDIO_URL;
    }

    private void restoreWebView() {
        if (!loadErrorVisible) return;
        loadErrorVisible = false;
        setContentView(webView);
        webView.requestApplyInsets();
    }

    void showLoadError(Uri failedUrl) {
        if (isFinishing() || isDestroyed()) return;
        final String retry = retryUrl(failedUrl);
        loadErrorVisible = true;
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setBackgroundColor(Color.WHITE);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        panel.setPadding(padding, padding, padding, padding);

        TextView message = new TextView(this);
        message.setText("APANAM AI Studio खुल नहीं पाया।\nइंटरनेट कनेक्शन जाँचें और दोबारा कोशिश करें।");
        message.setTextSize(18);
        message.setGravity(Gravity.CENTER);
        message.setTextColor(Color.BLACK);
        panel.addView(message, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button retryButton = new Button(this);
        retryButton.setText("दोबारा कोशिश करें");
        retryButton.setTag("studio-retry");
        retryButton.setOnClickListener(v -> {
            if (!loadErrorVisible) return;
            restoreWebView();
            webView.loadUrl(retry);
        });
        panel.addView(retryButton, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(panel);
        if (Build.VERSION.SDK_INT >= 30) {
            panel.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout());
                view.setPadding(padding + safe.left, padding + safe.top,
                        padding + safe.right, padding + safe.bottom);
                return WindowInsets.CONSUMED;
            });
            panel.requestApplyInsets();
        }
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }
}
