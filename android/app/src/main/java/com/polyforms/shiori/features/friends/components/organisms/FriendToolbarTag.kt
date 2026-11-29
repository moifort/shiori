package com.polyforms.shiori.features.friends.components.organisms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarHero
import com.polyforms.shiori.shared.components.atoms.AccountAvatarView
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.glass

/**
 * Whose book it is, in a friend's book page's bar: their avatar and first name on the bar's own
 * glass, as tall as its round buttons. A long first name stops at 140 dp with an ellipsis rather
 * than crowd the bar.
 */
@Composable
fun FriendToolbarTag(name: String, avatar: AccountAvatar, modifier: Modifier = Modifier) {
    Row(
        // The avatar keeps 4 dp of glass around it.
        modifier.height(44.dp).glass(CircleShape).padding(start = 4.dp, end = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AccountAvatarView(avatar, name, 36.dp)
        Text(
            name,
            Modifier.widthIn(max = 140.dp),
            style = Shiori.type.headline,
            color = Shiori.colors.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun FriendToolbarTagPreview() = PreviewSurface {
    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(Modifier.padding(4.dp)) { FriendToolbarTag("Camille", AccountAvatar.Hero(AvatarHero.ALICE)) }
        FriendToolbarTag("Marie-Charlotte-Alexandrine", AccountAvatar.Initials)
    }
}
