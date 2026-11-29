package com.polyforms.shiori.features.onboarding

import android.content.Context
import com.polyforms.shiori.shared.AppContext

/**
 * The order a new reader goes through: their first name and face, then the free month, then their
 * libraries, then the app. The free month comes before the libraries because there is no free
 * plan: a reader who declines it has nothing to import into, and a reader who takes it imports with
 * the trial already running, so the paid passes serve them. Pure, so the order is tested without a
 * view.
 */
object OnboardingOrder {
    enum class Step {
        FIRST_NAME,

        /** « Votre mois offert », until the server holds a subscription for the account. */
        TRIAL,
        LIBRARIES,
    }

    /**
     * Where the wizard goes once the profile exists: the libraries straight away for an account
     * already subscribed (a purchase restored from another device), the free month otherwise. An
     * unknown plan is not a subscription: the wall waits for it.
     */
    fun afterProfile(isPremium: Boolean?): Step = if (isPremium == true) Step.LIBRARIES else Step.TRIAL

    /** Where a reader whose onboarding the server already holds opens the app. */
    enum class Ready {
        /** No subscription: the wall stands in for the app, libraries or not. */
        WALL,

        /** Subscribed after leaving the wizard on the wall: the library steps they have not seen yet, then the app. */
        LIBRARIES,
        APP,
    }

    fun ready(requiresSubscription: Boolean, librariesPending: Boolean): Ready = when {
        requiresSubscription -> Ready.WALL
        librariesPending -> Ready.LIBRARIES
        else -> Ready.APP
    }
}

/**
 * Whether the account still has the library steps ahead of it: set once the profile exists, cleared
 * when the reader goes into the app. Kept on the device, per account: a reader who leaves the
 * wizard on the free month and subscribes later still meets them.
 */
object OnboardingLibrariesPending {
    private fun key(userId: String) = "onboarding.librariesPending.$userId"
    private val preferences get() = AppContext.get().getSharedPreferences("shiori", Context.MODE_PRIVATE)

    fun isPending(userId: String?): Boolean = userId != null && preferences.getBoolean(key(userId), false)

    fun set(pending: Boolean, userId: String?) {
        userId ?: return
        preferences.edit().apply { if (pending) putBoolean(key(userId), true) else remove(key(userId)) }.apply()
    }
}
