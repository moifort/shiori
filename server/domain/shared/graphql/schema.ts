import { builder } from '~/domain/shared/graphql/builder'
import { markBootStep } from '~/system/boot-marks'

// Custom scalars must be registered before any type that references them.
import '~/domain/shared/graphql/scalars'

// Domain GraphQL layers, imported as they come online. Each domain owns its
// enums.ts, types.ts, inputs.ts, queries.ts and mutations.ts under
// infrastructure/graphql/.

// Series domain (the shared saga catalogue). Its enums are registered before the
// book types, which reference VolumeKind on a book series membership.
import '~/domain/series/infrastructure/graphql/enums'
import '~/domain/series/infrastructure/graphql/types'

// Book domain (the reader own library)
import '~/domain/book/infrastructure/graphql/enums'
import '~/domain/book/infrastructure/graphql/types'
import '~/domain/book/infrastructure/graphql/inputs'
import '~/domain/book/infrastructure/graphql/queries'
import '~/domain/book/infrastructure/graphql/mutations'

// Series queries come last among the core domains: mySeries reads the library,
// so it depends on the book domain being registered.
import '~/domain/series/infrastructure/graphql/queries'
import '~/domain/series/infrastructure/graphql/mutations'

// What a reader makes of a saga, kept out of the catalogue on purpose: `series`
// is a fact about the world with no reader in it. After series, whose SagaKey
// scalar it borrows.
import '~/domain/series-opinion/infrastructure/graphql/types'
import '~/domain/series-opinion/infrastructure/graphql/queries'
import '~/domain/series-opinion/infrastructure/graphql/mutations'

// Authors (the Library tab's third shelf, derived from the books). After series
// and series-opinion: an author row shows a saga as the Series tab draws it.
import '~/domain/author/infrastructure/graphql/queries'
import '~/domain/author/infrastructure/graphql/mutations'
// A narrator's page draws sagas as the Series tab does, as an author's does.
import '~/domain/narrator/infrastructure/graphql/queries'
import '~/domain/narrator/infrastructure/graphql/mutations'

// The Library tab's entry screen: its rails of books, series and authors. After
// the three domains it draws.
import '~/domain/library/infrastructure/graphql/queries'

// Analytics (the home dashboard, read from a view the book writes keep fresh).
// After book and series: it borrows their scalars and the Genre enum.
import '~/domain/analytics/infrastructure/graphql/types'
import '~/domain/analytics/infrastructure/graphql/queries'

// User domain (profile and onboarding state)
import '~/domain/user/infrastructure/graphql/types'
import '~/domain/user/infrastructure/graphql/inputs'
import '~/domain/user/infrastructure/graphql/queries'
import '~/domain/user/infrastructure/graphql/mutations'

// Entitlement domain (what the App Store sold, and the plan it grants)
import '~/domain/entitlement/infrastructure/graphql/enums'
import '~/domain/entitlement/infrastructure/graphql/types'
import '~/domain/entitlement/infrastructure/graphql/queries'
import '~/domain/entitlement/infrastructure/graphql/mutations'

// Quota domain (the monthly scan allowance, read against the plan)
import '~/domain/quota/infrastructure/graphql/types'
import '~/domain/quota/infrastructure/graphql/queries'

// Scan (cover reading via Gemini). After book and series: its result type
// borrows their scalars and the VolumeKind enum.
import '~/domain/scan/infrastructure/graphql/types'
import '~/domain/scan/infrastructure/graphql/mutations'

// Audible (importing the reader's audiobook library). After book and series:
// its importable book borrows their scalars and the ReadingStatus enum.
import '~/domain/audible/infrastructure/graphql/enums'
import '~/domain/audible/infrastructure/graphql/types'
import '~/domain/audible/infrastructure/graphql/queries'
import '~/domain/audible/infrastructure/graphql/mutations'

// Kindle (cataloguing a library from the Amazon data export). After book: its
// importable book borrows the book scalars.
import '~/domain/kindle/infrastructure/graphql/enums'
import '~/domain/kindle/infrastructure/graphql/types'
import '~/domain/kindle/infrastructure/graphql/queries'
import '~/domain/kindle/infrastructure/graphql/mutations'
import '~/domain/goodreads/infrastructure/graphql/types'
import '~/domain/goodreads/infrastructure/graphql/queries'
import '~/domain/goodreads/infrastructure/graphql/mutations'

// Friendship (sharing a library with somebody). After book and series: a
// friend's shelf borrows their scalars and enums.
import '~/domain/friendship/infrastructure/graphql/types'
import '~/domain/friendship/infrastructure/graphql/queries'
import '~/domain/friendship/infrastructure/graphql/mutations'

// News (the Actualités feed and the release calendar). After friendship and discovery:
// it reads their shelves and their watches.
import '~/domain/news/infrastructure/graphql/types'
import '~/domain/news/infrastructure/graphql/queries'

// Notification (push alerts about books coming out)
import '~/domain/notification/infrastructure/graphql/enums'
import '~/domain/notification/infrastructure/graphql/types'
import '~/domain/notification/infrastructure/graphql/queries'
import '~/domain/notification/infrastructure/graphql/mutations'

// Discovery (the Découvrir tab, and what a saga screen says of its releases).
// After series: a row is a saga as the Series tab draws it.
import '~/domain/discovery/infrastructure/graphql/types'
import '~/domain/discovery/infrastructure/graphql/queries'
import '~/domain/discovery/infrastructure/graphql/mutations'

// Awaited editions (a book awaited in the app's language, in print or recorded).
// After discovery, whose ReleaseFormat enum it borrows, and before friendship's
// fields that await a friend's book — registered above, but only resolved once
// the schema is built.
import '~/domain/awaited-edition/infrastructure/graphql/types'
import '~/domain/awaited-edition/infrastructure/graphql/queries'
import '~/domain/awaited-edition/infrastructure/graphql/mutations'
// The wishlist: after awaited editions, whose type it lists beside the wishes.
import '~/domain/wish/infrastructure/graphql/types'
import '~/domain/wish/infrastructure/graphql/queries'
import '~/domain/wish/infrastructure/graphql/mutations'
// Books friends recommend to the reader: after the wishlist, beside it.
import '~/domain/recommendation/infrastructure/graphql/types'
import '~/domain/recommendation/infrastructure/graphql/queries'
import '~/domain/recommendation/infrastructure/graphql/mutations'

// Award winners (the novels the awards of the reader's genre crowned). After
// awaited editions, whose state enum it borrows.
import '~/domain/award/infrastructure/graphql/types'
import '~/domain/award/infrastructure/graphql/queries'
import '~/domain/award/infrastructure/graphql/mutations'
import '~/domain/suggestion/infrastructure/graphql/types'
import '~/domain/suggestion/infrastructure/graphql/queries'
import '~/domain/suggestion/infrastructure/graphql/mutations'

// Releases (what every list and its page draw of a book the reader does not
// hold). After the four kinds of item that show one, whose types it describes.
import '~/domain/release/infrastructure/graphql/queries'
import '~/domain/release/infrastructure/graphql/mutations'

// Changelog (application release notes)
import '~/domain/changelog/infrastructure/graphql/types'
import '~/domain/changelog/infrastructure/graphql/queries'

// Admin (the app's own economics, for the in-app admin screen). Last: it reads
// the user domain to gate itself on the admin flag.
import '~/domain/admin/infrastructure/graphql/types'
import '~/domain/admin/infrastructure/graphql/queries'

markBootStep('domainsMs')
export const schema = builder.toSchema()
markBootStep('schemaMs')
