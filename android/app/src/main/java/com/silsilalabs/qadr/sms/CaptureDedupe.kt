package com.silsilalabs.qadr.sms

import java.security.MessageDigest

/**
 * Stops one bank message from being counted twice when two capture routes see it:
 * the SMS route (incoming SMS broadcast and inbox catch-up) and the notification route
 * (the SMS app's notification). The two routes stamp the same message with slightly
 * different times, so their per-message hashes differ; this compares the text instead.
 *
 * Only a one-way hash of the text is stored, never the text itself.
 */
object CaptureDedupe {
    const val SOURCE_SMS = "sms"
    const val SOURCE_NOTIFICATION = "notification"

    /** Two routes reporting the same text this close together are one message. */
    const val WINDOW_MS = 10L * 60L * 1000L

    /** Fingerprints older than this are deleted. */
    const val RETENTION_MS = 3L * 24L * 60L * 60L * 1000L

    fun normalizeBody(body: String): String {
        return body
            .replace(' ', ' ')
            .replace(Regex("\\s+"), " ")
            .trim()
            .lowercase()
    }

    /**
     * Null when there is no text to compare. With an account, the fingerprint only matches
     * captures headed for that same account, so identical text on two accounts stays two.
     */
    fun fingerprint(body: String, accountId: String = ""): String? {
        val norm = normalizeBody(body)
        if (norm.isEmpty()) return null
        val account = accountId.trim()
        return sha256Hex(if (account.isEmpty()) norm else "account:$account\n$norm")
    }

    fun normalizeSource(source: String?): String {
        return if (source == SOURCE_NOTIFICATION) SOURCE_NOTIFICATION else SOURCE_SMS
    }

    /**
     * True when an earlier capture from the other route has the same fingerprint, a different
     * message hash, and a message time within [WINDOW_MS]. A second copy from the same route
     * is a second real message (for example two identical parking charges), so it is kept.
     */
    fun isDuplicate(
        earlierSource: String,
        earlierSmsHash: String,
        earlierTimestampMs: Long,
        source: String,
        smsHash: String,
        timestampMs: Long,
    ): Boolean {
        if (normalizeSource(earlierSource) == normalizeSource(source)) return false
        if (earlierSmsHash == smsHash) return false
        if (earlierTimestampMs <= 0L || timestampMs <= 0L) return false
        return kotlin.math.abs(earlierTimestampMs - timestampMs) <= WINDOW_MS
    }

    private fun sha256Hex(text: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        val sb = StringBuilder(digest.size * 2)
        for (b in digest) {
            sb.append(((b.toInt() shr 4) and 0xF).toString(16))
            sb.append((b.toInt() and 0xF).toString(16))
        }
        return sb.toString()
    }
}
