import Foundation
import Observation
import SwiftUI

/// What the gate hands the plan to: the subscription store in the app, a recorder in the tests.
@MainActor
protocol LaunchPlanReceiver: AnyObject {
    /// The plan and the allowance the launch request read.
    func start(with entitlement: EntitlementState, quota: QuotaState) async
    /// The plan the last launch read, while the server cannot be asked.
    func remember(isPremium: Bool)
}

/// Decides, once a Firebase user is signed in, whether to show the onboarding
/// wizard or the main app. Reads `me` at launch; `onboardingCompleted` drives the
/// choice. Lives at `AuthRoot` scope and is refreshed on sign-in / account switch.
///
/// The last answer is remembered per account (`LaunchMemory`): a launch that has one
/// opens on it at once and asks the server behind, so a phone offline opens on its
/// library rather than on an error. Only a first launch, with nothing remembered, waits.
@MainActor
@Observable
final class OnboardingGate {
    enum State: Equatable {
        case loading
        case required
        case ready
        case failed(String)
    }

    private(set) var state: State = .loading
    /// Whether the signed-in account may see the admin surfaces. Rides the same
    /// launch `me` query, so non-admins cost no extra call: the banner and the
    /// settings row are simply absent for them.
    private(set) var isAdmin = false
    /// The reader's first name, riding the same launch request: the profile
    /// settings draw it from here rather than asking the server again.
    private(set) var firstName: String?
    /// The reader's avatar, riding the same request: the home's toolbar draws it.
    private(set) var avatar: AccountAvatar = .initials
    /// Set when the app opened on its memory because the network was out of reach: the
    /// root shows it once, in the middle of the screen, and it fades by itself.
    var offlineNotice: Confirmation?
    /// The notice is said once per run of the app, never at each return to it.
    private var hasSaidOffline = false

    private let memory: LaunchMemoryStore
    private let launch: () async throws -> LaunchState
    /// The account the state belongs to, for the memory.
    private var uid: String?
    /// The wizard finished while the launch request was on its way: it knows better.
    private var completedByWizard = false

    init(
        memory: LaunchMemoryStore = SnapshotLaunchMemoryStore(),
        launch: @escaping () async throws -> LaunchState = { try await OnboardingAPI.launch() }
    ) {
        self.memory = memory
        self.launch = launch
    }

    /// The gate this run of the app routes with. A showcase run with `-offline` opens
    /// as a phone with no network does: on a remembered launch, the server out of reach.
    static func forThisRun() -> OnboardingGate {
        #if DEBUG
        if Showcase.isOn, ProcessInfo.processInfo.arguments.contains("-offline") {
            return OnboardingGate(memory: ShowcaseOfflineMemory()) { throw URLError(.notConnectedToInternet) }
        }
        #endif
        return OnboardingGate()
    }

    /// Reads where to route, and hands the plan and allowance that ride the same
    /// request to the subscription store: a launch costs one round trip. A new
    /// reader is in the wizard at once, this request going on behind it: a
    /// failure leaves them there, and only a finished account takes them out.
    /// An account the gate remembers opens on that memory while the request runs,
    /// and stays open if it fails.
    func refresh(uid: String?, subscriptions: LaunchPlanReceiver, expectsNewReader: Bool = false) async {
        self.uid = uid
        completedByWizard = false
        let remembered = memory.read().flatMap { $0.uid == uid ? $0 : nil }
        if expectsNewReader {
            state = .required
        } else if let remembered {
            isAdmin = remembered.isAdmin
            firstName = remembered.firstName
            avatar = remembered.avatar
            if let isPremium = remembered.isPremium { subscriptions.remember(isPremium: isPremium) }
            state = remembered.onboardingCompleted ? .ready : .required
        } else {
            state = .loading
        }
        do {
            let launch = try await launch()
            isAdmin = launch.isAdmin
            if !completedByWizard {
                // Over a remembered launch, whatever moved since changes in place.
                withAnimation(remembered == nil ? nil : .smooth) {
                    firstName = launch.firstName
                    avatar = launch.avatar
                    state = launch.onboardingCompleted ? .ready : .required
                }
            }
            remember(onboardingCompleted: launch.onboardingCompleted || completedByWizard,
                     isPremium: launch.entitlement.isPremium)
            await subscriptions.start(with: launch.entitlement, quota: launch.quota)
        } catch {
            let message = reportError(error)
            // The wizard, or the remembered app, stays: only a launch with nowhere to
            // open says it could not.
            if !expectsNewReader && remembered == nil && !completedByWizard { state = .failed(message) }
            if remembered != nil, isConnectivityLoss(error as NSError), !hasSaidOffline {
                hasSaidOffline = true
                offlineNotice = .offline
            }
        }
    }

    /// Called by the wizard on success to enter the app without a re-fetch,
    /// with the first name and the avatar the reader just gave.
    func markCompleted(firstName: String, avatar: AccountAvatar) {
        self.firstName = firstName
        self.avatar = avatar
        completedByWizard = true
        state = .ready
        remember(onboardingCompleted: true, isPremium: memory.read()?.isPremium)
    }

    /// An avatar changed from the profile settings, drawn at once everywhere.
    func showAvatar(_ avatar: AccountAvatar) {
        self.avatar = avatar
        if let remembered = memory.read(), remembered.uid == uid {
            remember(onboardingCompleted: remembered.onboardingCompleted, isPremium: remembered.isPremium)
        }
    }

    /// Clear the resolved state on sign-out so a different account signing in next
    /// never sees the previous user's state for a frame before `refresh()` runs.
    /// The account's launch memory goes with it: whoever signs in next never has the
    /// last reader's name, plan or admin flag on the phone, even unread. (The sign-out
    /// also deletes every snapshot; this does not rely on it.)
    func reset() {
        memory.forget()
        state = .loading
        isAdmin = false
        firstName = nil
        avatar = .initials
        uid = nil
        completedByWizard = false
        offlineNotice = nil
    }

    private func remember(onboardingCompleted: Bool, isPremium: Bool?) {
        guard let uid else { return }
        memory.write(LaunchMemory(
            uid: uid, firstName: firstName, avatar: avatar,
            onboardingCompleted: onboardingCompleted, isAdmin: isAdmin, isPremium: isPremium
        ))
    }
}
