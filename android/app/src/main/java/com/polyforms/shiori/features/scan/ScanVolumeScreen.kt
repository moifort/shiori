package com.polyforms.shiori.features.scan

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import kotlinx.coroutines.delay
import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.DiscoverClient
import com.polyforms.shiori.features.discover.DiscoveryVolume
import com.polyforms.shiori.features.discover.Release
import com.polyforms.shiori.features.discover.ReleaseDescriber
import com.polyforms.shiori.features.discover.ReleaseItem
import com.polyforms.shiori.features.discover.book
import com.polyforms.shiori.features.discover.draft
import com.polyforms.shiori.features.discover.release
import com.polyforms.shiori.features.scan.components.pages.ScanReviewAction
import com.polyforms.shiori.features.scan.components.pages.ScanReviewPage
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.VolumeKind
import com.polyforms.shiori.shared.components.molecules.Confirmation
import com.polyforms.shiori.shared.components.molecules.ConfirmationHost
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.ShioriTheme
import com.polyforms.shiori.shared.platform.ShioriAlert
import com.polyforms.shiori.shared.platform.currentNavigator

/** What a review asks, carried out by the scan on the review's own model and said over the screen it was asked from. */
typealias ScanReviewPerform = suspend (
    action: ScanReviewAction,
    on: ScanViewModel,
    said: suspend (Confirmation, () -> Unit) -> Unit,
    open: (DiscoveryVolume) -> Unit,
) -> Unit

/** The volume as the catalogue or its description says it, in the scanned book's edition and saga, at its own number. */
private fun DiscoveryVolume.reviewDraft(release: Release, scanned: BookDraft): BookDraft {
    val drawn = draft(book(release))
    return drawn.copy(
        authors = drawn.authors.ifEmpty { scanned.authors },
        format = scanned.format,
        media = scanned.media,
        language = scanned.language,
        series = scanned.series?.let { SeriesMembership(it.id, it.name, volume.number, VolumeKind.MAIN) } ?: drawn.series,
    )
}

/**
 * A volume of the scanned book's saga that the reader lacks, tapped in the review's row: the same
 * review as the scan's — "Ajouter" and "Ajouter la série", each with its menu — drawn from the
 * catalogue in the scanned edition, then from the volume's description once the server gave it. No
 * scan is spent. What it asks is carried out by the scan, as the review's.
 */
@Composable
fun ScanVolumeScreen(
    lacking: DiscoveryVolume,
    /** The book scanned: its edition is the one the volume is reviewed in. */
    scanned: BookDraft,
    client: ScanClient,
    discover: DiscoverClient = DiscoverClient.live,
    perform: ScanReviewPerform,
) {
    val navigator = currentNavigator
    val describer = remember(lacking.id) {
        ReleaseDescriber(lacking.release) { discover.describe(ReleaseItem.SagaVolume(lacking.saga.series.seriesId, lacking.volume.number)) }
    }
    val viewModel = remember(lacking.id) {
        ScanViewModel(client, com.polyforms.shiori.shared.BookOrigin.Kind.SCAN).apply { review(lacking.reviewDraft(describer.release, scanned), emptyList()) }
    }
    var confirmation by remember { mutableStateOf<Confirmation?>(null) }
    suspend fun confirm(done: Confirmation, next: () -> Unit) {
        confirmation = done
        delay(Confirmation.HOLD_MILLIS)
        next()
    }
    LaunchedEffect(lacking.id) { describer.describe() }
    ShioriTheme(dark = true) {
        Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground)) {
            // Drawn again once described: the draft is the page's own state.
            key(describer.release.described) {
                ScanReviewPage(
                    lacking.reviewDraft(describer.release, scanned),
                    ownedCopy = null,
                    isSaving = viewModel.isSaving,
                    awaitable = viewModel.awaitable,
                    loadSubgenres = viewModel::subgenres,
                    loadVocabulary = viewModel::vocabulary,
                    sagaVolumes = viewModel.sagaVolumes,
                    isCataloguingSaga = viewModel.isCataloguingSaga,
                    onBack = { navigator.pop() },
                ) { action ->
                    perform(action, viewModel, ::confirm) { next ->
                        navigator.push { ScanVolumeScreen(next, scanned, client, discover, perform) }
                    }
                }
            }
            ConfirmationHost(confirmation) { confirmation = null }
        }
        viewModel.error?.let { ShioriAlert(L("Ajout impossible"), it, onDismiss = { viewModel.error = null }) }
    }
}
