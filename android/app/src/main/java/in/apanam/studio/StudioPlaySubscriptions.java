package in.apanam.studio;

import android.app.Activity;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryPurchasesParams;
import java.util.List;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.QueryProductDetailsParams;
import java.util.Collections;

/**
 * Play subscription discovery and server-authorized checkout. No local entitlement is granted.
 * Production checkout requires authenticated server-side purchase token verification first.
 */
final class StudioPlaySubscriptions {
    static final String PRODUCT_ID = "apanam_premium_monthly";
    private final BillingClient client;
    private final Activity activity;
    private ProductDetails availableProduct;
    private boolean closed;
    private PurchaseTokenListener tokenListener;

    interface PurchaseTokenListener {
        void onPurchasedToken(String token);
    }

    void setPurchaseTokenListener(PurchaseTokenListener listener) {
        tokenListener = listener;
    }

    StudioPlaySubscriptions(Activity activity) {
        this.activity = activity;
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> {
                if (closed) return;
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    processPurchases(purchases);
                }
            })
            .enablePendingPurchases(PendingPurchasesParams.newBuilder()
                .enableOneTimeProducts().build())
            .build();
    }

    void connect() {
        if (closed) return;
        if (client.isReady()) {
            queryProduct();
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult result) {
                if (!closed && result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    queryProduct();
                    refreshPurchases();
                }
            }
            @Override public void onBillingServiceDisconnected() {
                availableProduct = null;
            }
        });
    }

    private void queryProduct() {
        QueryProductDetailsParams.Product product =
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(PRODUCT_ID)
                .setProductType(BillingClient.ProductType.SUBS)
                .build();
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product)).build();
        client.queryProductDetailsAsync(params, (result, details) -> {
            if (closed) return;
            availableProduct = result.getResponseCode() == BillingClient.BillingResponseCode.OK
                && !details.getProductDetailsList().isEmpty()
                ? details.getProductDetailsList().get(0) : null;
        });
    }

    void refreshPurchases() {
        if (closed || !client.isReady()) return;
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS).build();
        client.queryPurchasesAsync(params, (result, purchases) -> {
            if (!closed && result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                processPurchases(purchases);
            }
        });
    }

    private void processPurchases(List<Purchase> purchases) {
        if (closed || purchases == null || tokenListener == null) return;
        for (Purchase purchase : purchases) {
            if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
            if (!purchase.getProducts().contains(PRODUCT_ID)) continue;
            // Never grant premium or acknowledge locally. A logged-in server must verify.
            tokenListener.onPurchasedToken(purchase.getPurchaseToken());
        }
    }

    boolean isProductAvailable() { return availableProduct != null; }

    /**
     * Prepares the Play subscription checkout; intentionally gated until the
     * authenticated purchase callback and entitlement verification are connected.
     */
    BillingResult launchSubscription(String accountBinding) {
        if (closed || accountBinding == null || !accountBinding.matches("[A-Za-z0-9_-]{43}") || !client.isReady() || availableProduct == null) {
            return null;
        }
        java.util.List<ProductDetails.SubscriptionOfferDetails> offers =
            availableProduct.getSubscriptionOfferDetails();
        if (offers == null) return null;
        for (ProductDetails.SubscriptionOfferDetails offer : offers) {
            if (!"monthly-auto".equals(offer.getBasePlanId()) || offer.getOfferId() != null) continue;
            BillingFlowParams.ProductDetailsParams item =
                BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(availableProduct)
                    .setOfferToken(offer.getOfferToken())
                    .build();
            BillingFlowParams flow = BillingFlowParams.newBuilder()
                .setObfuscatedAccountId(accountBinding)
                .setProductDetailsParamsList(Collections.singletonList(item))
                .build();
            return client.launchBillingFlow(activity, flow);
        }
        return null;
    }

    void close() {
        closed = true;
        availableProduct = null;
        tokenListener = null;
        client.endConnection();
    }
}
