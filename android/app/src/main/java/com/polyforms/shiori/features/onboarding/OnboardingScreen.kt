package com.polyforms.shiori.features.onboarding

import com.polyforms.shiori.features.goodreads.GoodreadsImportMode
import com.polyforms.shiori.features.goodreads.GoodreadsImportScreen
import com.polyforms.shiori.shared.platform.FullScreenCover
import com.polyforms.shiori.R
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.features.auth.LocalAuthSession
import com.polyforms.shiori.features.home.LibraryPreparation
import com.polyforms.shiori.features.subscription.LocalSubscriptionStore
import com.polyforms.shiori.features.subscription.SubscriptionWallScreen
import com.polyforms.shiori.features.onboarding.components.pages.LibraryStepPage
import com.polyforms.shiori.features.import.AmazonLogin
import com.polyforms.shiori.features.import.AmazonMarketplace
import com.polyforms.shiori.features.import.BackgroundSync
import com.polyforms.shiori.features.import.ImportApi
import com.polyforms.shiori.features.import.ImportSource
import com.polyforms.shiori.features.import.KindleApi
import com.polyforms.shiori.shared.AnalyticsEvent
import com.polyforms.shiori.shared.AppScope
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.components.atoms.AccountAvatarView
import com.polyforms.shiori.shared.components.molecules.MenuPicker
import com.polyforms.shiori.shared.components.organisms.AvatarPickerSheet
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.ActionLabel
import com.polyforms.shiori.shared.components.styles.ActionSize
import com.polyforms.shiori.shared.components.styles.PlainTextField
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.ShioriDivider
import com.polyforms.shiori.shared.components.styles.ShioriSwitch
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.platform.AmazonSignInSheet
import com.polyforms.shiori.shared.platform.ShioriAlert
import com.polyforms.shiori.shared.reportError
import com.polyforms.shiori.shared.shell.CoverVeil
import com.polyforms.shiori.shared.track
import kotlinx.coroutines.launch

/** What the onboarding asks of the server. */
interface OnboardingClient {
    suspend fun complete(firstName: String)
    suspend fun changeAvatar(avatar: AccountAvatar): AccountAvatar
    suspend fun startSignIn(source: ImportSource, marketplace: AmazonMarketplace): AmazonLogin
    suspend fun completeSignIn(source: ImportSource, code: String)
    fun beginPreparation(sources: List<ImportSource>, goodreads: Boolean)

    companion object {
        val live: OnboardingClient = object : OnboardingClient {
            override suspend fun complete(firstName: String) = OnboardingApi.completeOnboarding(firstName)
            override suspend fun changeAvatar(avatar: AccountAvatar) = OnboardingApi.changeAvatar(avatar)
            override suspend fun startSignIn(source: ImportSource, marketplace: AmazonMarketplace) =
                if (source == ImportSource.AUDIBLE) ImportApi.startSignIn(marketplace) else KindleApi.startSignIn(marketplace)
            override suspend fun completeSignIn(source: ImportSource, code: String) {
                if (source == ImportSource.AUDIBLE) {
                    ImportApi.completeSignIn(code)
                    BackgroundSync.audible.start(AppScope)
                } else {
                    KindleApi.completeSignIn(code)
                    BackgroundSync.kindle.start(AppScope)
                }
            }
            override fun beginPreparation(sources: List<ImportSource>, goodreads: Boolean) = LibraryPreparation.begin(sources, goodreads)
        }
    }
}

/**
 * A new reader's first steps: their first name and face, the free month, then the libraries to
 * connect (`OnboardingOrder`). `startsAtLibraries` goes straight to the library steps: a reader who
 * left the wizard on the free month and subscribed later, whose profile the server already holds.
 */
@Composable
fun OnboardingScreen(
    onCompleted: (String, AccountAvatar) -> Unit,
    client: OnboardingClient = OnboardingClient.live,
    startsAtLibraries: Boolean = false,
) {
    val scope = rememberCoroutineScope()
    val session = LocalAuthSession.current
    val subscriptions = LocalSubscriptionStore.current
    var step by remember { mutableStateOf(if (startsAtLibraries) OnboardingOrder.Step.LIBRARIES else OnboardingOrder.Step.FIRST_NAME) }
    var firstName by remember { mutableStateOf(session.suggestedFirstName ?: "") }
    var avatar by remember { mutableStateOf<AccountAvatar>(AccountAvatar.Tinted(AvatarColor.entries.random())) }
    var isSaving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var connectsAudible by remember { mutableStateOf(false) }
    var connectsKindle by remember { mutableStateOf(false) }
    var importsGoodreads by remember { mutableStateOf(false) }
    var goodreadsShown by remember { mutableStateOf(false) }
    var startedGoodreads by remember { mutableStateOf(false) }
    var marketplace by remember { mutableStateOf(AmazonMarketplace.suggested) }
    // One step per library ticked, each said before its sign-in; none while the libraries page shows.
    var steps by remember { mutableStateOf<OnboardingLibrarySteps?>(null) }
    val linked = remember { mutableListOf<ImportSource>() }
    var signingIn by remember { mutableStateOf<ImportSource?>(null) }
    var signIn by remember { mutableStateOf<AmazonLogin?>(null) }
    var isConnecting by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { if (!startsAtLibraries) track(AnalyticsEvent.OnboardingStarted) }
    // The free month taken, or a purchase restored: on to the libraries.
    LaunchedEffect(subscriptions.isPremium) {
        if (step == OnboardingOrder.Step.TRIAL && subscriptions.isPremium == true) step = OnboardingOrder.Step.LIBRARIES
    }

    fun enterApp() {
        OnboardingLibrariesPending.set(false, session.user?.uid)
        client.beginPreparation(linked.toList(), startedGoodreads)
        onCompleted(firstName.trim(), avatar)
    }
    // The next library's step, or the app once none is left.
    fun moveOn() {
        val advanced = steps?.advance()
        steps = advanced
        if (advanced?.isFinished == true) enterApp()
    }
    fun beginSteps() {
        val chosen = buildSet {
            if (connectsAudible) add(OnboardingLibrary.AUDIBLE)
            if (connectsKindle) add(OnboardingLibrary.KINDLE)
            if (importsGoodreads) add(OnboardingLibrary.GOODREADS)
        }
        val begun = OnboardingLibrarySteps.of(chosen)
        if (begun.isFinished) enterApp() else steps = begun
    }
    // Amazon's page for an Amazon library, the export screen for Goodreads.
    fun connect(library: OnboardingLibrary) {
        val source = library.amazonSource ?: run { goodreadsShown = true; return }
        scope.launch {
            signingIn = source
            isConnecting = true
            try {
                signIn = client.startSignIn(source, marketplace)
            } catch (failure: Exception) {
                reportError(failure)
                steps = steps?.failed()
            } finally {
                isConnecting = false
            }
        }
    }
    // The code Amazon handed back: the library is linked, its pass starts in the background, and
    // the step confirms it; a failed link is said on the step.
    suspend fun finishSignIn(code: String) {
        signIn = null
        val source = signingIn ?: return
        isConnecting = true
        try {
            client.completeSignIn(source, code)
            linked += source
            steps = steps?.connected()
        } catch (failure: Exception) {
            reportError(failure)
            steps = steps?.failed()
        } finally {
            isConnecting = false
        }
    }
    suspend fun complete() {
        val name = firstName.trim()
        if (name.isEmpty()) return
        isSaving = true
        try {
            client.complete(name)
            track(AnalyticsEvent.OnboardingCompleted)
            if (avatar != AccountAvatar.Initials) {
                avatar = try {
                    client.changeAvatar(avatar)
                } catch (failure: Exception) {
                    reportError(failure)
                    AccountAvatar.Initials
                }
            }
            OnboardingLibrariesPending.set(true, session.user?.uid)
            step = OnboardingOrder.afterProfile(subscriptions.isPremium)
        } catch (failure: Exception) {
            error = reportError(failure)
        } finally {
            isSaving = false
        }
    }

    // « Votre mois offert » takes the whole screen, as the wall does at launch.
    if (step == OnboardingOrder.Step.TRIAL) SubscriptionWallScreen() else Box(Modifier.fillMaxSize()) {
        CoverVeil(covering = true)
        Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(16.dp)) {
            when (step) {
                OnboardingOrder.Step.FIRST_NAME -> FirstNamePage(firstName, { firstName = it }, avatar, { avatar = it }) { scope.launch { complete() } }
                // Drawn above: buying through the wall syncs the purchase with the server before the
                // plan flips, so the library imports that follow run with the trial active.
                OnboardingOrder.Step.TRIAL -> Unit
                OnboardingOrder.Step.LIBRARIES -> {
                    val current = steps
                    val library = current?.current
                    if (current != null && library != null) {
                        key(library, current.phase) {
                            LibraryStepPage(
                                library,
                                current.number,
                                current.count,
                                current.phase,
                                current.next,
                                isConnecting,
                                onPrimary = {
                                    when (current.phase) {
                                        OnboardingLibrarySteps.Phase.CONNECTED -> moveOn()
                                        else -> connect(library)
                                    }
                                },
                                onSecondary = ::moveOn,
                            )
                        }
                    } else {
                        LibrariesOfferPage(
                            connectsAudible, { connectsAudible = it },
                            connectsKindle, { connectsKindle = it },
                            importsGoodreads, { importsGoodreads = it },
                            marketplace, { marketplace = it },
                            isConnecting,
                            onConnect = ::beginSteps,
                            onSkip = ::enterApp,
                        )
                    }
                }
            }
        }
        if (isSaving) CircularProgressIndicator(Modifier.align(Alignment.Center), color = Color.White)
    }
    // The export file: the import starts in the background, and the step confirms it.
    if (goodreadsShown) {
        FullScreenCover(onDismiss = { goodreadsShown = false }) {
            GoodreadsImportScreen(GoodreadsImportMode.ONBOARDING) { started ->
                goodreadsShown = false
                if (started) {
                    startedGoodreads = true
                    steps = steps?.connected()
                }
            }
        }
    }
    // Amazon's page, named after the library it is for. Closing it goes back to that step.
    signIn?.let { login ->
        AmazonSignInSheet(
            login,
            onCode = { scope.launch { finishSignIn(it) } },
            onCancel = { signIn = null },
            source = signingIn,
            subtitle = steps?.let { L("sur %@ · étape %lld sur %lld", marketplace.amazonLabel, it.number, it.count) },
        )
    }
    error?.let { ShioriAlert(L("Impossible de terminer"), it, onDismiss = { error = null }) }
}

@Composable
private fun Entrance(delay: Int, content: @Composable () -> Unit) {
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { shown = true }
    val progress by animateFloatAsState(if (shown) 1f else 0f, tween(450, delayMillis = delay), label = "entrance")
    Box(Modifier.graphicsLayer { alpha = progress; translationY = (1 - progress) * 40f }) { content() }
}

/** "Comment vous appelez-vous ?": the first name friends will see, and the face. */
@Composable
private fun FirstNamePage(firstName: String, onFirstName: (String) -> Unit, avatar: AccountAvatar, onAvatar: (AccountAvatar) -> Unit, onNext: () -> Unit) {
    var picking by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    val trimmed = firstName.trim()
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        Entrance(0) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Box(Modifier.plainClickable { picking = true }) {
                    AccountAvatarView(avatar, trimmed, 112.dp)
                    Box(Modifier.align(Alignment.BottomEnd).size(34.dp).background(Color.White.copy(alpha = 0.2f), CircleShape), contentAlignment = Alignment.Center) {
                        Icon(Symbol("pencil"), L("Modifier l'avatar"), Modifier.size(15.dp), tint = Color.White)
                    }
                }
            }
        }
        Entrance(40) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(L("Comment vous appelez-vous ?"), style = Shiori.type.title.copy(fontWeight = FontWeight.Bold), color = Color.White)
                Text(L("C'est le prénom que vos amis verront lors d'un partage."), style = Shiori.type.subheadline, color = Color.White.copy(alpha = 0.6f))
            }
        }
        Entrance(80) {
            PlainTextField(
                firstName,
                onFirstName,
                L("Prénom"),
                Modifier.fillMaxWidth().background(Color.White.copy(alpha = 0.14f), RoundedCornerShape(14.dp)).padding(16.dp),
                capitalization = KeyboardCapitalization.Words,
                focusRequester = focus,
                onDone = { if (trimmed.isNotEmpty()) onNext() },
            )
        }
        Spacer(Modifier.weight(1f))
        Entrance(160) {
            ActionButton(onNext, Modifier.fillMaxWidth(), size = ActionSize.LARGE, spansWidth = true, enabled = trimmed.isNotEmpty()) {
                ActionLabel(L("Continuer"), null, ActionSize.LARGE.side)
            }
        }
    }
    if (picking) AvatarPickerSheet(avatar, trimmed, { picking = false }, onAvatar)
}

/** "Vos bibliothèques": Audible and Kindle to connect, the store, Goodreads to import, now or later. */
@Composable
private fun LibrariesOfferPage(
    audible: Boolean,
    onAudible: (Boolean) -> Unit,
    kindle: Boolean,
    onKindle: (Boolean) -> Unit,
    goodreads: Boolean,
    onGoodreads: (Boolean) -> Unit,
    marketplace: AmazonMarketplace,
    onMarketplace: (AmazonMarketplace) -> Unit,
    isWorking: Boolean,
    onConnect: () -> Unit,
    onSkip: () -> Unit,
) {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        Entrance(0) {
            Box(Modifier.size(88.dp).background(Shiori.colors.orange, RoundedCornerShape(22.dp)), contentAlignment = Alignment.Center) {
                Icon(Symbol("books.vertical.fill"), null, Modifier.size(44.dp), tint = Color.White)
            }
        }
        Entrance(80) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(L("Vos bibliothèques"), style = Shiori.type.title.copy(fontWeight = FontWeight.Bold), color = Color.White)
                Text(
                    L("Connectez ou importez celles que vous utilisez : vos livres arrivent pendant que vous découvrez l'application. Vous pourrez aussi le faire plus tard depuis les réglages."),
                    style = Shiori.type.subheadline,
                    color = Color.White.copy(alpha = 0.6f),
                )
            }
        }
        Entrance(120) {
            Column(Modifier.background(Shiori.colors.secondaryGroupedBackground, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp).graphicsLayer { alpha = if (isWorking) 0.6f else 1f }) {
                SourceToggle(ImportSource.AUDIBLE.logo, "Audible", L("Vos livres audio, avec ce que vous avez déjà écouté."), audible, onAudible)
                ShioriDivider(Modifier.padding(start = 44.dp))
                SourceToggle(ImportSource.KINDLE.logo, "Kindle", L("Vos livres numériques, avec ceux que vous avez finis."), kindle, onKindle)
                ShioriDivider(Modifier.padding(start = 44.dp))
                MenuPicker(marketplace, AmazonMarketplace.entries, { it.amazonLabel }, onMarketplace, divider = false) {
                    Text(L("Boutique"), style = Shiori.type.body, color = Shiori.colors.label)
                }
            }
        }
        // Goodreads is a file, not a connection: a box of its own, under the Amazon store.
        Entrance(140) {
            Column(Modifier.offset(y = (-12).dp).background(Shiori.colors.secondaryGroupedBackground, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp).graphicsLayer { alpha = if (isWorking) 0.6f else 1f }) {
                SourceToggle(R.drawable.logo_goodreads, "Goodreads", L("Toute votre bibliothèque, avec vos notes et vos dates de lecture."), goodreads, onGoodreads)
            }
        }
        Spacer(Modifier.weight(1f))
        Entrance(160) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                ActionButton(onConnect, Modifier.fillMaxWidth(), size = ActionSize.LARGE, spansWidth = true, enabled = !isWorking && (audible || kindle || goodreads)) {
                    Box(contentAlignment = Alignment.Center) {
                        Row(Modifier.graphicsLayer { alpha = if (isWorking) 0f else 1f }, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            ActionLabel(L("Continuer"), null, ActionSize.LARGE.side)
                        }
                        if (isWorking) CircularProgressIndicator(Modifier.size(20.dp), color = Color.Black, strokeWidth = 2.dp)
                    }
                }
                ActionButton(onSkip, Modifier.fillMaxWidth(), fill = ActionFill.GLASS, size = ActionSize.LARGE, spansWidth = true, enabled = !isWorking) {
                    ActionLabel(L("Plus tard"), null, ActionSize.LARGE.side)
                }
            }
        }
    }
}

@Composable
private fun SourceToggle(logo: Int, title: String, detail: String, isOn: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.width(32.dp), contentAlignment = Alignment.Center) {
            Icon(painterResource(logo), null, Modifier.size(26.dp), tint = Shiori.colors.accent)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = Shiori.type.body, color = Shiori.colors.label)
            Text(detail, style = Shiori.type.caption, color = Shiori.colors.secondaryLabel)
        }
        ShioriSwitch(isOn, onChange)
    }
}
