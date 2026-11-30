import Foundation
import Testing
@testable import Shiori

struct InvitationLinkTests {
    private let link = "https://shiori-server-hvrhl6ox5q-ey.a.run.app/invite/bj2d9ta3"

    @Test func aPastedLinkAloneGivesItsCode() {
        #expect(InvitationLink.code(fromPasted: "  \(link)\n") == "BJ2D9TA3")
    }

    @Test func theWholeSharedMessageGivesItsCode() {
        #expect(InvitationLink.code(fromPasted: "Je t'ouvre ma bibliothèque sur Shiori\n\(link)") == "BJ2D9TA3")
        #expect(InvitationLink.code(fromPasted: "regarde : shiori://invite/BJ2D9TA3 !") == "BJ2D9TA3")
    }

    @Test func aTextWithoutAnInvitationGivesNone() {
        #expect(InvitationLink.code(fromPasted: "Je t'ouvre ma bibliothèque sur Shiori") == nil)
        #expect(InvitationLink.code(fromPasted: "https://example.com/invite/BJ2D9TA3") == nil)
    }
}
