import Foundation
import Testing
@testable import Shiori

@MainActor
private final class MemoryStore: LaunchMemoryStore {
    var stored: LaunchMemory?
    init(_ stored: LaunchMemory? = nil) { self.stored = stored }
    func read() -> LaunchMemory? { stored }
    func write(_ memory: LaunchMemory) { stored = memory }
    func forget() { stored = nil }
}

@MainActor
private final class PlanRecorder: LaunchPlanReceiver {
    var started: EntitlementState?
    var remembered: Bool?
    func start(with entitlement: EntitlementState, quota: QuotaState) async { started = entitlement }
    func remember(isPremium: Bool) { remembered = isPremium }
}

private let offline = NSError(domain: NSURLErrorDomain, code: NSURLErrorNotConnectedToInternet)

private func launchState(completed: Bool = true, premium: Bool = true, firstName: String = "Léa") -> LaunchState {
    LaunchState(
        firstName: firstName, avatar: .tinted(.allCases[0]), onboardingCompleted: completed, isAdmin: false,
        entitlement: EntitlementState(isPremium: premium, appAccountToken: nil, productId: nil, expiresOn: nil),
        quota: QuotaState(
            isPremium: premium, used: 0, limit: 10, remaining: 10, welcomeRemaining: 0,
            totalRemaining: 10, renewsOn: nil
        )
    )
}

private func memory(uid: String = "reader-1", completed: Bool = true) -> LaunchMemory {
    LaunchMemory(
        uid: uid, firstName: "Léa", avatar: .initials, onboardingCompleted: completed,
        isAdmin: true, isPremium: true
    )
}

@MainActor
struct OnboardingGateTests {
    @Test func aRememberedAccountOpensOfflineOnItsMemory() async {
        let plan = PlanRecorder()
        let gate = OnboardingGate(memory: MemoryStore(memory())) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: plan)
        #expect(gate.state == .ready)
        #expect(gate.firstName == "Léa")
        #expect(gate.isAdmin)
        #expect(plan.remembered == true)
    }

    @Test func anOfflineOpeningIsSaidOncePerRun() async {
        let gate = OnboardingGate(memory: MemoryStore(memory())) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(gate.offlineNotice?.symbol == "wifi.slash")
        gate.offlineNotice = nil
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(gate.offlineNotice == nil)
    }

    @Test func anOnlineOpeningSaysNothing() async {
        let gate = OnboardingGate(memory: MemoryStore(memory())) { launchState() }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(gate.offlineNotice == nil)
    }

    @Test func aFirstLaunchOfflineSaysSoInFrench() async {
        let gate = OnboardingGate(memory: MemoryStore()) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(gate.state == .failed(String(localized: "Pas de connexion internet. Réessayez une fois en ligne.")))
    }

    @Test func anotherAccountsMemoryIsNeverUsed() async {
        let plan = PlanRecorder()
        let gate = OnboardingGate(memory: MemoryStore(memory(uid: "someone-else"))) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: plan)
        #expect(gate.firstName == nil)
        #expect(plan.remembered == nil)
        if case .failed = gate.state {} else { Issue.record("expected the failure screen, got \(gate.state)") }
    }

    @Test func theServersAnswerReplacesTheMemoryAndIsRemembered() async {
        let store = MemoryStore(memory())
        let plan = PlanRecorder()
        let gate = OnboardingGate(memory: store) { launchState(premium: false, firstName: "Lea") }
        await gate.refresh(uid: "reader-1", subscriptions: plan)
        #expect(gate.state == .ready)
        #expect(gate.firstName == "Lea")
        #expect(gate.isAdmin == false)
        #expect(plan.started?.isPremium == false)
        #expect(store.stored?.uid == "reader-1")
        #expect(store.stored?.isPremium == false)
        #expect(store.stored?.firstName == "Lea")
    }

    @Test func anUnfinishedOnboardingIsRememberedAsSuch() async {
        let gate = OnboardingGate(memory: MemoryStore(memory(completed: false))) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(gate.state == .required)
    }

    @Test func aNewReaderStaysInTheWizardOffline() async {
        let gate = OnboardingGate(memory: MemoryStore()) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder(), expectsNewReader: true)
        #expect(gate.state == .required)
    }

    @Test func finishingTheWizardIsRememberedForTheNextLaunch() async {
        let store = MemoryStore()
        let gate = OnboardingGate(memory: store) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder(), expectsNewReader: true)
        gate.markCompleted(firstName: "Léa", avatar: .initials)
        #expect(store.stored?.onboardingCompleted == true)
        let next = OnboardingGate(memory: store) { throw offline }
        await next.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        #expect(next.state == .ready)
    }

    @Test func signingOutErasesTheMemory() async {
        let store = MemoryStore(memory())
        let gate = OnboardingGate(memory: store) { throw offline }
        await gate.refresh(uid: "reader-1", subscriptions: PlanRecorder())
        gate.reset()
        #expect(store.stored == nil)
        #expect(gate.state == .loading)
        #expect(gate.firstName == nil)
    }

    @Test func theAvatarSurvivesTheMemory() {
        let photo = URL(string: "https://example.com/a.jpg")!
        for avatar in [AccountAvatar.initials, .tinted(.allCases[0]), .hero(.allCases[0]), .photo(photo)] {
            let memory = LaunchMemory(
                uid: "u", firstName: nil, avatar: avatar, onboardingCompleted: true, isAdmin: false, isPremium: nil
            )
            #expect(memory.avatar == avatar)
        }
    }
}
