import { heartsAreFiveStars } from '~/system/migration/migrations/004-hearts-are-five-stars'
import { booksCarryTheirShelfDate } from '~/system/migration/migrations/005-books-carry-their-shelf-date'
import { discoverIsTranslations } from '~/system/migration/migrations/006-discover-is-translations'
import { discoverIsReleases } from '~/system/migration/migrations/007-discover-is-releases'
import { audiobooksJoinTheSagaHeard } from '~/system/migration/migrations/008-audiobooks-join-the-saga-heard'
import { discoveryReplacesDiscover } from '~/system/migration/migrations/009-discovery-replaces-discover'
import { booksCarryTheirSagaName } from '~/system/migration/migrations/010-books-carry-their-saga-name'
import { watchesOlderThanTheirCatalogue } from '~/system/migration/migrations/011-watches-older-than-their-catalogue'
import { digestAlertStartsOn } from '~/system/migration/migrations/012-digest-alert-starts-on'
import { cataloguesPerEdition } from '~/system/migration/migrations/013-catalogues-per-edition'
import { paperAndScreenAreOneBook } from '~/system/migration/migrations/014-paper-and-screen-are-one-book'
import { booksWithoutALanguageAreFrench } from '~/system/migration/migrations/015-books-without-a-language-are-french'
import { cataloguesWithoutALanguageAreFrench } from '~/system/migration/migrations/016-catalogues-without-a-language-are-french'
import { cataloguesRenumberedByTheWatch } from '~/system/migration/migrations/017-catalogues-renumbered-by-the-watch'
import { titlesWithoutTheirSaga } from '~/system/migration/migrations/018-titles-without-their-saga'
import { alertsNoDeviceHeard } from '~/system/migration/migrations/019-alerts-no-device-heard'
import { volumesNumberedThroughTheirSaga } from '~/system/migration/migrations/020-volumes-numbered-through-their-saga'
import { cataloguesUnderTheAuthorReversed } from '~/system/migration/migrations/021-catalogues-under-the-author-reversed'
import { awardInterestsDropped } from '~/system/migration/migrations/022-award-interests-dropped'
import { discoveriesAlertStartsOn } from '~/system/migration/migrations/023-discoveries-alert-starts-on'
import { octoberGroundingCounted } from '~/system/migration/migrations/024-october-grounding-counted'
import { titlesWithoutTheirAuthor } from '~/system/migration/migrations/025-titles-without-their-author'
import { titlesSingleSpaced } from '~/system/migration/migrations/026-titles-single-spaced'
import { booksNameTheirEdition } from '~/system/migration/migrations/027-books-name-their-edition'
import { formatsNamedBySubgenres } from '~/system/migration/migrations/028-formats-named-by-subgenres'
import { englishSagasListedAgain } from '~/system/migration/migrations/029-english-sagas-listed-again'
import { formatsNamedByTaggedSubgenres } from '~/system/migration/migrations/030-formats-named-by-tagged-subgenres'
import { facelessAuthorsSoughtAgain } from '~/system/migration/migrations/031-faceless-authors-sought-again'
import { facelessAuthorsSoughtSlowly } from '~/system/migration/migrations/032-faceless-authors-sought-slowly'
import { avatarsDrawnAtRandom } from '~/system/migration/migrations/033-avatars-drawn-at-random'
import { volumesListedOnce } from '~/system/migration/migrations/034-volumes-listed-once'
import { initialsDrawnAtRandom } from '~/system/migration/migrations/035-initials-drawn-at-random'
import { releasesHoldTheirDescriptions } from '~/system/migration/migrations/036-releases-hold-their-descriptions'
import { idsTakeOneSeparator } from '~/system/migration/migrations/037-ids-take-one-separator'
import { heldWishesForgotten } from '~/system/migration/migrations/038-held-wishes-forgotten'
import { unnumberedVolumesFiled } from '~/system/migration/migrations/039-unnumbered-volumes-filed'
import { recommendationAlertStartsOn } from '~/system/migration/migrations/040-recommendation-alert-starts-on'
import { coverlessBooksSoughtByTitle } from '~/system/migration/migrations/041-coverless-books-sought-by-title'
import { kindleManualsRemoved } from '~/system/migration/migrations/042-kindle-manuals-removed'
import { bareBooksCompletedByCatalogues } from '~/system/migration/migrations/043-bare-books-completed-by-catalogues'
import { kindleBooksAwaitCatalogue } from '~/system/migration/migrations/044-kindle-books-await-catalogue'
import { guessedEditionsCorrected } from '~/system/migration/migrations/045-guessed-editions-corrected'
import { awaitedSourcesTakeGenre } from '~/system/migration/migrations/046-awaited-sources-take-genre'
import { awaitedSourcesTakeCatalogueCover } from '~/system/migration/migrations/047-awaited-sources-take-catalogue-cover'
import { awaitedDiscoveriesTakeTheirOrigin } from '~/system/migration/migrations/048-awaited-discoveries-take-their-origin'
import { accountsTakeTheirLanguage } from '~/system/migration/migrations/049-accounts-take-their-language'
import { releasesTakeTheirTranslation } from '~/system/migration/migrations/050-releases-take-their-translation'
import { awaitedScansTakeTheirCoverLanguage } from '~/system/migration/migrations/051-awaited-scans-take-their-cover-language'
import { awaitedDatesRestored } from '~/system/migration/migrations/052-awaited-dates-restored'
import { sagaVolumesTakeTheirOwnIsbn } from '~/system/migration/migrations/053-saga-volumes-take-their-own-isbn'
import { incompleteBooksAwaitCatalogue } from '~/system/migration/migrations/054-incomplete-books-await-catalogue'
import { goodreadsCoverChainsStarted } from '~/system/migration/migrations/055-goodreads-cover-chains-started'
import { incompleteBooksCompleted } from '~/system/migration/migrations/056-incomplete-books-completed'
import { olderBooksCaughtUp } from '~/system/migration/migrations/057-older-books-caught-up'
import { moreBooksCaughtUp } from '~/system/migration/migrations/058-more-books-caught-up'
import { foreignEditionsRetagged } from '~/system/migration/migrations/059-foreign-editions-retagged'
import { watchedReleasesWrittenIn } from '~/system/migration/migrations/060-watched-releases-written-in'
import { serbianEditionsFromLaguna } from '~/system/migration/migrations/061-serbian-editions-from-laguna'
import { coversFoundOnAmazon } from '~/system/migration/migrations/062-covers-found-on-amazon'
import { serbianShelfCaughtUp } from '~/system/migration/migrations/063-serbian-shelf-caught-up'
import type { Migration } from '~/system/migration/types'

// Forward-only, sequential, no rollback. Adding a new optional field or a new
// collection needs no migration — only renaming, restructuring, or removing
// stale data does.
//
// Numbering resumed at 4 after the database was reset: `migration-meta` in
// production records version 2, or 3, left by the migrations this list held
// before, and the runner skips any version at or below the one recorded.
export const migrations: Migration[] = [
  heartsAreFiveStars,
  booksCarryTheirShelfDate,
  discoverIsTranslations,
  discoverIsReleases,
  audiobooksJoinTheSagaHeard,
  discoveryReplacesDiscover,
  booksCarryTheirSagaName,
  watchesOlderThanTheirCatalogue,
  digestAlertStartsOn,
  cataloguesPerEdition,
  paperAndScreenAreOneBook,
  booksWithoutALanguageAreFrench,
  cataloguesWithoutALanguageAreFrench,
  cataloguesRenumberedByTheWatch,
  titlesWithoutTheirSaga,
  alertsNoDeviceHeard,
  volumesNumberedThroughTheirSaga,
  cataloguesUnderTheAuthorReversed,
  awardInterestsDropped,
  discoveriesAlertStartsOn,
  octoberGroundingCounted,
  titlesWithoutTheirAuthor,
  titlesSingleSpaced,
  booksNameTheirEdition,
  formatsNamedBySubgenres,
  englishSagasListedAgain,
  formatsNamedByTaggedSubgenres,
  facelessAuthorsSoughtAgain,
  facelessAuthorsSoughtSlowly,
  avatarsDrawnAtRandom,
  volumesListedOnce,
  initialsDrawnAtRandom,
  releasesHoldTheirDescriptions,
  idsTakeOneSeparator,
  heldWishesForgotten,
  unnumberedVolumesFiled,
  recommendationAlertStartsOn,
  coverlessBooksSoughtByTitle,
  kindleManualsRemoved,
  bareBooksCompletedByCatalogues,
  kindleBooksAwaitCatalogue,
  guessedEditionsCorrected,
  awaitedSourcesTakeGenre,
  awaitedSourcesTakeCatalogueCover,
  awaitedDiscoveriesTakeTheirOrigin,
  accountsTakeTheirLanguage,
  releasesTakeTheirTranslation,
  awaitedScansTakeTheirCoverLanguage,
  awaitedDatesRestored,
  sagaVolumesTakeTheirOwnIsbn,
  incompleteBooksAwaitCatalogue,
  goodreadsCoverChainsStarted,
  incompleteBooksCompleted,
  olderBooksCaughtUp,
  moreBooksCaughtUp,
  foreignEditionsRetagged,
  watchedReleasesWrittenIn,
  serbianEditionsFromLaguna,
  coversFoundOnAmazon,
  serbianShelfCaughtUp,
]
