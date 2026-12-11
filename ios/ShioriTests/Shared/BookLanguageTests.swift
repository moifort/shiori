import Testing
@testable import Shiori

/// The edition a scan's review proposes: the cover's language, checked against
/// the ISBN's registration group, the app's only when the cover said nothing.
struct BookLanguageTests {
    @Test func anEnglishCoverStaysEnglishInAFrenchApp() {
        // 2026-12-06: Backyard Starship, scanned in English with no ISBN, went
        // to the wishlist as a French book.
        #expect(BookLanguage.presumed(scanned: .en, app: .fr) == .en)
        #expect(BookLanguage.presumed(scanned: .en, isbn13: "9781035057795", app: .fr) == .en)
    }

    @Test func aFrenchIsbnOverridesAnEnglishTitle() {
        // « Blood of Hercules » keeps its English title on its 978-2 edition.
        #expect(BookLanguage.presumed(scanned: .en, isbn13: "9782386432255", app: .fr) == .fr)
        #expect(BookLanguage.presumed(scanned: .en, isbn13: "979-10-1234-567-8", app: .fr) == .fr)
    }

    @Test func aCoverThatSaidNothingIsInTheAppsLanguage() {
        #expect(BookLanguage.presumed(scanned: nil, isbn13: "9780553380958", app: .fr) == .fr)
    }

    @Test func aLanguageTheReviewDoesNotOfferIsKept() {
        #expect(BookLanguage.presumed(scanned: .ja, isbn13: "9782505000000", app: .fr) == .ja)
    }

    @Test func anIsbnOutsideTheFrenchAndEnglishGroupsSaysNothing() {
        #expect(BookLanguage.registered(isbn13: "9783596000000") == nil)
        #expect(BookLanguage.registered(isbn13: nil) == nil)
        #expect(BookLanguage.registered(isbn13: "97822") == nil)
    }

    // 2026-12-11: a Serbian shelf came back Spanish and French, the list
    // carrying no Serbian. Every ISO 639-1 language now has its case.
    @Test func everySchemaLanguageHasItsDomainTwin() {
        for language in ShioriGraphQL.BookLanguage.allCases {
            #expect(language.asDomain.rawValue.uppercased() == language.rawValue)
        }
        #expect(ShioriGraphQL.BookLanguage.allCases.count == BookLanguage.allCases.count)
        for language in BookLanguage.allCases {
            #expect(LibraryAPI.graphQLLanguage(language) == .case(ShioriGraphQL.BookLanguage(rawValue: language.rawValue.uppercased())!))
        }
    }

    @Test func aLanguageIsNamedByTheSystemAndTaggedByItsCode() {
        #expect(BookLanguage.sr.code == "SR")
        #expect(!BookLanguage.sr.label.isEmpty)
        #expect(BookLanguage.sr.label != "SR")
        #expect(BookLanguage.hr.label.first?.isUppercase == true)
    }
}
