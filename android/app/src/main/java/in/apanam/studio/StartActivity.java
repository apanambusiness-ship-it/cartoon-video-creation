package in.apanam.studio;

import android.app.Activity;
import com.android.billingclient.api.*;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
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
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

public class StartActivity extends Activity {
    private BillingClient play;
    private JavaScriptReplyProxy receiver;
    private String activeAccount;
    private boolean connecting, purchasing;

    private void setupStore(WebSettings settings) {
        settings.setUserAgentString(settings.getUserAgentString()+" StudioPlay/1");
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        play = BillingClient.newBuilder(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener((result, purchases) -> runOnUiThread(() -> {
                purchasing=false;
                if (result.getResponseCode()==BillingClient.BillingResponseCode.USER_CANCELED) send("cancel",null);
                else report(result,purchases);
            })).build();
        WebViewCompat.addWebMessageListener(webView,"StudioBilling",
            java.util.Collections.singleton("https://apanambusiness-ship-it.github.io"),
            (view,msg,origin,main,reply)->{
                if (!main || !membershipPage() || purchasing || connecting) return;
                receiver=reply;
                try {
                    JSONObject data=new JSONObject(msg.getData());
                    String sku=data.getString("sku");
                    String account=data.getString("account");
                    if (!account.matches("[0-9a-f]{64}") || !(sku.equals("restore") ||
                        sku.equals("studio_intro_15d") || sku.equals("studio_renew_30d"))) {
                        send("error",null); return;
                    }
                    activeAccount=account;
                    if (play.isReady()) queryOwned(sku);
                    else {
                        connecting=true;
                        play.startConnection(new BillingClientStateListener() {
                            public void onBillingSetupFinished(BillingResult r) {
                                connecting=false;
                                if(r.getResponseCode()==0) queryOwned(sku); else send("error",null);
                            }
                            public void onBillingServiceDisconnected() { connecting=false;send("error",null); }
                        });
                    }
                } catch(Exception e) {send("error",null);}
            });
    }

    private boolean membershipPage() {
        if(isDestroyed() || isFinishing() || webView.getUrl()==null) return false;
        Uri u=Uri.parse(webView.getUrl());
        return "https".equals(u.getScheme()) && "apanambusiness-ship-it.github.io".equals(u.getAuthority())
            && "/cartoon-video-creation/membership.html".equals(u.getPath());
    }

    private void send(String state,Purchase purchase) {
        if(receiver==null || !membershipPage()) return;
        try {
            JSONObject msg=new JSONObject().put("state",state);
            if(purchase!=null) msg.put("sku",purchase.getProducts().get(0)).put("token",purchase.getPurchaseToken());
            receiver.postMessage(msg.toString());
        } catch(Exception ignored) { /* Recovery remains available on next page load. */ }
    }

    private void report(BillingResult result,java.util.List<Purchase> purchases) {
        if(result.getResponseCode()!=0 || purchases==null){send("error",null);return;}
        for(Purchase p:purchases) {
            if(p.getAccountIdentifiers()==null || activeAccount==null ||
                !activeAccount.equals(p.getAccountIdentifiers().getObfuscatedAccountId())){send("account",null);return;}
            if(p.getPurchaseState()==Purchase.PurchaseState.PURCHASED) send("verify",p);
            else send("pending",null);
            return;
        }
        send("empty",null);
    }

    private void queryOwned(String sku) {
        play.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (r,list)->runOnUiThread(()->{
                if(!membershipPage())return;
                if(r.getResponseCode()!=0 || !list.isEmpty() || sku.equals("restore")){report(r,list);return;}
                QueryProductDetailsParams.Product product=QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(sku).setProductType(BillingClient.ProductType.INAPP).build();
                play.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder()
                    .setProductList(java.util.Collections.singletonList(product)).build(),
                    (status,details)->runOnUiThread(()->{
                        if(!membershipPage() || purchasing)return;
                        if(status.getResponseCode()!=0 || details.getProductDetailsList().size()!=1){send("error",null);return;}
                        ProductDetails item=details.getProductDetailsList().get(0);
                        ProductDetails.OneTimePurchaseOfferDetails offer=item.getOneTimePurchaseOfferDetails();
                        long price=sku.equals("studio_intro_15d")?10000000L:100000000L;
                        if(offer==null || !"INR".equals(offer.getPriceCurrencyCode()) || offer.getPriceAmountMicros()!=price){
                            send("price",null);return;
                        }
                        BillingFlowParams.ProductDetailsParams.Builder entry=BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(item);
                        if(offer.getOfferToken()!=null && !offer.getOfferToken().isEmpty())entry.setOfferToken(offer.getOfferToken());
                        BillingFlowParams params=BillingFlowParams.newBuilder().setObfuscatedAccountId(activeAccount)
                            .setProductDetailsParamsList(java.util.Collections.singletonList(entry.build())).build();
                        purchasing=true;
                        if(play.launchBillingFlow(this,params).getResponseCode()!=0){purchasing=false;send("error",null);}
                    }));
            }));
    }

    private WebView webView;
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
        finishFileSelection(null);
        if(play!=null)play.endConnection();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        if(BuildConfig.PLAY_STORE) setupStore(s);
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
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (!BuildConfig.PLAY_STORE || !req.isForMainFrame()) return false;
                Uri url=req.getUrl();
                return !("https".equals(url.getScheme()) && "apanambusiness-ship-it.github.io".equals(url.getAuthority()) && url.getPath()!=null && url.getPath().startsWith("/cartoon-video-creation/"));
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
