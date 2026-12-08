package com.polyforms.shiori.features.subscription.components.organisms

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.subscription.QuotaState
import com.polyforms.shiori.features.subscription.StoreSubscription
import com.polyforms.shiori.features.subscription.SubscriptionProducts
import com.polyforms.shiori.features.subscription.components.molecules.PremiumPromise
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.grouped
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * What a Premium reader sees where the others are sold the plan: that they are Premium, how they
 * got it, what is left of the month's scans and what the plan gives. Pure: the sheet hands it the
 * store's answers. The iOS `PremiumMembership`.
 */
@Composable
fun PremiumMembership(subscription: StoreSubscription?, willRenew: Boolean?, quota: QuotaState?, modifier: Modifier = Modifier) {
    val colors = Shiori.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(22.dp)) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(Symbol("sparkles"), null, Modifier.size(44.dp), tint = colors.accent)
            Text(L("Vous êtes Premium"), style = Shiori.type.title2, color = colors.label, textAlign = TextAlign.Center)
            Text(membershipSummary(subscription, willRenew), style = Shiori.type.subheadline, color = colors.secondaryLabel, textAlign = TextAlign.Center)
        }
        if (quota != null) ScanAllowanceCard(quota)
        PremiumPromise(forSubscriber = true)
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

/** The month's scans left, out of the allowance, and when it starts again. */
@Composable
private fun ScanAllowanceCard(quota: QuotaState) {
    val colors = Shiori.colors
    val renews = quota.renewsOn?.let { L("Renouvelés le %@", DateText.dayMonthLong(DateText.local(it))) }
    val welcome = if (quota.welcomeRemaining > 0) L("%lld scans de bienvenue en plus", quota.welcomeRemaining) else null
    val footnote = listOfNotNull(renews, welcome).joinToString(" · ").ifEmpty { null }
    val fraction = (quota.remaining.toFloat() / quota.limit.coerceAtLeast(1)).coerceIn(0f, 1f)
    Column(
        Modifier
            .fillMaxWidth()
            .background(colors.tertiaryFill, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(L("Scans restants ce mois-ci"), style = Shiori.type.footnote, color = colors.secondaryLabel)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom) {
            Text(quota.remaining.grouped(), style = Shiori.type.largeTitle, color = colors.label)
            Text(L("sur %lld", quota.limit), style = Shiori.type.subheadline, color = colors.secondaryLabel, modifier = Modifier.padding(bottom = 6.dp))
        }
        Box(Modifier.fillMaxWidth().height(4.dp).background(colors.quaternaryLabel, CircleShape)) {
            Box(Modifier.fillMaxWidth(fraction).height(4.dp).background(colors.label, CircleShape))
        }
        if (footnote != null) Text(footnote, style = Shiori.type.caption, color = colors.secondaryLabel)
    }
}

private val previewQuota = QuotaState(
    isPremium = true, used = 3, limit = 30, remaining = 27, welcomeRemaining = 120, totalRemaining = 147,
    renewsOn = Instant.now().plus(30, ChronoUnit.DAYS),
)

@Preview(showBackground = true)
@Composable
private fun PremiumMembershipGivenPreview() = PreviewSurface(dark = true) {
    PremiumMembership(subscription = null, willRenew = null, quota = previewQuota.copy(welcomeRemaining = 0), modifier = Modifier.padding(20.dp))
}

@Preview(showBackground = true)
@Composable
private fun PremiumMembershipYearlyPreview() = PreviewSurface(dark = true) {
    PremiumMembership(
        subscription = StoreSubscription(SubscriptionProducts.YEARLY, Instant.now().plus(365, ChronoUnit.DAYS)),
        willRenew = true,
        quota = previewQuota,
        modifier = Modifier.padding(20.dp),
    )
}
