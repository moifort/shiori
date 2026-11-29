package com.polyforms.shiori.features.onboarding

import org.junit.Assert.assertEquals
import org.junit.Test

class OnboardingOrderTest {
    @Test
    fun `the free month comes before the libraries`() {
        assertEquals(OnboardingOrder.Step.TRIAL, OnboardingOrder.afterProfile(false))
        assertEquals(OnboardingOrder.Step.TRIAL, OnboardingOrder.afterProfile(null))
    }

    @Test
    fun `a subscribed account goes straight to the libraries`() {
        assertEquals(OnboardingOrder.Step.LIBRARIES, OnboardingOrder.afterProfile(true))
    }

    @Test
    fun `no subscription stays on the wall, libraries or not`() {
        assertEquals(OnboardingOrder.Ready.WALL, OnboardingOrder.ready(requiresSubscription = true, librariesPending = true))
        assertEquals(OnboardingOrder.Ready.WALL, OnboardingOrder.ready(requiresSubscription = true, librariesPending = false))
    }

    @Test
    fun `subscribing after leaving on the wall leads to the libraries`() {
        assertEquals(OnboardingOrder.Ready.LIBRARIES, OnboardingOrder.ready(requiresSubscription = false, librariesPending = true))
        assertEquals(OnboardingOrder.Ready.APP, OnboardingOrder.ready(requiresSubscription = false, librariesPending = false))
    }
}
