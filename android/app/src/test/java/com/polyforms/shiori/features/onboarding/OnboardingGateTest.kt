package com.polyforms.shiori.features.onboarding

import com.polyforms.shiori.features.subscription.EntitlementState
import com.polyforms.shiori.features.subscription.QuotaState
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.account.AvatarHero
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.UnknownHostException

private class MemoryStore(var stored: LaunchMemory? = null) : LaunchMemoryStore {
    override fun read() = stored
    override fun write(memory: LaunchMemory) {
        stored = memory
    }
    override fun forget() {
        stored = null
    }
}

private class PlanRecorder : LaunchPlanReceiver {
    var started: EntitlementState? = null
    var remembered: Boolean? = null
    override suspend fun start(entitlement: EntitlementState, quota: QuotaState) {
        started = entitlement
    }
    override fun remember(isPremium: Boolean) {
        remembered = isPremium
    }
}

private fun launchState(completed: Boolean = true, premium: Boolean = true, firstName: String = "Léa") = LaunchState(
    firstName = firstName,
    avatar = AccountAvatar.Hero(AvatarHero.entries.first()),
    onboardingCompleted = completed,
    isAdmin = false,
    entitlement = EntitlementState(premium, null, null, null),
    quota = QuotaState(premium, 0, 10, 10, 0, 10, null),
)

private fun memory(uid: String = "reader-1", completed: Boolean = true) =
    LaunchMemory.of(uid, "Léa", AccountAvatar.Initials, completed, isAdmin = true, isPremium = true)

private val offline: suspend () -> LaunchState = { throw UnknownHostException("api.shiori") }

class OnboardingGateTest {
    @Test
    fun `a remembered account opens offline on its memory`() = runBlocking {
        val plan = PlanRecorder()
        val gate = OnboardingGate(MemoryStore(memory()), offline)
        gate.refresh("reader-1", plan)
        assertEquals(OnboardingGate.State.Ready, gate.state)
        assertEquals("Léa", gate.firstName)
        assertTrue(gate.isAdmin)
        assertEquals(true, plan.remembered)
    }

    @Test
    fun `an offline opening is said once per run`() = runBlocking {
        val gate = OnboardingGate(MemoryStore(memory()), offline)
        gate.refresh("reader-1", PlanRecorder())
        assertEquals("wifi.slash", gate.offlineNotice?.symbol)
        gate.offlineNotice = null
        gate.refresh("reader-1", PlanRecorder())
        assertNull(gate.offlineNotice)
    }

    @Test
    fun `an online opening says nothing`() = runBlocking {
        val gate = OnboardingGate(MemoryStore(memory())) { launchState() }
        gate.refresh("reader-1", PlanRecorder())
        assertNull(gate.offlineNotice)
    }

    @Test
    fun `a first launch offline says so in the app's words`() = runBlocking {
        val gate = OnboardingGate(MemoryStore(), offline)
        gate.refresh("reader-1", PlanRecorder())
        assertEquals(OnboardingGate.State.Failed("Pas de connexion internet. Réessayez une fois en ligne."), gate.state)
    }

    @Test
    fun `another account's memory is never used`() = runBlocking {
        val plan = PlanRecorder()
        val gate = OnboardingGate(MemoryStore(memory(uid = "reader-2")), offline)
        gate.refresh("reader-1", plan)
        assertTrue(gate.state is OnboardingGate.State.Failed)
        assertNull(gate.firstName)
        assertNull(plan.remembered)
    }

    @Test
    fun `the server's answer replaces the memory and is remembered`() = runBlocking {
        val store = MemoryStore(memory())
        val plan = PlanRecorder()
        val gate = OnboardingGate(store) { launchState(premium = false, firstName = "Lea") }
        gate.refresh("reader-1", plan)
        assertEquals(OnboardingGate.State.Ready, gate.state)
        assertEquals("Lea", gate.firstName)
        assertEquals(false, gate.isAdmin)
        assertEquals(false, plan.started?.isPremium)
        assertEquals("reader-1", store.stored?.uid)
        assertEquals(false, store.stored?.isPremium)
        assertEquals("Lea", store.stored?.firstName)
    }

    @Test
    fun `an unfinished onboarding is remembered as such`() = runBlocking {
        val gate = OnboardingGate(MemoryStore(memory(completed = false)), offline)
        gate.refresh("reader-1", PlanRecorder())
        assertEquals(OnboardingGate.State.Required, gate.state)
    }

    @Test
    fun `a new reader stays in the wizard offline`() = runBlocking {
        val gate = OnboardingGate(MemoryStore(), offline)
        gate.refresh("reader-1", PlanRecorder(), expectsNewReader = true)
        assertEquals(OnboardingGate.State.Required, gate.state)
    }

    @Test
    fun `finishing the wizard is remembered for the next launch`() = runBlocking {
        val store = MemoryStore()
        val gate = OnboardingGate(store, offline)
        gate.refresh("reader-1", PlanRecorder(), expectsNewReader = true)
        gate.markCompleted("Léa", AccountAvatar.Initials)
        assertEquals(true, store.stored?.onboardingCompleted)
        val next = OnboardingGate(store, offline)
        next.refresh("reader-1", PlanRecorder())
        assertEquals(OnboardingGate.State.Ready, next.state)
    }

    @Test
    fun `the avatar survives the memory`() {
        listOf(
            AccountAvatar.Hero(AvatarHero.entries.first()),
            AccountAvatar.Tinted(AvatarColor.entries.first()),
            AccountAvatar.Photo("https://example.com/me.jpg"),
            AccountAvatar.Initials,
        ).forEach { avatar ->
            assertEquals(avatar, LaunchMemory.of("reader-1", null, avatar, true, false, null).avatar)
        }
    }

    @Test
    fun `signing out erases the launch memory`() = runBlocking {
        val store = MemoryStore(memory())
        val gate = OnboardingGate(store) { launchState() }
        gate.refresh("reader-1", PlanRecorder())
        gate.reset()
        assertNull(store.stored)
    }
}
