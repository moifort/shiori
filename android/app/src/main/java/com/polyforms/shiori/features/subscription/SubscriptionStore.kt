package com.polyforms.shiori.features.subscription

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.android.billingclient.api.queryProductDetails
import com.android.billingclient.api.queryPurchasesAsync
import com.polyforms.shiori.shared.AnalyticsEvent
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.Showcase
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.reportError
import com.polyforms.shiori.shared.track
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * The plan, the scan allowance and the Play offers. Every purchase Play Billing reports is
 * handed to the server, which is the only one that grants Premium: the app takes nothing from
 * Play on its own word.
 */
class SubscriptionStore(context: Context) : com.polyforms.shiori.features.onboarding.LaunchPlanReceiver {
    var isPremium by mutableStateOf<Boolean?>(null)
        private set
    var quota by mutableStateOf<QuotaState?>(null)
        private set
    var products by mutableStateOf<List<ProductDetails>>(emptyList())
        private set
    var isLoading by mutableStateOf(false)
        private set
    var isPurchasing by mutableStateOf(false)
        private set
    /**
     * What the store sold, as the server last told us: the plan bought and when its paid period
     * ends. Null while unread, and for a reader given Premium without buying it.
     */
    var subscription by mutableStateOf<StoreSubscription?>(null)
        private set
    /** Whether Play will renew that subscription: null when unknown, false once cancelled. */
    var willRenew by mutableStateOf<Boolean?>(null)
        private set
    /** Set when a purchase or a restore failed in a way worth telling about. */
    var errorMessage by mutableStateOf<String?>(null)
    /** The alert's title over [errorMessage]: a restore that finds nothing is not a purchase that failed. */
    var errorTitle by mutableStateOf(L("Achat impossible"))
        private set

    private var appAccountToken: String? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var pendingPurchase: CompletableDeferred<Boolean>? = null

    private val billing: BillingClient = BillingClient.newBuilder(context.applicationContext)
        .setListener { result, purchases -> scope.launch { onPurchasesUpdated(result, purchases) } }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()

    suspend fun refresh() {
        isLoading = true
        try {
            runCatching { SubscriptionApi.state() }.getOrNull()?.let { (entitlement, quota) -> apply(entitlement, quota) }
            loadOffers()
        } finally {
            isLoading = false
        }
    }

    override suspend fun start(entitlement: EntitlementState, quota: QuotaState) {
        isLoading = true
        try {
            apply(entitlement, quota)
            loadOffers()
        } finally {
            isLoading = false
        }
    }

    /**
     * The plan the last launch read, drawn while the server cannot be asked: offline, a subscriber
     * is not shown the paywall. Never over an answer the server already gave.
     */
    override fun remember(isPremium: Boolean) {
        if (this.isPremium == null) this.isPremium = isPremium
    }

    private fun apply(entitlement: EntitlementState, quota: QuotaState) {
        apply(entitlement)
        this.quota = quota
    }

    private fun apply(entitlement: EntitlementState) {
        isPremium = entitlement.isPremium
        appAccountToken = entitlement.appAccountToken ?: appAccountToken
        subscription = StoreSubscription.of(entitlement)
    }

    /** A failure the sheet or the wall shows in an alert. */
    private fun fail(message: String, title: String = L("Achat impossible")) {
        errorTitle = title
        errorMessage = message
    }

    suspend fun refreshQuota() {
        quota = runCatching { SubscriptionApi.quota() }.getOrNull()
    }

    private suspend fun connect(): Boolean {
        if (billing.isReady) return true
        val ready = CompletableDeferred<Boolean>()
        billing.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                ready.complete(result.responseCode == BillingClient.BillingResponseCode.OK)
            }

            override fun onBillingServiceDisconnected() {
                ready.complete(false)
            }
        })
        return ready.await()
    }

    private suspend fun loadOffers() {
        if (Showcase.isOn || !connect()) return
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(
                SubscriptionProducts.all.map {
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(it)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()
                },
            )
            .build()
        val result = billing.queryProductDetails(params)
        products = result.productDetailsList.orEmpty()
        syncCurrentPurchases()
    }

    /** Starts Play's purchase sheet; true once the server granted Premium. */
    suspend fun purchase(activity: Activity, product: ProductDetails, withTrial: Boolean = false): Boolean {
        val token = appAccountToken
        if (token == null) {
            fail(L("Impossible de préparer l’achat. Réessayez dans un instant."))
            return false
        }
        // The free month's offer when it is asked for and Play still lists it; the base plan
        // otherwise, which charges from the first day.
        val offers = product.subscriptionOfferDetails.orEmpty()
        val trialOffer = offers.firstOrNull { offer -> offer.pricingPhases.pricingPhaseList.any { it.priceAmountMicros == 0L } }
        val offer = (if (withTrial) trialOffer else null)
            ?: offers.firstOrNull { it.offerId == null }
            ?: offers.firstOrNull()
            ?: return false
        isPurchasing = true
        try {
            val deferred = CompletableDeferred<Boolean>()
            pendingPurchase = deferred
            val params = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(
                    listOf(
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(product)
                            .setOfferToken(offer.offerToken)
                            .build(),
                    ),
                )
                .setObfuscatedAccountId(token)
                .build()
            val launch = billing.launchBillingFlow(activity, params)
            if (launch.responseCode != BillingClient.BillingResponseCode.OK) {
                pendingPurchase = null
                return false
            }
            val granted = deferred.await()
            if (granted) {
                track(AnalyticsEvent.PurchaseCompleted(product.productId))
                refreshQuota()
            }
            return granted
        } finally {
            isPurchasing = false
        }
    }

    private suspend fun onPurchasesUpdated(result: BillingResult, purchases: List<Purchase>?) {
        val pending = pendingPurchase
        pendingPurchase = null
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> {
                var granted = false
                for (purchase in purchases.orEmpty()) {
                    if (purchase.purchaseState == Purchase.PurchaseState.PENDING) {
                        fail(L("L’achat est en attente d’approbation."))
                    } else if (send(purchase)) {
                        granted = true
                    }
                }
                if (!granted && purchases.orEmpty().any { it.purchaseState == Purchase.PurchaseState.PURCHASED }) {
                    fail(L("L’achat a bien été enregistré, mais nous n’avons pas pu l’activer. Rouvrez l’app dans un instant : il sera repris automatiquement. Si rien ne change, touchez « Restaurer mes achats »."))
                }
                pending?.complete(granted)
            }
            BillingClient.BillingResponseCode.USER_CANCELED -> pending?.complete(false)
            else -> {
                fail(result.debugMessage.ifBlank { L("Achat impossible") })
                pending?.complete(false)
            }
        }
    }

    /**
     * « Restaurer mes achats »: what Play holds for this phone's account is handed to the server
     * again. When Play holds nothing, the server is asked before saying so: an account given
     * Premium (the comp list) owns no purchase and is Premium all the same, possibly since after
     * the app last read its plan. Returns whether the account came out of it Premium.
     */
    suspend fun restore(): Boolean {
        isPurchasing = true
        val title = L("Restaurer mes achats")
        try {
            if (connect() && syncCurrentPurchases()) {
                refreshQuota()
                return true
            }
            runCatching { SubscriptionApi.state() }.getOrNull()?.let { (entitlement, quota) ->
                apply(entitlement, quota)
                if (entitlement.isPremium) return true
            }
            fail(L("Aucun abonnement Boukin n’a été acheté avec ce compte Google Play."), title)
            return false
        } catch (error: Exception) {
            // Called off rather than refused — the reader left while it ran: nothing to tell them.
            if (isCancellation(error)) return false
            fail(reportError(error), title)
            return false
        } finally {
            isPurchasing = false
        }
    }

    /** Every subscription Play holds for this phone's account, handed to the server again. */
    private suspend fun syncCurrentPurchases(): Boolean {
        val owned = billing.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(),
        )
        // Whether Play will renew what it sold, for the subscriber's sheet.
        willRenew = owned.purchasesList.firstOrNull { it.purchaseState == Purchase.PurchaseState.PURCHASED }?.isAutoRenewing
        var granted = false
        for (purchase in owned.purchasesList) if (send(purchase)) granted = true
        return granted
    }

    private suspend fun send(purchase: Purchase): Boolean {
        if (purchase.purchaseState != Purchase.PurchaseState.PURCHASED) return false
        val state = runCatching { SubscriptionApi.syncPlay(purchase.purchaseToken) }.getOrNull() ?: return false
        apply(state)
        // The server acknowledges; this is the fallback should its call have failed.
        if (!purchase.isAcknowledged) {
            runCatching {
                billing.acknowledgePurchase(
                    AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.purchaseToken).build(),
                ) {}
            }
        }
        return state.isPremium
    }
}

/**
 * A subscription the store sold this account and whose paid period is not over: what « Gérer
 * l’abonnement » manages. Premium given without a purchase has none.
 */
data class StoreSubscription(val productId: String, val expiresOn: Instant?) {
    val isYearly: Boolean get() = productId == SubscriptionProducts.YEARLY
    val isMonthly: Boolean get() = productId == SubscriptionProducts.MONTHLY

    companion object {
        fun of(entitlement: EntitlementState, now: Instant = Instant.now()): StoreSubscription? {
            if (!entitlement.isPremium) return null
            val productId = entitlement.productId ?: return null
            val expiresOn = entitlement.expiresOn
            if (expiresOn != null && !expiresOn.isAfter(now)) return null
            return StoreSubscription(productId, expiresOn)
        }
    }
}

val LocalSubscriptionStore = staticCompositionLocalOf<SubscriptionStore> { error("No SubscriptionStore") }
