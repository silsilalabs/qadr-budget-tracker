package com.silsilalabs.qadr.sms

/**
 * Plain-Kotlin rules for notification capture, kept free of Android types so they can be
 * unit tested. [BankNotificationListener] pulls the strings out of a notification and asks
 * these rules what to do with them.
 */
object NotificationCaptureRules {

    /** Sender prefix for alerts from a bank app, so a link can point at the app. */
    const val APP_SENDER_PREFIX = "app:"

    /** Messages older than this inside an SMS app's notification are left to other routes. */
    const val MAX_MESSAGE_AGE_MS = 15L * 60L * 1000L

    /** At most this many messages are taken from one notification update. */
    const val MAX_MESSAGES_PER_NOTIFICATION = 5

    /** Common SMS apps. The phone's default SMS app is added at runtime. */
    val KNOWN_SMS_APPS: Set<String> = setOf(
        "com.google.android.apps.messaging",
        "com.samsung.android.messaging",
        "com.android.mms",
        "com.android.messaging",
        "com.oneplus.mms",
        "com.motorola.messaging",
        "com.huawei.message",
        "com.hihonor.mms",
        "com.coloros.mms",
        "com.truecaller",
    )

    enum class Kind { SMS_APP, BANK_APP, IGNORE }

    fun classify(
        packageName: String,
        ownPackage: String,
        smsPackages: Set<String>,
        bankApps: Set<String>,
    ): Kind {
        if (packageName.isBlank() || packageName == ownPackage) return Kind.IGNORE
        if (packageName in bankApps) return Kind.BANK_APP
        if (packageName in smsPackages || packageName in KNOWN_SMS_APPS) return Kind.SMS_APP
        return Kind.IGNORE
    }

    fun appSender(packageName: String): String = APP_SENDER_PREFIX + packageName.trim()

    fun isAppSender(sender: String): Boolean =
        sender.trim().lowercase().startsWith(APP_SENDER_PREFIX)

    /**
     * Text for a bank app's alert. Some apps put the amount in the title and the merchant in
     * the text, so the title is kept unless the text already contains it.
     */
    fun appAlertBody(title: String?, text: String?, bigText: String?): String {
        val main = (bigText?.takeIf { it.isNotBlank() } ?: text).orEmpty().trim()
        val head = title.orEmpty().trim()
        if (main.isEmpty()) return head
        if (head.isEmpty() || main.contains(head, ignoreCase = true)) return main
        return "$head\n$main"
    }

    /**
     * Placeholders an SMS app or Android shows instead of the message: a count of new
     * messages, or text that Android hid from apps reading notifications.
     */
    fun isPlaceholder(body: String): Boolean {
        val t = body.trim()
        if (t.isEmpty()) return true
        val lower = t.lowercase()
        if (Regex("^\\d+\\s+(new\\s+)?(messages?|conversations?)$").matches(lower)) return true
        if (t.length <= 120 && (lower.contains("content hidden") || lower.contains("sensitive notification"))) {
            return true
        }
        return false
    }

    data class Message(val sender: String, val body: String, val timestampMs: Long)

    /**
     * Picks which messages of an SMS app's notification to process: the newest few that are
     * recent, real text, and have a sender.
     */
    fun recentMessages(messages: List<Message>, nowMs: Long): List<Message> {
        return messages
            .filter { it.sender.isNotBlank() && !isPlaceholder(it.body) }
            .filter { it.timestampMs <= 0L || nowMs - it.timestampMs <= MAX_MESSAGE_AGE_MS }
            .takeLast(MAX_MESSAGES_PER_NOTIFICATION)
    }
}
