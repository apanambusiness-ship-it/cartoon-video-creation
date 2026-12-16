package in.apanam.studio;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.QueryProductDetailsParams;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Catalog preparation only. This never launches checkout, delivers access,
 * acknowledges or consumes a purchase. The web checkout gate stays closed.
 */
final class PlayCatalogProbe implements AutoCloseable {
    static final List<String> PRODUCT_IDS = Collections.unmodifiableList(Arrays.asList(
        "apanam_registration_15d", "apanam_manual_30d"));
    private static final String TAG = "APANAMPlayCatalog";
    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private BillingClient client;
    private volatile boolean closed;

    static boolean isEnabled(boolean playChannel, String packageName) {
        return playChannel && "in.apanam.studio".equals(packageName);
    }

    PlayCatalogProbe(Context context) {
        this.context = context.getApplicationContext();
    }

    // Called by StartActivity on its main thread, once per activity lifetime.
    void start() {
        if (closed || client != null ||
            !isEnabled(BuildConfig.STUDIO_PLAY_CHANNEL, context.getPackageName())) return;
        try {
            client = BillingClient.newBuilder(context)
                .setListener((result, purchases) -> {
                    // No purchase flow exists in this candidate. Do not log tokens or grant anything.
                    Log.i(TAG, "Purchase update received; fulfillment unavailable.");
                })
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) {
                    main.post(() -> {
                        if (closed || client == null) return;
                        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) query();
                        else Log.i(TAG, "Catalog setup status " + result.getResponseCode());
                    });
                }
                @Override public void onBillingServiceDisconnected() {
                    if (!closed) Log.i(TAG, "Play catalog disconnected.");
                }
            });
        } catch (RuntimeException ignored) {
            Log.w(TAG, "Play catalog could not initialize; checkout remains disabled.");
            close();
        }
    }

    private void query() {
        if (closed || client == null) return;
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : PRODUCT_IDS) {
            products.add(QueryProductDetailsParams.Product.newBuilder()
                .setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        }
        try {
            client.queryProductDetailsAsync(
                QueryProductDetailsParams.newBuilder().setProductList(products).build(),
                (result, details) -> {
                    if (closed) return;
                    int count = result.getResponseCode() == BillingClient.BillingResponseCode.OK
                        && details != null ? details.getProductDetailsList().size() : 0;
                    Log.i(TAG, "Catalog status " + result.getResponseCode() + "; fetched items " + count);
                });
        } catch (RuntimeException ignored) {
            Log.w(TAG, "Play catalog unavailable; checkout remains disabled.");
        }
    }

    @Override public void close() {
        closed = true;
        main.removeCallbacksAndMessages(null);
        BillingClient old = client;
        client = null;
        if (old != null) {
            try { old.endConnection(); }
            catch (RuntimeException ignored) { Log.w(TAG, "Play catalog connection closed with warning."); }
        }
    }
}
