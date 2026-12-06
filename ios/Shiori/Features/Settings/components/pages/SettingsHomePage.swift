import SwiftUI

/// Where a row of the settings leads, pushed by the screen.
enum SettingsDestination: Hashable {
    case profile
    case notifications
    case changelog
}

/// Everything the settings page can ask for, besides the rows it pushes.
enum SettingsHomeAction {
    case showPremium
    case showFeedback
    case openSource(ImportSource)
    case openGoodreads
}

/// The settings, reached from the dashboard: the account, the subscription,
/// the app itself, and the connected sources. The Audible connection lives
/// here rather than in an imports menu of its own — managing a linked account
/// is a setting, and the next source will sit beside it.
struct SettingsHomePage: View {
    /// The reader's first name, the profile row's title; "Profil" without one.
    let firstName: String?
    let avatar: AccountAvatar
    /// Who the account is, under the name.
    let profileSubtitle: String?
    /// Nil until the store answered.
    let isPremium: Bool?
    /// The reader refused the system permission for notifications.
    let notificationsBlocked: Bool
    let appVersion: String
    let buildNumber: String
    let onAction: (SettingsHomeAction) -> Void

    var body: some View {
        List {
            Section {
                NavigationLink(value: SettingsDestination.profile) {
                    profileRow
                }
                .accessibilityIdentifier("settings-profile")

                Button {
                    onAction(.showPremium)
                } label: {
                    SettingsRow(
                        icon: "sparkles",
                        title: isPremium == true ? "Shiori Premium" : "Découvrir Premium",
                        subtitle: subscriptionSubtitle
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("settings-premium")

                NavigationLink(value: SettingsDestination.notifications) {
                    SettingsRow(
                        icon: notificationsBlocked ? "bell.slash.fill" : "bell.badge.fill",
                        title: "Notifications",
                        subtitle: notificationsBlocked
                            ? String(localized: "Désactivées dans les réglages de l'iPhone")
                            : String(localized: "Prochaine sortie et nouvelle disponibilité")
                    )
                }
                .accessibilityIdentifier("settings-notifications")
            }

            Section("Sources") {
                ForEach(ImportSource.allCases) { source in
                    Button {
                        onAction(.openSource(source))
                    } label: {
                        SettingsRow(
                            logo: source.logo,
                            title: LocalizedStringKey(source.label),
                            subtitle: source.subtitle
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("settings-source-\(source.rawValue)")
                }
                // A file, not a connection: its own row after the two Amazon ones.
                Button {
                    onAction(.openGoodreads)
                } label: {
                    SettingsRow(
                        logo: "goodreads-logo",
                        title: "Goodreads",
                        subtitle: String(localized: "Import d'un fichier d'export")
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("settings-source-goodreads")
            }

            Section("Application") {
                NavigationLink(value: SettingsDestination.changelog) {
                    SettingsRow(
                        icon: "doc.text.fill",
                        title: "Version et nouveautés",
                        subtitle: "v\(appVersion) (\(buildNumber))"
                    )
                }
                .accessibilityIdentifier("settings-changelog")
                Button {
                    onAction(.showFeedback)
                } label: {
                    SettingsRow(
                        icon: "envelope.fill",
                        title: "Nous écrire",
                        subtitle: String(localized: "Signaler un problème ou proposer une idée")
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("settings-feedback")
            }
        }
        .navigationTitle("Réglages")
        .navigationBarTitleDisplayMode(.inline)
    }

    /// The reader's face and name, and, once the store says so, that they are
    /// Premium: a gold ring and a gold badge, the one coloured mark of the app,
    /// so a subscriber never has to guess (a comped reader could not tell).
    private var profileRow: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 7) {
                    if let firstName, !firstName.isEmpty {
                        Text(verbatim: firstName)
                    } else {
                        Text("Profil")
                    }
                    if isPremium == true {
                        PremiumBadge()
                            .transition(.scale(scale: 0.6).combined(with: .opacity))
                    }
                }
                if let profileSubtitle {
                    Text(verbatim: profileSubtitle)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
        } icon: {
            PremiumAvatar(avatar: avatar, firstName: firstName, isPremium: isPremium == true, size: 40)
        }
        .animation(.smooth, value: isPremium)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(.rect)
    }

    /// What the subscription gives today. The scan allowance is on the paywall
    /// itself, argued from the account's own numbers.
    private var subscriptionSubtitle: String? {
        switch isPremium {
        case true: String(localized: "Import IA illimité")
        case false: String(localized: "Un mois offert")
        case nil: nil
        }
    }
}

#Preview {
    NavigationStack {
        SettingsHomePage(
            firstName: "Thibaut", avatar: .hero(.carl),
            profileSubtitle: "lecteur@example.com", isPremium: false, notificationsBlocked: false,
            appVersion: "1.4", buildNumber: "212"
        ) { _ in }
    }
}

#Preview("Premium, notifications blocked") {
    NavigationStack {
        SettingsHomePage(
            firstName: "Thibaut", avatar: .hero(.carl),
            profileSubtitle: nil, isPremium: true, notificationsBlocked: true,
            appVersion: "1.4", buildNumber: "212"
        ) { _ in }
    }
}
