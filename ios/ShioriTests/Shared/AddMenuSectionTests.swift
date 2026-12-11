import Testing
@testable import Shiori

struct AddMenuSectionTests {
    @Test func aBookWhoseRecordingExistsOffersBothSectionsWithTheirWish() {
        let sections = AddMenuSection.of(taken: [.book, .audiobook], wishable: [.book, .audiobook], awaitable: [])

        #expect(sections.map(\.format) == [.book, .audiobook])
        #expect(sections.allSatisfy { $0.wishes && !$0.awaits })
        #expect(sections.map(\.taken) == [.book, .audiobook])
    }

    @Test func aRecordingToComeIsWishedForByAwaitingIt() {
        let sections = AddMenuSection.of(taken: [.book], wishable: [.book], awaitable: [.audiobook])

        #expect(sections == [
            AddMenuSection(format: .book, taken: .book, wishes: true),
            AddMenuSection(format: .audiobook, awaits: true),
        ])
        #expect(sections.map(\.wishRow) == [.wish, .await])
    }

    @Test func whereEveryFormatMayBeTakenARecordingToComeIsTakenToo() {
        let sections = AddMenuSection.of(
            taken: [.book], wishable: [.book], awaitable: [.audiobook], takesEveryFormat: true
        )

        #expect(sections.last == AddMenuSection(format: .audiobook, taken: .audiobook, awaits: true))
    }

    @Test func anEditionOutIsWishedForRatherThanAwaited() {
        let section = AddMenuSection(format: .book, taken: .book, wishes: true, awaits: true)

        #expect(section.wishRow == .wish)
        #expect(AddMenuSection(format: .audiobook, taken: .audiobook).wishRow == nil)
    }

    @Test func aMangaIsTakenAsAMangaFromTheBookSection() {
        let sections = AddMenuSection.of(taken: [.manga, .audiobook], wishable: [.book], awaitable: [])

        #expect(sections.first?.taken == .manga)
        #expect(sections.last == AddMenuSection(format: .audiobook, taken: .audiobook))
    }

    @Test func aFormatWithNothingToOfferHasNoSection() {
        #expect(AddMenuSection.of(taken: [], wishable: [], awaitable: []).isEmpty)
    }

    @Test func awaitLabelsSayTheFormatOutsideASection() {
        #expect(ReleaseFormat.audiobook.awaitLabel == "Guetter la sortie audio")
        #expect(ReleaseFormat.audiobook.stopAwaitLabel == "Ne plus guetter la sortie audio")
    }

    @Test func aWishFromTheAudioSectionIsTheRecording() {
        var draft = BookDraft(title: "La Compagnie noire", authors: ["Glen Cook"], format: .book)
        draft.media = [.print]

        let heard = draft.wished(as: .audiobook)
        #expect(heard.format == .audiobook)
        #expect(heard.media.isEmpty)
        #expect(heard.wished(as: .book).format == .book)
    }
}
