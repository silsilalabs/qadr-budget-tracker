package com.silsilalabs.qadr.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationCaptureTest {

    private val own = "com.silsilalabs.budget"

    @Test
    fun classifiesOnlySmsAppsAndPickedBankApps() {
        val bankApps = setOf("com.example.bank")
        val sms = setOf("com.example.sms")
        assertEquals(
            NotificationCaptureRules.Kind.SMS_APP,
            NotificationCaptureRules.classify("com.google.android.apps.messaging", own, emptySet(), bankApps),
        )
        assertEquals(
            NotificationCaptureRules.Kind.SMS_APP,
            NotificationCaptureRules.classify("com.example.sms", own, sms, bankApps),
        )
        assertEquals(
            NotificationCaptureRules.Kind.BANK_APP,
            NotificationCaptureRules.classify("com.example.bank", own, sms, bankApps),
        )
        assertEquals(
            NotificationCaptureRules.Kind.IGNORE,
            NotificationCaptureRules.classify("com.whatsapp", own, sms, bankApps),
        )
        assertEquals(
            NotificationCaptureRules.Kind.IGNORE,
            NotificationCaptureRules.classify(own, own, sms, setOf(own)),
        )
    }

    @Test
    fun appSenderRoundTrips() {
        val sender = NotificationCaptureRules.appSender("com.example.bank")
        assertEquals("app:com.example.bank", sender)
        assertTrue(NotificationCaptureRules.isAppSender(sender))
        assertFalse(NotificationCaptureRules.isAppSender("ADCB"))
    }

    @Test
    fun appAlertBodyKeepsTitleOnlyWhenItAddsSomething() {
        assertEquals(
            "AED 12.50 spent\nat Sample Cafe with card ending 1234",
            NotificationCaptureRules.appAlertBody("AED 12.50 spent", "at Sample Cafe with card ending 1234", null),
        )
        assertEquals(
            "Purchase of AED 12.50 at Sample Cafe",
            NotificationCaptureRules.appAlertBody("Purchase", "Purchase of AED 12.50 at Sample Cafe", null),
        )
        assertEquals(
            "Long text wins",
            NotificationCaptureRules.appAlertBody("", "short", "Long text wins"),
        )
    }

    @Test
    fun placeholdersAreSkipped() {
        assertTrue(NotificationCaptureRules.isPlaceholder("3 new messages"))
        assertTrue(NotificationCaptureRules.isPlaceholder("Sensitive notification content hidden"))
        assertTrue(NotificationCaptureRules.isPlaceholder("   "))
        assertFalse(NotificationCaptureRules.isPlaceholder("AED 50.00 spent at Sample Store, card 1234"))
    }

    @Test
    fun recentMessagesDropsOldAndSenderless() {
        val now = 10_000_000L
        val msgs = listOf(
            NotificationCaptureRules.Message("BANK", "old", now - NotificationCaptureRules.MAX_MESSAGE_AGE_MS - 1),
            NotificationCaptureRules.Message("", "no sender", now),
            NotificationCaptureRules.Message("BANK", "AED 5.00 spent", now - 1_000),
        )
        val picked = NotificationCaptureRules.recentMessages(msgs, now)
        assertEquals(1, picked.size)
        assertEquals("AED 5.00 spent", picked[0].body)
    }

    @Test
    fun fingerprintIgnoresSpacingAndCase() {
        val a = CaptureDedupe.fingerprint("AED 50.00  spent at\nSample Store")
        val b = CaptureDedupe.fingerprint("aed 50.00 spent at sample store ")
        assertNotNull(a)
        assertEquals(a, b)
        assertNull(CaptureDedupe.fingerprint("  "))
    }

    @Test
    fun duplicateOnlyAcrossRoutesAndWithinWindow() {
        val t = 1_700_000_000_000L
        // SMS route then notification route, two minutes apart: same message.
        assertTrue(CaptureDedupe.isDuplicate("sms", "h1", t, "notification", "h2", t + 120_000))
        // Same route twice: two real messages.
        assertFalse(CaptureDedupe.isDuplicate("sms", "h1", t, "sms", "h2", t + 120_000))
        // Same hash: the same delivery, handled by the processed-hash check instead.
        assertFalse(CaptureDedupe.isDuplicate("sms", "h1", t, "notification", "h1", t))
        // Too far apart.
        assertFalse(
            CaptureDedupe.isDuplicate("sms", "h1", t, "notification", "h2", t + CaptureDedupe.WINDOW_MS + 1),
        )
    }

    @Test
    fun fingerprintIsScopedToTheAccount() {
        val body = "AED 50.00 spent at Sample Store"
        assertEquals(CaptureDedupe.fingerprint(body, "acc-1"), CaptureDedupe.fingerprint(body, "acc-1"))
        assertNotEquals(CaptureDedupe.fingerprint(body, "acc-1"), CaptureDedupe.fingerprint(body, "acc-2"))
        assertEquals(CaptureDedupe.fingerprint(body), CaptureDedupe.fingerprint(body, " "))
    }

    @Test
    fun updatedNotificationIsARepostWithinTheWindow() {
        val key = NotificationCaptureRules.repostKey("0|com.example.bank|7|null|10001", "app:com.example.bank", "abc")
        val now = 10_000_000L
        val seen = mapOf(key to now - 60_000L)
        assertTrue(NotificationCaptureRules.isRepost(seen, key, now))
        assertFalse(NotificationCaptureRules.isRepost(seen, key, now + NotificationCaptureRules.REPOST_WINDOW_MS))
        val otherText = NotificationCaptureRules.repostKey("0|com.example.bank|7|null|10001", "app:com.example.bank", "def")
        assertFalse(NotificationCaptureRules.isRepost(seen, otherText, now))
    }

    @Test
    fun seenKeysArePrunedAndCapped() {
        val now = 50_000_000L
        val seen = buildMap {
            put("old", now - NotificationCaptureRules.REPOST_WINDOW_MS - 1)
            for (i in 0 until NotificationCaptureRules.MAX_SEEN_KEYS + 10) put("k$i", now - i)
        }
        val pruned = NotificationCaptureRules.pruneSeen(seen, now)
        assertFalse(pruned.containsKey("old"))
        assertEquals(NotificationCaptureRules.MAX_SEEN_KEYS, pruned.size)
        assertTrue(pruned.containsKey("k0"))
    }

    @Test
    fun identicalSmsAtDifferentTimesAreNotReposts() {
        val now = 20_000_000L
        val first = NotificationCaptureRules.repostKey("conv", "PARKING", "abc", messageTimeMs = now - 120_000L)
        val second = NotificationCaptureRules.repostKey("conv", "PARKING", "abc", messageTimeMs = now - 60_000L)
        val seen = mapOf(first to now - 100_000L)
        assertFalse(NotificationCaptureRules.isRepost(seen, second, now))
        assertTrue(NotificationCaptureRules.isRepost(seen, first, now))
    }
}
