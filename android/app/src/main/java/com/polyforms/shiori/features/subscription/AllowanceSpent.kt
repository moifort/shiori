package com.polyforms.shiori.features.subscription

import androidx.compose.runtime.Composable
import com.polyforms.shiori.features.subscription.components.pages.PremiumSheet
import com.polyforms.shiori.features.subscription.components.pages.PremiumTrigger
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.platform.ShioriAlert
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * What a lookup refused brings up. A subscriber is never refused a cover or a shelf book — past the
 * month's paid web searches they are described from the free catalogues — so only a typed title can
 * meet it: told to photograph the cover instead, and when the search by title comes back, never
 * sold the plan they already hold. An account without Premium gets the offer. The iOS `allowanceSpent`.
 */
@Composable
fun AllowanceSpent(trigger: PremiumTrigger, onDismiss: () -> Unit) {
    val store = LocalSubscriptionStore.current
    if (store.isPremium != true) {
        PremiumSheet(trigger, onDismiss)
        return
    }
    val renewsOn = store.quota?.renewsOn
    val message = if (renewsOn == null) {
        L("Photographiez plutôt sa couverture : le livre entre aussitôt, et la recherche par titre revient le mois prochain.")
    } else {
        val day = DateTimeFormatter.ofPattern("d MMMM", Locale.getDefault()).format(renewsOn.atZone(ZoneId.systemDefault()))
        L("Photographiez plutôt sa couverture : le livre entre aussitôt, et la recherche par titre revient le %@.", day)
    }
    ShioriAlert(L("Recherche web indisponible"), message, onDismiss = onDismiss)
}
