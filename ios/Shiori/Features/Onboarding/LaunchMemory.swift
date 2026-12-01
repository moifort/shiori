import Foundation

/// The last launch the server answered, kept so the next one can open without it: offline,
/// the gate routes from here and every page opens on its own snapshot, instead of the whole
/// app standing behind a « Connexion impossible ».
///
/// It belongs to one account: it names the Firebase uid it was read for and is never handed
/// to another, and it lives with the screens' snapshots, which the sign-out deletes.
struct LaunchMemory: Codable, Equatable, Sendable {
    let uid: String
    let firstName: String?
    let avatarHero: AvatarHero?
    let avatarColor: AvatarColor?
    let avatarURL: URL?
    let onboardingCompleted: Bool
    let isAdmin: Bool
    /// The plan as the server last said it. Offline it only routes: every paid call is
    /// still the server's to refuse.
    let isPremium: Bool?

    init(
        uid: String,
        firstName: String?,
        avatar: AccountAvatar,
        onboardingCompleted: Bool,
        isAdmin: Bool,
        isPremium: Bool?
    ) {
        self.uid = uid
        self.firstName = firstName
        self.onboardingCompleted = onboardingCompleted
        self.isAdmin = isAdmin
        self.isPremium = isPremium
        switch avatar {
        case let .hero(hero): (avatarHero, avatarColor, avatarURL) = (hero, nil, nil)
        case let .tinted(color): (avatarHero, avatarColor, avatarURL) = (nil, color, nil)
        case let .photo(url): (avatarHero, avatarColor, avatarURL) = (nil, nil, url)
        // A photo not sent yet is the server's to keep, not this file's.
        case .initials, .pickedPhoto: (avatarHero, avatarColor, avatarURL) = (nil, nil, nil)
        }
    }

    var avatar: AccountAvatar {
        if let avatarHero { return .hero(avatarHero) }
        if let avatarColor { return .tinted(avatarColor) }
        if let avatarURL { return .photo(avatarURL) }
        return .initials
    }
}

/// Where the gate reads and writes its memory: the snapshot cache in the app, a dictionary
/// in the tests.
@MainActor
protocol LaunchMemoryStore: AnyObject {
    func read() -> LaunchMemory?
    func write(_ memory: LaunchMemory)
    func forget()
}

@MainActor
final class SnapshotLaunchMemoryStore: LaunchMemoryStore {
    private let cache = SnapshotCache<LaunchMemory>("launch", version: 1)

    func read() -> LaunchMemory? { cache.read() }
    func write(_ memory: LaunchMemory) { cache.write(memory) }
    func forget() { cache.forget() }
}
