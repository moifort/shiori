package com.polyforms.shiori.features.auth

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.polyforms.shiori.ContentView
import com.polyforms.shiori.features.onboarding.AccountEnvironment
import com.polyforms.shiori.features.onboarding.LocalAccount
import com.polyforms.shiori.features.onboarding.OnboardingGate
import com.polyforms.shiori.features.onboarding.OnboardingLibrariesPending
import com.polyforms.shiori.features.onboarding.OnboardingOrder
import com.polyforms.shiori.features.onboarding.OnboardingScreen
import com.polyforms.shiori.features.subscription.LocalSubscriptionStore
import com.polyforms.shiori.features.subscription.SubscriptionStore
import com.polyforms.shiori.shared.AuthEvents
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.Showcase
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.styles.ShioriTheme
import com.polyforms.shiori.shared.services.AppSupportGate
import com.polyforms.shiori.shared.shell.CoverVeil
import com.polyforms.shiori.shared.shell.CoverWall
import com.polyforms.shiori.shared.shell.LaunchCurtainHost
import com.polyforms.shiori.shared.components.molecules.ConfirmationHost
import com.polyforms.shiori.shared.shell.OpeningProgress
import com.polyforms.shiori.shared.shell.UpdateRequiredView

/**
 * The root: the update gate, the sign-in over the cover wall, the onboarding, then the app,
 * under the launch curtain until the launch request answered.
 */
@Composable
fun AuthRoot() {
    val context = LocalContext.current
    val session = remember { AuthSession() }
    val gate = remember { OnboardingGate() }
    val support = remember { AppSupportGate() }
    val subscriptions = remember { SubscriptionStore(context) }
    val showcase = Showcase.isOn

    LaunchedEffect(Unit) {
        AuthEvents.onAccountMayBeGone = { AuthSession.dropSessionIfAccountIsGone() }
        if (!showcase) support.check()
    }
    val scope = rememberCoroutineScope()
    // Back to the front: the floor may have been raised meanwhile.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { if (!showcase) scope.launch { support.check() } }
    // The library steps still ahead of the account, read when it signs in.
    var librariesPending by remember { mutableStateOf(false) }
    // The launch curtain is gone: a word meant to be seen waits for it.
    var curtainLifted by remember { mutableStateOf(false) }
    // The account the launch is remembered for: the signed-in reader, or the showcase's.
    val accountID = if (showcase) "showcase" else session.user?.uid
    LaunchedEffect(session.user?.uid) {
        librariesPending = !showcase && OnboardingLibrariesPending.isPending(session.user?.uid)
        if (session.user != null || showcase) gate.refresh(accountID, subscriptions, session.isFirstAuthorization) else gate.reset()
    }

    val update = support.state as? AppSupportGate.State.UpdateRequired
    val route = if (gate.state == OnboardingGate.State.Loading && session.isFirstAuthorization) OnboardingGate.State.Required else gate.state
    // Where an account whose onboarding the server holds opens: the wall, the library steps it has
    // not seen yet, or the app.
    val readyRoute = OnboardingOrder.ready(requiresSubscription = !showcase && subscriptions.isPremium == false, librariesPending = librariesPending)
    val showsWall = update == null && !showcase && (
        session.user == null || gate.state == OnboardingGate.State.Loading || gate.state == OnboardingGate.State.Required ||
            (gate.state == OnboardingGate.State.Ready && readyRoute == OnboardingOrder.Ready.LIBRARIES)
        )

    CompositionLocalProvider(
        LocalAuthSession provides session,
        LocalSubscriptionStore provides subscriptions,
        LocalAccount provides AccountEnvironment(gate.isAdmin, gate.firstName, gate.avatar, gate::showAvatar),
    ) {
        LaunchCurtainHost(ready = session.user == null || gate.state != OnboardingGate.State.Loading, onLifted = { curtainLifted = true }) {
            Box(Modifier.fillMaxSize()) {
                if (showsWall) CoverWall()
                when {
                    update != null -> UpdateRequiredView(update.storeURL)
                    session.user == null && !showcase -> ShioriTheme(dark = true) { LoginScreen() }
                    else -> when (route) {
                        OnboardingGate.State.Loading -> ShioriTheme(dark = true) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                CoverVeil(covering = true)
                                OpeningProgress(L("Préparation de votre bibliothèque…"))
                            }
                        }
                        OnboardingGate.State.Required -> ShioriTheme(dark = true) {
                            val context = androidx.compose.ui.platform.LocalContext.current
                            OnboardingScreen(onCompleted = { name, avatar ->
                                librariesPending = false
                                gate.markCompleted(name, avatar)
                                // A new reader who did not arrive on a link may have one waiting: from
                                // Google Play's install referrer, or copied by the invitation page.
                                if (com.polyforms.shiori.MainActivity.invitations.replayCache.isEmpty()) {
                                    com.polyforms.shiori.features.friends.PastedInvitation.markPending(context)
                                }
                            })
                        }
                        // No free plan: the wall stands in for the app until the account subscribes,
                        // the library's preparation going on behind it.
                        OnboardingGate.State.Ready -> if (readyRoute == OnboardingOrder.Ready.WALL) {
                            com.polyforms.shiori.features.subscription.SubscriptionWallScreen()
                        } else if (readyRoute == OnboardingOrder.Ready.LIBRARIES) {
                            // Left the wizard on the free month and subscribed since: the library steps
                            // they have not seen, then the app.
                            ShioriTheme(dark = true) {
                                OnboardingScreen(onCompleted = { _, _ -> librariesPending = false }, startsAtLibraries = true)
                            }
                        } else Box(Modifier.fillMaxSize()) {
                            ContentView()
                            // Opened on its memory, the network out of reach: said once, in the
                            // middle, gone by itself.
                            ConfirmationHost(if (curtainLifted) gate.offlineNotice else null) { gate.offlineNotice = null }
                            if (com.polyforms.shiori.features.home.LibraryPreparation.isActive) {
                                ShioriTheme(dark = true) {
                                    Box(Modifier.fillMaxSize()) {
                                        CoverVeil(covering = true)
                                        com.polyforms.shiori.features.home.LibraryPreparationView()
                                    }
                                }
                            }
                        }
                        is OnboardingGate.State.Failed -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            FailureState(L("Connexion impossible"), route.message) { gate.refresh(accountID, subscriptions) }
                        }
                    }
                }
            }
        }
    }
}
