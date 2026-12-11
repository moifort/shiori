import SwiftUI

/// An author's or a narrator's page while its first answer is on its way: who
/// they are is already known from the row or the line that opened it, so the
/// hero stands where it will — their initials, their name — over a loader for
/// the rest, rather than a blank page.
struct PersonLoadingHero: View {
    let name: String
    var portraitSize: CGFloat = 160

    /// The first letter of the first and last words, as the page's own hero.
    private var initials: String {
        let words = name.split(separator: " ")
        let ends = words.count > 1 ? [words.first, words.last] : [words.first]
        return ends.compactMap { $0?.first }.map(String.init).joined().uppercased()
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                AuthorAvatar(initials: initials, portraitURL: nil, size: portraitSize)
                    .shadow(color: .black.opacity(0.4), radius: 18, y: 10)
                    .padding(.top, 128)
                Text(name)
                    .font(.title.weight(.bold))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 20)
                ProgressView()
                    .padding(.top, 28)
            }
            .frame(maxWidth: .infinity)
        }
        .scrollEdgeEffectHidden(true, for: .top)
        .ignoresSafeArea(edges: .top)
    }
}

#Preview {
    PersonLoadingHero(name: "Robin Hobb")
        .background(Color(.systemGroupedBackground))
}
