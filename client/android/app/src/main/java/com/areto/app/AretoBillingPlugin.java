package com.areto.app;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

// The "remove ads" subscription through Google Play Billing. The app only opens Google's purchase
// window and passes the purchase token on: the server checks it with Google and acknowledges it
// (server/utils/playBilling.js). Everything that touches this object's fields runs on the main thread.
@CapacitorPlugin(name = "AretoBilling")
public class AretoBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private interface OfferFound {
        void run(ProductDetails product, ProductDetails.SubscriptionOfferDetails offer);
    }

    private static final class Waiting {
        final PluginCall call;
        final Runnable action;

        Waiting(PluginCall call, Runnable action) {
            this.call = call;
            this.action = action;
        }
    }

    private BillingClient client;
    private boolean connecting = false;
    private final List<Waiting> waiting = new ArrayList<>();
    private PluginCall buying; // the purchase() call waiting for Google Play's window to close
    private String buyingProduct;

    // { productId } -> { price } as Google Play writes it in the person's currency.
    @PluginMethod
    public void getSubscription(final PluginCall call) {
        final String productId = call.getString("productId");
        if (productId == null) {
            call.reject("productId is required");
            return;
        }
        whenReady(call, () -> findOffer(call, productId, call.getString("basePlanId"), (product, offer) -> {
            List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
            JSObject out = new JSObject();
            // The last phase is the one that repeats (an earlier one would be a free trial or a discount).
            out.put("price", phases.get(phases.size() - 1).getFormattedPrice());
            call.resolve(out);
        }));
    }

    // { productId } -> { purchaseToken }. Rejects with CANCELED, PENDING or FAILED.
    @PluginMethod
    public void purchase(final PluginCall call) {
        final String productId = call.getString("productId");
        if (productId == null) {
            call.reject("productId is required");
            return;
        }
        whenReady(call, () -> findOffer(call, productId, call.getString("basePlanId"), (product, offer) -> getActivity().runOnUiThread(() -> {
            if (buying != null) {
                call.reject("A purchase is already open", "FAILED");
                return;
            }
            buying = call;
            buyingProduct = productId;
            BillingFlowParams.Builder flow = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(
                    BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(product)
                        .setOfferToken(offer.getOfferToken())
                        .build()));
            // Premium: Google keeps this id on the purchase; the server accepts the purchase only for
            // the Areto account whose id it is, so a purchase cannot be handed to another account.
            String accountId = call.getString("accountId");
            if (accountId != null && !accountId.isEmpty()) {
                flow.setObfuscatedAccountId(accountId);
            }
            BillingFlowParams params = flow.build();
            BillingResult opened = client.launchBillingFlow(getActivity(), params);
            if (opened.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                finishPurchase(opened, null);
            }
        })));
    }

    // { productId } -> { purchaseToken } when this Google account has the subscription, else {}.
    @PluginMethod
    public void getOwned(final PluginCall call) {
        final String productId = call.getString("productId");
        if (productId == null) {
            call.reject("productId is required");
            return;
        }
        whenReady(call, () -> answerWithOwned(call, productId, false));
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        getActivity().runOnUiThread(() -> finishPurchase(result, purchases));
    }

    private void finishPurchase(BillingResult result, List<Purchase> purchases) {
        PluginCall call = buying;
        // Nothing waiting (a slow payment that cleared later): getOwned finds it on the next start.
        if (call == null) return;
        buying = null;
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            call.reject("Canceled", "CANCELED");
            return;
        }
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            answerWithOwned(call, buyingProduct, true);
            return;
        }
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase purchase : purchases) {
                if (!purchase.getProducts().contains(buyingProduct)) continue;
                if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                    call.reject("Payment pending", "PENDING");
                    return;
                }
                JSObject out = new JSObject();
                out.put("purchaseToken", purchase.getPurchaseToken());
                call.resolve(out);
                return;
            }
        }
        call.reject("Purchase failed: " + code, "FAILED");
    }

    private void answerWithOwned(PluginCall call, String productId, boolean mustExist) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS)
            .build();
        client.queryPurchasesAsync(params, (result, purchases) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Could not read purchases: " + result.getResponseCode(), "FAILED");
                return;
            }
            JSObject out = new JSObject();
            for (Purchase purchase : purchases) {
                if (purchase.getProducts().contains(productId)
                        && purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                    out.put("purchaseToken", purchase.getPurchaseToken());
                    call.resolve(out);
                    return;
                }
            }
            if (mustExist) call.reject("The subscription was not found", "FAILED");
            else call.resolve(out);
        });
    }

    // The subscription's ordinary offer (its base plan, without a special discount). A product with
    // several base plans (Premium: monthly, yearly) is asked for one by basePlanId; the older
    // "remove ads" product has one and passes null.
    private void findOffer(PluginCall call, String productId, String basePlanId, OfferFound found) {
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productId)
                    .setProductType(BillingClient.ProductType.SUBS)
                    .build()))
            .build();
        client.queryProductDetailsAsync(params, (result, details) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Could not read the subscription: " + result.getResponseCode(), "FAILED");
                return;
            }
            for (ProductDetails product : details.getProductDetailsList()) {
                List<ProductDetails.SubscriptionOfferDetails> offers = product.getSubscriptionOfferDetails();
                if (offers == null || offers.isEmpty()) continue;
                ProductDetails.SubscriptionOfferDetails chosen = basePlanId == null ? offers.get(0) : null;
                for (ProductDetails.SubscriptionOfferDetails offer : offers) {
                    boolean planMatches = basePlanId == null || basePlanId.equals(offer.getBasePlanId());
                    if (planMatches && offer.getOfferId() == null) {
                        chosen = offer;
                        break;
                    }
                }
                if (chosen == null) {
                    call.reject("That plan is not set up in Google Play", "NOT_FOUND");
                    return;
                }
                found.run(product, chosen);
                return;
            }
            call.reject("The subscription is not set up in Google Play", "NOT_FOUND");
        });
    }

    // Connects to Google Play if needed, then runs the action.
    private void whenReady(PluginCall call, Runnable action) {
        getActivity().runOnUiThread(() -> {
            if (client == null) {
                client = BillingClient.newBuilder(getContext())
                    .setListener(this)
                    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                    .enableAutoServiceReconnection()
                    .build();
            }
            if (client.isReady()) {
                action.run();
                return;
            }
            waiting.add(new Waiting(call, action));
            if (connecting) return;
            connecting = true;
            client.startConnection(new BillingClientStateListener() {
                @Override
                public void onBillingSetupFinished(BillingResult result) {
                    connected(result.getResponseCode());
                }

                @Override
                public void onBillingServiceDisconnected() {
                    connected(BillingClient.BillingResponseCode.SERVICE_DISCONNECTED);
                }
            });
        });
    }

    private void connected(int code) {
        getActivity().runOnUiThread(() -> {
            connecting = false;
            List<Waiting> now = new ArrayList<>(waiting);
            waiting.clear();
            for (Waiting next : now) {
                if (code == BillingClient.BillingResponseCode.OK) next.action.run();
                else next.call.reject("Google Play billing is not available: " + code, "UNAVAILABLE");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (client != null) client.endConnection();
        client = null;
    }
}
