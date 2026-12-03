package com.polyforms.shiori.features.subscription

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * What the Premium sheet offers to manage: only a subscription the store sold and whose paid
 * period runs. A reader given Premium has nothing to manage or restore. The iOS
 * `StoreSubscriptionTests`.
 */
class StoreSubscriptionTest {
    private val now = Instant.ofEpochSecond(1_800_000_000)

    private fun entitlement(premium: Boolean, productId: String?, expiresInDays: Long?) = EntitlementState(
        isPremium = premium,
        appAccountToken = "token",
        productId = productId,
        expiresOn = expiresInDays?.let { now.plus(it, ChronoUnit.DAYS) },
    )

    @Test
    fun premiumGivenWithoutPurchaseHasNoStoreSubscription() {
        assertNull(StoreSubscription.of(entitlement(true, null, null), now))
    }

    @Test
    fun runningYearlyPurchaseIsManaged() {
        val subscription = StoreSubscription.of(entitlement(true, SubscriptionProducts.YEARLY, 300), now)
        assertTrue(subscription?.isYearly == true)
        assertEquals(now.plus(300, ChronoUnit.DAYS), subscription?.expiresOn)
    }

    @Test
    fun lapsedPurchaseUnderAGrantIsNotManaged() {
        assertNull(StoreSubscription.of(entitlement(true, SubscriptionProducts.MONTHLY, -2), now))
    }

    @Test
    fun freeAccountHasNoStoreSubscription() {
        assertNull(StoreSubscription.of(entitlement(false, SubscriptionProducts.MONTHLY, 10), now))
    }
}
