import Testing
@testable import Shiori

struct SuggestionWhyLineTests {
    @Test func theShortLineIsSetAsASentence() {
        #expect(SuggestionWhyLine.fallback(short: "comme Gagner la guerre", reason: "…") == "Comme Gagner la guerre")
    }

    @Test func withNoShortLineTheReasonStandsIn() {
        #expect(SuggestionWhyLine.fallback(short: "  ", reason: "Une raison.") == "Une raison.")
    }
}
