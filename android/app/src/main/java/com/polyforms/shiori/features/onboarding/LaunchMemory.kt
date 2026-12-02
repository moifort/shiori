package com.polyforms.shiori.features.onboarding

import com.polyforms.shiori.shared.SnapshotCache
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.account.AvatarHero
import kotlinx.serialization.Serializable

/**
 * The last launch the server answered, kept so the next one can open without it: offline, the
 * gate routes from here and every page opens on its own snapshot, instead of the whole app
 * standing behind a « Connexion impossible ».
 *
 * It belongs to one account: it names the Firebase uid it was read for and is never handed to
 * another, and it lives with the screens' snapshots, which the sign-out deletes.
 */
@Serializable
data class LaunchMemory(
    val uid: String,
    val firstName: String?,
    val avatarHero: AvatarHero? = null,
    val avatarColor: AvatarColor? = null,
    val avatarURL: String? = null,
    val onboardingCompleted: Boolean,
    val isAdmin: Boolean,
    /** The plan as the server last said it. Offline it only routes: every paid call is still the server's to refuse. */
    val isPremium: Boolean?,
) {
    val avatar: AccountAvatar
        get() = avatarHero?.let { AccountAvatar.Hero(it) }
            ?: avatarColor?.let { AccountAvatar.Tinted(it) }
            ?: avatarURL?.let { AccountAvatar.Photo(it) }
            ?: AccountAvatar.Initials

    companion object {
        fun of(uid: String, firstName: String?, avatar: AccountAvatar, onboardingCompleted: Boolean, isAdmin: Boolean, isPremium: Boolean?) =
            LaunchMemory(
                uid = uid,
                firstName = firstName,
                avatarHero = (avatar as? AccountAvatar.Hero)?.hero,
                avatarColor = (avatar as? AccountAvatar.Tinted)?.color,
                // A photo not sent yet is the server's to keep, not this file's.
                avatarURL = (avatar as? AccountAvatar.Photo)?.url,
                onboardingCompleted = onboardingCompleted,
                isAdmin = isAdmin,
                isPremium = isPremium,
            )
    }
}

/** Where the gate reads and writes its memory: the snapshot cache in the app, a map in the tests. */
interface LaunchMemoryStore {
    fun read(): LaunchMemory?
    fun write(memory: LaunchMemory)
    fun forget()
}

class SnapshotLaunchMemoryStore : LaunchMemoryStore {
    private val cache = SnapshotCache("launch", 1, LaunchMemory.serializer())

    override fun read(): LaunchMemory? = cache.read()
    override fun write(memory: LaunchMemory) = cache.write(memory)
    override fun forget() = cache.forget()
}
