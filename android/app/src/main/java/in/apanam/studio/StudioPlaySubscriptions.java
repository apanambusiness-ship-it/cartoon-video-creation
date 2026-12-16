package in.apanam.studio;

import android.app.Activity;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.QueryProductDetailsParams;
import java.util.Collections;

/**
 * Play subscription discovery only. No purchases are launched and no entitlement is granted.
 * Production checkout requires authenticated server-side purchase token verification first.
 */
final class StudioPlaySubscriptions {
    static final String PRODUCT_ID = "apanam_premium_monthly";
    private final BillingClient client;
    private final Activity activity;
    private ProductDetails availableProduct;
    private boolean closed;

    StudioPlaySubscriptions(Activity activity) {
        this.activity = activity;
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> {
                // Intentionally do not grant access from a device-side callback.
                // Purchase token verification and acknowledgement must be server-backed.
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

    boolean isProductAvailable() { return availableProduct != null; }

    /**
     * Prepares the Play subscription checkout; intentionally gated until the
     * authenticated purchase callback and entitlement verification are connected.
     */
    BillingResult launchSubscription(boolean serverReady) {
        if (closed || !serverReady || !client.isReady() || availableProduct == null) {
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
                .setProductDetailsParamsList(Collections.singletonList(item))
                .build();
            return client.launchBillingFlow(activity, flow);
        }
        return null;
    }

    void close() {
        closed = true;
        availableProduct = null;
        client.endConnection();
    }
}
