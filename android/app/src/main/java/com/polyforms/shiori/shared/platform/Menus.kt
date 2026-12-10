package com.polyforms.shiori.shared.platform

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import com.polyforms.shiori.shared.components.atoms.ShelfFilterLabel
import com.polyforms.shiori.shared.components.styles.glass
import com.polyforms.shiori.shared.components.styles.plainClickable
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.shared.components.atoms.ToolbarIconButton
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol

/** One entry of a menu, as SwiftUI's `Button(title, systemImage:)` inside a `Menu`. */
sealed interface MenuEntry {
    data class Item(
        val title: String,
        val symbol: String? = null,
        val destructive: Boolean = false,
        val checked: Boolean? = null,
        /** A second, quieter line under the title, as a SwiftUI menu row draws its subtitle. */
        val subtitle: String? = null,
        /** Drawn but idle: a choice already made, as a SwiftUI button `.disabled`. */
        val enabled: Boolean = true,
        val action: () -> Unit,
    ) : MenuEntry

    data object Divider : MenuEntry

    /** A section's title over its entries, as a SwiftUI `Section("Livre")` inside a `Menu`. */
    data class Header(val title: String) : MenuEntry
}

/**
 * The entries of a menu, drawn in a dropdown. As iOS's menus, the checkmark column exists only
 * while some entry is checked, and then for every entry: the titles always share one left edge,
 * whether the menu is a picker or a list of actions holding one unchecked toggle.
 */
@Composable
fun MenuEntries(entries: List<MenuEntry>, expanded: Boolean, onDismiss: () -> Unit) {
    val checkColumn = entries.any { it is MenuEntry.Item && it.checked == true }
    DropdownMenu(expanded, onDismiss, containerColor = Shiori.colors.secondaryGroupedBackground) {
        entries.forEach { entry ->
            when (entry) {
                MenuEntry.Divider -> HorizontalDivider(color = Shiori.colors.separator)
                is MenuEntry.Header -> Text(
                    entry.title,
                    style = Shiori.type.footnote,
                    color = Shiori.colors.secondaryLabel,
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 4.dp),
                )
                is MenuEntry.Item -> DropdownMenuItem(
                    text = {
                        Column {
                            Text(entry.title, color = if (entry.destructive) Shiori.colors.red else Shiori.colors.label)
                            entry.subtitle?.let { Text(it, style = Shiori.type.footnote, color = Shiori.colors.secondaryLabel) }
                        }
                    },
                    leadingIcon = if (checkColumn) {
                        { Icon(Symbol("checkmark"), null, Modifier.size(18.dp), tint = if (entry.checked == true) Shiori.colors.label else androidx.compose.ui.graphics.Color.Transparent) }
                    } else {
                        null
                    },
                    trailingIcon = entry.symbol?.let { symbol ->
                        { Icon(Symbol(symbol), null, Modifier.size(20.dp), tint = if (entry.destructive) Shiori.colors.red else Shiori.colors.label) }
                    },
                    enabled = entry.enabled,
                    onClick = {
                        onDismiss()
                        entry.action()
                    },
                )
            }
        }
    }
}

/** A round glass toolbar button that opens a menu: the `…` of a page. */
@Composable
fun ToolbarMenuButton(title: String, symbol: String, entries: List<MenuEntry>, modifier: Modifier = Modifier) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier) {
        ToolbarIconButton(title, symbol) { expanded = true }
        MenuEntries(entries, expanded) { expanded = false }
    }
}


/** A glass capsule naming the filter in force, opening a menu of the others. */
@Composable
fun ToolbarFilterMenu(symbol: String, title: String, entries: List<MenuEntry>, modifier: Modifier = Modifier) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier) {
        Box(
            Modifier.height(44.dp).clip(CircleShape).glass(CircleShape).plainClickable { expanded = true }.padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            CompositionLocalProvider(LocalContentColor provides Shiori.colors.label) { ShelfFilterLabel(symbol, title) }
        }
        MenuEntries(entries, expanded) { expanded = false }
    }
}
