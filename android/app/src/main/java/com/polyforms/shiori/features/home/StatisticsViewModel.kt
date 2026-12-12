package com.polyforms.shiori.features.home

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import com.polyforms.shiori.features.home.components.organisms.ReadingYearsLayout
import com.polyforms.shiori.shared.AppContext
import com.polyforms.shiori.shared.CoverImages
import com.polyforms.shiori.shared.SnapshotCache
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.reportError
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer

/**
 * The statistics page's own reads — the years read and the genres read — each opened on what it
 * showed last. Made once by the home, the first time the page opens, so a second opening reads
 * nothing from disk.
 *
 * @param caching off in tests, which must neither read nor leave a snapshot on disk.
 */
class StatisticsViewModel(private val client: HomeClient, private val scope: CoroutineScope, caching: Boolean = true) {
    private val yearsCache = if (caching) SnapshotCache("statistics-years", 1, ListSerializer(ReadingYear.serializer())) else null
    private val genresCache = if (caching) SnapshotCache("genre-insights", 1, GenreInsights.serializer()) else null
    private val prefetches = caching

    /** The years read, a cover per book. Null until known: no snapshot and no answer yet. A failure over nothing leaves them empty, the page keeping its figures. */
    var years by mutableStateOf(yearsCache?.read())
        private set

    /** The genres read. Null until known. */
    var genres by mutableStateOf(genresCache?.read())
        private set

    /** Why the genres could not be read, over a page that has none to show. */
    var genresError by mutableStateOf<String?>(null)
        private set

    suspend fun loadYears() {
        try {
            val fetched = client.readingYears()
            years = fetched
            // The years the page opens on, up to « Voir plus »: the wall and the first rows. Never every cover ever read.
            val shown = fetched.take(ReadingYearsLayout.shownCount(fetched, 1))
            if (prefetches) prefetch(shown.flatMap { year -> year.books.mapNotNull { it.coverURL } })
            yearsCache?.let { cache -> scope.launch(Dispatchers.IO) { cache.write(shown) } }
        } catch (error: Exception) {
            if (isCancellation(error)) return
            // Over years on screen a failure says nothing; it is still reported.
            reportError(error)
            if (years == null) years = emptyList()
        }
    }

    suspend fun loadGenres() {
        try {
            val fetched = client.genreInsights()
            genres = fetched
            genresError = null
            genresCache?.let { cache -> scope.launch(Dispatchers.IO) { cache.write(fetched) } }
        } catch (error: Exception) {
            if (isCancellation(error)) return
            val message = reportError(error)
            if (genres == null) genresError = message
        }
    }

    /** The covers into Coil's caches ahead of the page drawing them, at the size a year's tile decodes them. */
    private fun prefetch(urls: List<String>) {
        val context = AppContext.get()
        val loader = SingletonImageLoader.get(context)
        urls.forEach { url ->
            val key = CoverImages.key(url)
            loader.enqueue(
                ImageRequest.Builder(context)
                    .data(url)
                    .memoryCacheKey("$key@120")
                    .diskCacheKey(key)
                    .size(120)
                    .build(),
            )
        }
    }
}
