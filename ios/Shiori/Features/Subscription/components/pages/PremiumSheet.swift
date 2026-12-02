import StoreKit
import SwiftUI

/// Why the sheet came up. Only the headline changes: the offer is the same
/// whether it was reached from the settings or by running out of scans.
enum PremiumTrigger {
    case scanAllowanceSpent
    case discover
    case shelfImport

    var title: String {
        switch self {
        case .scanAllowanceSpent: return String(localized: "Scans épuisés")
        case .discover: return String(localized: "Shiori Premium")
        case .shelfImport: return String(localized: "Plusieurs livres d'un coup")
        }
    }

    /// What GA4 reads to tell the paywall that sells from the one that consoles.
    var analyticsName: String {
        switch self {
        case .scanAllowanceSpent: return "scan_allowance_spent"
        case .discover: return "discover"
        case .shelfImport: return "shelf_import"
        }
    }

    var message: String {
        switch self {
        case .scanAllowanceSpent:
            // Not "this month": the granted scans run out on their own schedule,
            // and this is shown once nothing is left anywhere.
            return String(localized: "Tous vos scans ont été utilisés. Premium vous en donne 30 par mois, et tient votre bibliothèque à jour.")
        case .discover:
            return String(localized: "Photographiez une couverture : le livre rejoint votre bibliothèque avec son résumé et sa série. Premium vous donne 30 scans par mois.")
        case .shelfImport:
            return String(localized: "Photographiez une étagère entière : chaque livre est reconnu, vous cochez ceux à ajouter. Réservé à Shiori Premium.")
        }
    }
}

/// The offer, with its prices read from the App Store rather than written here.
/// Carries what App Review requires: a visible restore button, the terms and the
/// privacy policy.
struct PremiumSheet: View {
    let trigger: PremiumTrigger
    @Environment(SubscriptionStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var managesSubscription = false

    /// A reader already Premium is shown their plan, never sold it again: a comped
    /// reader who tapped « Restaurer » on the offer was told nothing could be restored.
    private var isSubscriber: Bool { store.isPremium == true }

    var body: some View {
        NavigationStack {
            ScrollView {
                Group {
                    if store.isPremium == nil && store.isLoading {
                        // Not yet known: a subscriber must not glimpse the offer.
                        ProgressView()
                            .frame(maxWidth: .infinity, minHeight: 320)
                    } else if isSubscriber {
                        PremiumMembership(
                            subscription: store.subscription,
                            willRenew: store.willRenew,
                            quota: store.quota
                        )
                    } else {
                        VStack(spacing: 28) {
                            header
                            benefits
                            offers
                            legal
                        }
                    }
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 24)
                .animation(.smooth, value: isSubscriber)
            }
            .safeAreaInset(edge: .bottom) {
                if isSubscriber, store.subscription != nil {
                    manage
                }
            }
            .manageSubscriptionsSheet(isPresented: $managesSubscription)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { track(.paywallShown(trigger: trigger.analyticsName)) }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) { dismiss() }
                }
            }
            .alert(
                store.errorTitle,
                isPresented: Binding(
                    get: { store.errorMessage != nil },
                    set: { if !$0 { store.errorMessage = nil } }
                )
            ) {
                Button("OK", role: .cancel) { store.errorMessage = nil }
            } message: {
                Text(store.errorMessage ?? "")
            }
        }
        .task { await store.refresh() }
    }

    /// Where an App Store subscriber changes or cancels their plan: Apple's own sheet.
    private var manage: some View {
        VStack(spacing: 10) {
            Button {
                managesSubscription = true
            } label: {
                Text("Gérer l’abonnement")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .contentShape(.capsule)
                    .glassEffect(.regular.interactive(), in: .capsule)
            }
            .buttonStyle(.plain)
            Text("La résiliation se fait dans les réglages du compte App Store.")
                .font(.caption2)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 8)
    }

    private var header: some View {
        VStack(spacing: 12) {
            Image(systemName: "sparkles")
                .font(.system(size: 44))
                .foregroundStyle(.tint)
            Text(trigger.title)
                .font(.title2.bold())
                .multilineTextAlignment(.center)
            Text(trigger.message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    /// The same three lines as the wall: there is no free plan, so they are the app.
    private var benefits: some View {
        PremiumPromise()
    }

    /// The plans in the order they are declared in, not whatever the App Store
    /// returns: yearly first, the offer put forward.
    private var plans: [PremiumOffer] {
        #if DEBUG
        if Showcase.isOn { return Showcase.offers }
        #endif
        return SubscriptionProducts.all.compactMap { id in
            store.products.first { $0.id == id }.map(PremiumOffer.init)
        }
    }

    @ViewBuilder
    private var offers: some View {
        if store.isLoading && plans.isEmpty {
            ProgressView()
                .frame(maxWidth: .infinity, minHeight: 120)
        } else if plans.isEmpty {
            Text("Les offres ne sont pas disponibles pour le moment.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        } else {
            VStack(spacing: 12) {
                ForEach(plans) { plan in
                    OfferButton(
                        offer: plan,
                        savings: plan.id == SubscriptionProducts.yearly ? yearlySavings : nil,
                        isPurchasing: store.isPurchasing
                    ) {
                        guard let product = plan.product else { return }
                        if await store.purchase(product) { dismiss() }
                    }
                }
            }
        }
    }

    /// What the yearly plan saves against twelve months of the monthly plan,
    /// computed from the store's own prices so the label can never contradict
    /// them. Nil while either product is missing, or if the yearly plan does
    /// not actually save anything.
    private var yearlySavings: Decimal? {
        guard
            let yearly = plans.first(where: { $0.id == SubscriptionProducts.yearly }),
            let monthly = plans.first(where: { $0.id == SubscriptionProducts.monthly }),
            monthly.price > 0
        else { return nil }
        let twelveMonths = monthly.price * 12
        let savings = (twelveMonths - yearly.price) / twelveMonths
        return savings > 0 ? savings : nil
    }

    private var legal: some View {
        VStack(spacing: 12) {
            AsyncButton("Restaurer mes achats") {
                // Premium already, App Store or server: the sheet has nothing left to sell.
                if await store.restore() { dismiss() }
            }
                .font(.footnote)
                .disabled(store.isPurchasing)

            Text("L’abonnement se renouvelle automatiquement sauf résiliation au moins 24 heures avant la fin de la période en cours. La gestion et la résiliation se font dans les réglages du compte App Store.")
                .font(.caption2)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            HStack(spacing: 16) {
                Link("Conditions d’utilisation", destination: SubscriptionLinks.terms)
                Link("Confidentialité", destination: SubscriptionLinks.privacy)
            }
            .font(.caption2)
        }
    }
}

/// The two pages App Review requires a paywall to link to. Both must actually
/// answer: guideline 3.1.2 asks for a *functional* link, and the privacy policy
/// is the GitHub Pages site declared as the app's Privacy Policy URL in App Store
/// Connect, not the Firebase host, which never served that path.
enum SubscriptionLinks {
    static let terms = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!
    static let privacy = URL(string: "https://shiori.polyforms.co/privacy.html")!
}

/// One plan as the sheet draws it. The price and the period come from the
/// `Product`, never from a string in the app: Apple shows the storefront's own
/// currency and amount. Held apart from the `Product` because StoreKit's cannot
/// be built by hand, and the App Store captures draw the sheet without a store.
struct PremiumOffer: Identifiable {
    let id: String
    let name: String
    let displayPrice: String
    let price: Decimal
    /// "1 semaine offerte", for a plan that opens on a free trial.
    var trial: String?
    /// What a tap buys. Nil on a plan drawn for a capture.
    var product: Product?
    /// The yearly price over twelve months, written out for a plan drawn without a store.
    var perMonthForCapture: String?

    init(
        id: String, name: String, displayPrice: String, price: Decimal, trial: String? = nil,
        perMonthForCapture: String? = nil
    ) {
        self.id = id
        self.name = name
        self.displayPrice = displayPrice
        self.price = price
        self.trial = trial
        self.perMonthForCapture = perMonthForCapture
    }

    init(product: Product) {
        self.init(
            id: product.id,
            name: product.displayName,
            displayPrice: product.displayPrice,
            price: product.price,
            trial: product.subscription?.introductoryOffer
                .flatMap { $0.paymentMode == .freeTrial ? Self.trialLabel($0.period) : nil }
        )
        self.product = product
    }

    /// What a period of the plan bills, its period said beside the price: `34,99 € / an`.
    /// App Review wants the renewal price and its period read before the purchase.
    var billedPrice: String {
        switch id {
        case SubscriptionProducts.yearly: String(localized: "\(displayPrice) / an")
        case SubscriptionProducts.monthly: String(localized: "\(displayPrice) / mois")
        default: displayPrice
        }
    }

    /// The free period, in the unit the App Store declares it in: reading every
    /// period as days or months called a week a month.
    static func trialLabel(_ period: Product.SubscriptionPeriod) -> String {
        let count = period.value
        return switch period.unit {
        case .day: count == 1 ? String(localized: "1 jour offert") : String(localized: "\(count) jours offerts")
        case .week: count == 1
            ? String(localized: "1 semaine offerte")
            : String(localized: "\(count) semaines offertes")
        case .month: count == 1 ? String(localized: "1 mois offert") : String(localized: "\(count) mois offerts")
        case .year: count == 1 ? String(localized: "1 an offert") : String(localized: "\(count) ans offerts")
        @unknown default: String(localized: "Essai gratuit")
        }
    }
}

/// One offer. The optional savings ratio is computed by the sheet from the
/// loaded prices.
private struct OfferButton: View {
    let offer: PremiumOffer
    var savings: Decimal?
    let isPurchasing: Bool
    let buy: () async -> Void

    @State private var isBuying = false

    var body: some View {
        Button {
            Task {
                isBuying = true
                await buy()
                isBuying = false
            }
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 8) {
                        Text(offer.name)
                            .font(.headline)
                        if let savingsBadge {
                            // The tint is white in dark mode: a white label on it
                            // vanished. The wall's pill, in either appearance.
                            Text(savingsBadge)
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 2)
                                .background(.primary.opacity(0.16), in: Capsule())
                        }
                    }
                    if let trial = offer.trial {
                        Text(trial)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if isBuying {
                    ProgressView()
                } else {
                    Text(offer.billedPrice)
                        .font(.headline)
                }
            }
            .padding(.vertical, 14)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity)
            .background(.quaternary, in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .disabled(isPurchasing)
    }

    /// The saving as a tinted capsule next to the plan's name, `-30 %`.
    private var savingsBadge: String? {
        guard let savings,
            let percent = Self.percentFormatter.string(from: savings as NSDecimalNumber)
        else { return nil }
        return "-\(percent)"
    }

    private static let percentFormatter: NumberFormatter = {
        let formatter = NumberFormatter()
        formatter.numberStyle = .percent
        formatter.maximumFractionDigits = 0
        return formatter
    }()
}

#Preview("Allowance spent") {
    PremiumSheet(trigger: .scanAllowanceSpent)
        .environment(SubscriptionStore())
}

#Preview("Discover") {
    PremiumSheet(trigger: .discover)
        .environment(SubscriptionStore())
}
