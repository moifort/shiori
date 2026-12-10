package com.polyforms.shiori.features.subscription.components.organisms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.subscription.StoreSubscription
import com.polyforms.shiori.features.subscription.SubscriptionProducts
import com.polyforms.shiori.features.subscription.components.molecules.PremiumPromise
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * What a Premium reader sees where the others are sold the plan: that they are Premium, how they
 * got it and what the plan gives. No scan count: Premium import is unlimited, so a gauge would
 * contradict the promise below it. Pure: the sheet hands it the
 * store's answers. The iOS `PremiumMembership`.
 */
@Composable
fun PremiumMembership(subscription: StoreSubscription?, willRenew: Boolean?, modifier: Modifier = Modifier) {
    val colors = Shiori.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(22.dp)) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(Symbol("sparkles"), null, Modifier.size(44.dp), tint = colors.accent)
            Text(L("Vous êtes Premium"), style = Shiori.type.title2, color = colors.label, textAlign = TextAlign.Center)
            Text(membershipSummary(subscription, willRenew), style = Shiori.type.subheadline, color = colors.secondaryLabel, textAlign = TextAlign.Center)
        }
        PremiumPromise()
    }
}

/** How the reader came to be Premium, in one sentence. */
fun membershipSummary(subscription: StoreSubscription?, willRenew: Boolean?): String {
    if (subscription == null) return L("Premium vous est offert : tout Boukin est ouvert, sans rien à payer.")
    val plan = when {
        subscription.isMonthly -> L("Premium mensuel")
        subscription.isYearly -> L("Premium annuel")
        else -> L("Premium")
    }
    val end = subscription.expiresOn?.let { DateText.dayMonthLongYear(DateText.local(it)) } ?: return plan
    return if (willRenew == false) L("%@, jusqu’au %@.", plan, end) else L("%@, renouvelé le %@.", plan, end)
}

@Preview(showBackground = true)
@Composable
private fun PremiumMembershipGivenPreview() = PreviewSurface(dark = true) {
    PremiumMembership(subscription = null, willRenew = null, modifier = Modifier.padding(20.dp))
}

@Preview(showBackground = true)
@Composable
private fun PremiumMembershipYearlyPreview() = PreviewSurface(dark = true) {
    PremiumMembership(
        subscription = StoreSubscription(SubscriptionProducts.YEARLY, Instant.now().plus(365, ChronoUnit.DAYS)),
        willRenew = true,
        modifier = Modifier.padding(20.dp),
    )
}
