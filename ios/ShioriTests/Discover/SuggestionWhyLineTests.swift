import Testing
@testable import Shiori

struct SuggestionWhyLineTests {
    @Test func theShortLineIsSetAsASentence() {
        #expect(SuggestionWhyLine.fallback(short: "comme Gagner la guerre", reason: "…") == "Comme Gagner la guerre")
    }

    @Test func withNoShortLineTheReasonStandsIn() {
        #expect(SuggestionWhyLine.fallback(short: "  ", reason: "Une raison.") == "Une raison.")
    }

    @Test func theSentenceNamesTwoTitlesAndCountsTheOthers() {
        let named = SuggestionWhyLine.named(["Blood Song", "La Première Loi", "Gagner la guerre"])
        #expect(named.titles == ["Blood Song", "La Première Loi"])
        #expect(named.others == 1)
    }

    @Test func aSingleTitleIsNamedAlone() {
        let named = SuggestionWhyLine.named(["Blood Song"])
        #expect(named.titles == ["Blood Song"])
        #expect(named.others == 0)
    }
}
