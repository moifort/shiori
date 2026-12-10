package com.polyforms.shiori.features.scan

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.book.BookCorrection
import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.book.BookVocabulary
import com.polyforms.shiori.features.book.Change
import com.polyforms.shiori.features.book.SeriesPlacement
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.shared.AnalyticsEvent
import com.polyforms.shiori.shared.ApiError
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.BookOrigin
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.listsLackingVolume
import com.polyforms.shiori.features.series.SeriesProposal
import com.polyforms.shiori.shared.reportError
import com.polyforms.shiori.shared.isCancellation
import kotlinx.coroutines.async
import com.polyforms.shiori.shared.track

/** A scan: the photo or text, the AI's reading, the review, the book added. */
class ScanViewModel(
    private val client: ScanClient,
    /** How a book saved here reached the library: a scan, a typed title, a share. */
    private val origin: BookOrigin.Kind = BookOrigin.Kind.SCAN,
) {
    enum class Step { CAMERA, ANALYZING, REVIEW, NO_RESULT, FAILED }

    var step by mutableStateOf(Step.CAMERA)
        private set
    var capturedCover by mutableStateOf<ByteArray?>(null)
        private set
    var draft by mutableStateOf<BookDraft?>(null)
        private set
    var ownedCopy by mutableStateOf<Book?>(null)
        private set
    var failure by mutableStateOf<String?>(null)
        private set
    var error by mutableStateOf<String?>(null)
    var paywallShown by mutableStateOf(false)
    var isSaving by mutableStateOf(false)
        private set
    var awaitable by mutableStateOf<List<ReleaseFormat>>(emptyList())
        private set

    /** The formats the book under review may be wished for in, and so taken in from its "+": the book, and its recording once the server found it. */
    var wishable by mutableStateOf<List<ReleaseFormat>>(emptyList())
        private set
    /** The scanned book's saga, every volume of it, as its page will list them. */
    var sagaVolumes by mutableStateOf<List<SeriesStripItem>>(emptyList())
        private set
    /** Whether the saga's catalogue is being built, the first time anyone opens it: "Ajouter la série" waits on it, a few seconds. */
    var isCataloguingSaga by mutableStateOf(false)
        private set
    private var typedTitle: String? = null
    private var sharedLink: String? = null

    private suspend fun read(source: suspend () -> ScannedBook) {
        step = Step.ANALYZING
        track(AnalyticsEvent.ScanStarted)
        try {
            val scanned = source()
            if (!scanned.recognized || scanned.title.isNullOrEmpty()) {
                track(AnalyticsEvent.ScanNoResult)
                step = Step.NO_RESULT
                return
            }
            track(AnalyticsEvent.ScanSucceeded)
            draft = scanned.asDraft
            ownedCopy = scanned.ownedCopy
            step = Step.REVIEW
        } catch (failed: ApiError) {
            if (failed.opensSubscription) {
                track(AnalyticsEvent.ScanBlockedByQuota)
                step = Step.CAMERA
                paywallShown = true
            } else {
                fail(failed)
            }
        } catch (failed: Exception) {
            fail(failed)
        }
    }

    private fun fail(failed: Exception) {
        track(AnalyticsEvent.ScanFailed)
        failure = reportError(failed)
        step = Step.FAILED
    }

    suspend fun capture(jpeg: ByteArray) {
        capturedCover = jpeg
        read { client.scan(jpeg) }
    }

    suspend fun lookUp(link: String) {
        capturedCover = null
        typedTitle = null
        sharedLink = link
        read { client.lookUpLink(link) }
    }

    suspend fun lookUpTitle(title: String) {
        capturedCover = null
        typedTitle = title
        read { client.lookUpTitle(title) }
    }

    suspend fun retry() {
        failure = null
        val jpeg = capturedCover
        val title = typedTitle
        val link = sharedLink
        when {
            jpeg != null -> capture(jpeg)
            title != null -> lookUpTitle(title)
            link != null -> lookUp(link)
            else -> step = Step.CAMERA
        }
    }

    suspend fun save(draft: BookDraft, placement: SeriesPlacement?): Book? {
        isSaving = true
        try {
            val added = draft.copy(origin = BookOrigin(origin))
            var book = client.add(if (placement != null) added.copy(series = null) else added)
            track(AnalyticsEvent.BookAdded(AnalyticsEvent.BookSource.SCAN))
            if (placement != null) {
                try {
                    book = client.update(book.id, BookCorrection(series = Change.Set(placement)))
                } catch (failed: Exception) {
                    reportError(failed)
                }
            }
            if (draft.rating > 0 || draft.favorite) {
                try {
                    if (draft.rating > 0) book = client.rate(book.id, draft.rating)
                    if (draft.favorite) book = client.setFavorite(book.id, true)
                } catch (failed: Exception) {
                    reportError(failed)
                }
            }
            return book
        } catch (failed: Exception) {
            error = reportError(failed)
            return null
        } finally {
            isSaving = false
        }
    }

    /** What "Ajouter la série" leaves to open: the saga's page, or the book alone when the saga has no id to open it by. */
    sealed interface SeriesSaved {
        data class Series(val seriesId: String) : SeriesSaved
        data class Alone(val book: Book) : SeriesSaved
    }

    /**
     * Adds the saga in the edition picked. The one scanned: the scanned volume, then every volume of
     * the saga out already that the reader lacks, on the pile beside it — the catalogue's title and
     * cover, filed at their numbers, nothing looked up. Another edition — the app's language, the
     * recording —: every volume out in it, the scanned one included, read from that edition's
     * catalogue, built first when nobody had (one grounded call, paid once for every reader). A
     * volume that fails is said and the others go on: the saga's page adds it later.
     */
    suspend fun saveSeries(draft: BookDraft, edition: SeriesEdition? = null): SeriesSaved? {
        val scanned = SeriesEdition(draft.language, draft.format)
        if (edition == null || edition == scanned) return saveScannedSeries(draft)
        val series = draft.series?.takeIf { it.id.isNotEmpty() } ?: return null
        isSaving = true
        try {
            val base = draft.inEdition(edition).copy(origin = BookOrigin(origin))
            val seriesId = base.series?.id ?: return null
            var row = client.sagaVolumes(seriesId, edition.language)
            if (!row.listsLackingVolume) {
                val proposal = draft.authors.firstOrNull()?.let { SeriesProposal(series.name, it) }
                row = client.cataloguedSagaVolumes(seriesId, edition.language, proposal)
            }
            val volumes = row.volumesToComplete(null)
            if (volumes.isEmpty()) {
                error = if (row.any { it is SeriesStripItem.Owned }) {
                    L("Cette série est déjà chez vous dans cette édition.")
                } else {
                    L("Aucun tome n'est encore paru dans cette édition.")
                }
                return null
            }
            var added = 0
            for (volume in volumes) {
                val sibling = base.sibling(volume) ?: break
                try {
                    client.add(sibling)
                    added += 1
                    track(AnalyticsEvent.BookAdded(AnalyticsEvent.BookSource.SCAN))
                } catch (failed: Exception) {
                    if (failed is kotlinx.coroutines.CancellationException) throw failed
                    error = reportError(failed)
                }
            }
            return if (added > 0) SeriesSaved.Series(seriesId) else null
        } catch (failed: Exception) {
            if (failed is kotlinx.coroutines.CancellationException) throw failed
            error = reportError(failed)
            return null
        } finally {
            isSaving = false
        }
    }

    private suspend fun saveScannedSeries(draft: BookDraft): SeriesSaved? {
        val volumes = sagaVolumes.volumesToComplete(draft.series?.volume)
        val book = save(draft, null) ?: return null
        isSaving = true
        try {
            val added = draft.copy(origin = BookOrigin(origin))
            for (volume in volumes) {
                val sibling = added.sibling(volume) ?: break
                try {
                    client.add(sibling)
                    track(AnalyticsEvent.BookAdded(AnalyticsEvent.BookSource.SCAN))
                } catch (failed: Exception) {
                    if (failed is kotlinx.coroutines.CancellationException) throw failed
                    error = reportError(failed)
                }
            }
        } finally {
            isSaving = false
        }
        val seriesId = (book.series?.id ?: draft.series?.id)?.takeIf { it.isNotEmpty() }
        return if (seriesId != null) SeriesSaved.Series(seriesId) else SeriesSaved.Alone(book)
    }

    suspend fun wish(draft: BookDraft): Boolean {
        isSaving = true
        return try {
            client.wish(draft)
            true
        } catch (failed: Exception) {
            error = reportError(failed)
            false
        } finally {
            isSaving = false
        }
    }

    suspend fun loadAwaitable(language: BookLanguage?, format: BookFormat) {
        if (language == null) {
            awaitable = emptyList()
            wishable = emptyList()
            return
        }
        kotlinx.coroutines.coroutineScope {
            val wishes = async { loadWishable(language, format) }
            try {
                awaitable = client.awaitableFormats(language, format)
            } catch (failed: Exception) {
                if (!isCancellation(failed)) reportError(failed)
            }
            wishes.await()
        }
    }

    /** Asked with the awaitable editions. A failure leaves the book alone. */
    private suspend fun loadWishable(language: BookLanguage, format: BookFormat) {
        val scanned = draft
        val author = scanned?.authors?.firstOrNull()
        if (scanned == null || scanned.title.isEmpty() || author == null) {
            wishable = emptyList()
            return
        }
        wishable = try {
            client.wishableFormats(scanned.title, author, language, format)
        } catch (failed: Exception) {
            if (!isCancellation(failed)) reportError(failed)
            emptyList()
        }
    }

    /**
     * The saga's volumes in the edition reviewed: the same row a book's page draws. The stored
     * catalogue at once; when none lists a volume the reader lacks, the catalogue built next — a saga
     * nobody opened yet has none, and its row would be the scanned book alone, with nothing for
     * "Ajouter la série" to add. One grounded call, paid once for every reader of the edition, named
     * after the saga as the cover gave it.
     */
    suspend fun loadSagaVolumes(language: BookLanguage?) {
        val series = draft?.series
        if (series == null || series.id.isEmpty()) {
            sagaVolumes = emptyList()
            return
        }
        try {
            val stored = client.sagaVolumes(series.id, language)
            sagaVolumes = stored
            if (stored.listsLackingVolume) return
            val proposal = draft?.authors?.firstOrNull()?.let { SeriesProposal(series.name, it) }
            isCataloguingSaga = true
            val built = try {
                client.cataloguedSagaVolumes(series.id, language, proposal)
            } finally {
                isCataloguingSaga = false
            }
            // The reader may have renamed the saga or retaken the photo since.
            if (built.listsLackingVolume && draft?.series?.id == series.id) sagaVolumes = built
        } catch (failed: Exception) {
            if (failed is kotlinx.coroutines.CancellationException) throw failed
            reportError(failed)
        }
    }

    suspend fun vocabulary(): BookVocabulary? = runCatching { client.vocabulary() }.getOrNull()

    suspend fun subgenres(): List<String> = runCatching { client.subgenres() }.getOrDefault(emptyList())

    /** Reviews a volume of the saga opened from the row: no scan, the draft and the row given. */
    fun review(draft: BookDraft, sagaVolumes: List<SeriesStripItem>) {
        this.draft = draft
        this.sagaVolumes = sagaVolumes
        step = Step.REVIEW
    }

    fun retake() {
        capturedCover = null
        typedTitle = null
        sharedLink = null
        failure = null
        draft = null
        ownedCopy = null
        sagaVolumes = emptyList()
        step = Step.CAMERA
    }
}
