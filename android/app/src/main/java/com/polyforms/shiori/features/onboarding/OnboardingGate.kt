package com.polyforms.shiori.features.onboarding

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.subscription.EntitlementState
import com.polyforms.shiori.features.subscription.QuotaState
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.components.molecules.Confirmation
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.isConnectivityLoss
import com.polyforms.shiori.shared.reportError

/** What the gate hands the plan to: the subscription store in the app, a recorder in the tests. */
interface LaunchPlanReceiver {
    /** The plan and the allowance the launch request read. */
    suspend fun start(entitlement: EntitlementState, quota: QuotaState)

    /** The plan the last launch read, while the server cannot be asked. */
    fun remember(isPremium: Boolean)
}

/**
 * Whether a signed-in reader goes to the onboarding or the app, read off the launch request.
 *
 * The last answer is remembered per account (`LaunchMemory`): a launch that has one opens on it at
 * once and asks the server behind, so a phone offline opens on its library rather than on an
 * error. Only a first launch, with nothing remembered, waits.
 */
class OnboardingGate(
    private val memory: LaunchMemoryStore = SnapshotLaunchMemoryStore(),
    private val launch: suspend () -> LaunchState = { OnboardingApi.launch() },
) {
    sealed interface State {
        data object Loading : State
        data object Required : State
        data object Ready : State
        data class Failed(val message: String) : State
    }

    var state by mutableStateOf<State>(State.Loading)
        private set
    var isAdmin by mutableStateOf(false)
        private set
    var firstName by mutableStateOf<String?>(null)
        private set
    var avatar by mutableStateOf<AccountAvatar>(AccountAvatar.Initials)
        private set

    /**
     * Set when the app opened on its memory because the network was out of reach: the root shows
     * it once, in the middle of the screen, and it fades by itself.
     */
    var offlineNotice by mutableStateOf<Confirmation?>(null)

    /** The notice is said once per run of the app, never at each return to it. */
    private var hasSaidOffline = false

    /** The account the state belongs to, for the memory. */
    private var uid: String? = null

    /** The wizard finished while the launch request was on its way: it knows better. */
    private var completedByWizard = false

    /**
     * Reads where to route, and hands the plan and allowance that ride the same request to the
     * subscription store. A new reader is in the wizard at once, this request going on behind it.
     * An account the gate remembers opens on that memory while the request runs, and stays open if
     * it fails.
     */
    suspend fun refresh(uid: String?, subscriptions: LaunchPlanReceiver, expectsNewReader: Boolean = false) {
        this.uid = uid
        completedByWizard = false
        val remembered = memory.read()?.takeIf { it.uid == uid }
        when {
            expectsNewReader -> state = State.Required
            remembered != null -> {
                isAdmin = remembered.isAdmin
                firstName = remembered.firstName
                avatar = remembered.avatar
                remembered.isPremium?.let { subscriptions.remember(it) }
                state = if (remembered.onboardingCompleted) State.Ready else State.Required
            }
            else -> state = State.Loading
        }
        try {
            val launch = launch()
            isAdmin = launch.isAdmin
            if (!completedByWizard) {
                // Over a remembered launch, whatever moved since changes in place.
                firstName = launch.firstName
                avatar = launch.avatar
                state = if (launch.onboardingCompleted) State.Ready else State.Required
            }
            remember(launch.onboardingCompleted || completedByWizard, launch.entitlement.isPremium)
            subscriptions.start(launch.entitlement, launch.quota)
        } catch (error: Exception) {
            if (isCancellation(error)) throw error
            val message = reportError(error)
            // The wizard, or the remembered app, stays: only a launch with nowhere to open says it could not.
            if (!expectsNewReader && remembered == null && !completedByWizard) state = State.Failed(message)
            if (remembered != null && isConnectivityLoss(error) && !hasSaidOffline) {
                hasSaidOffline = true
                offlineNotice = Confirmation.offline
            }
        }
    }

    fun markCompleted(firstName: String, avatar: AccountAvatar) {
        this.firstName = firstName
        this.avatar = avatar
        completedByWizard = true
        state = State.Ready
        remember(true, memory.read()?.isPremium)
    }

    /** An avatar changed from the profile settings, drawn at once everywhere. */
    fun showAvatar(avatar: AccountAvatar) {
        this.avatar = avatar
        memory.read()?.takeIf { it.uid == uid }?.let { remember(it.onboardingCompleted, it.isPremium) }
    }

    /**
     * Clears the resolved state on sign-out so a different account signing in next never sees the
     * previous user's state for a frame. The account's launch memory goes with it: whoever signs in
     * next never has the last reader's name, plan or admin flag on the phone, even unread. (The
     * sign-out also deletes every snapshot; this does not rely on it.)
     */
    fun reset() {
        state = State.Loading
        isAdmin = false
        firstName = null
        avatar = AccountAvatar.Initials
        uid = null
        completedByWizard = false
        offlineNotice = null
        memory.forget()
    }

    private fun remember(onboardingCompleted: Boolean, isPremium: Boolean?) {
        val uid = uid ?: return
        memory.write(LaunchMemory.of(uid, firstName, avatar, onboardingCompleted, isAdmin, isPremium))
    }
}

/** What the screens read of the account: its admin flag, first name and face. */
data class AccountEnvironment(
    val isAdmin: Boolean = false,
    val firstName: String? = null,
    val avatar: AccountAvatar = AccountAvatar.Initials,
    val showAvatar: (AccountAvatar) -> Unit = {},
)

val LocalAccount = androidx.compose.runtime.staticCompositionLocalOf { AccountEnvironment() }
