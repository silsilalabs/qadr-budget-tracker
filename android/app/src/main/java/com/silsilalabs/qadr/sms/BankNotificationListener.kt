package com.silsilalabs.qadr.sms

import android.Manifest
import android.app.Notification
import android.content.pm.PackageManager
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import com.silsilalabs.qadr.BuildConfig

/**
 * Opt-in notification capture. Android binds this service only after the user turns on
 * notification access for the app, and it does nothing unless capture is also switched on
 * in the app.
 *
 * It looks at two kinds of notification and ignores every other one:
 *  - the SMS app's notifications, for messages from bank senders linked to an account
 *    (skipped while the SMS route itself is active, since that route sees the same SMS);
 *  - alerts from bank apps the user picked, when that app is linked to an account.
 *
 * Matching messages go through the same on-device pipeline as SMS ([SmsProcessWorker]).
 * Nothing is stored for a notification that doesn't match a linked sender.
 */
class BankNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        try {
            handle(sbn, notification)
        } catch (e: Exception) {
            Log.w(TAG, "Skipped a notification: ${e.javaClass.simpleName}")
        }
    }

    private fun handle(sbn: StatusBarNotification, notification: Notification) {
        val settings = NotificationCaptureSettings(this)
        if (!settings.enabled) return
        if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        if (notification.flags and Notification.FLAG_ONGOING_EVENT != 0) return

        val smsPackages = buildSet {
            Telephony.Sms.getDefaultSmsPackage(this@BankNotificationListener)?.let { add(it) }
        }
        val kind = NotificationCaptureRules.classify(
            packageName = sbn.packageName.orEmpty(),
            ownPackage = packageName,
            smsPackages = smsPackages,
            bankApps = settings.bankAppPackages(),
        )
        val db = QadrLocalDb.getInstance(this)
        val now = System.currentTimeMillis()

        when (kind) {
            NotificationCaptureRules.Kind.IGNORE -> return
            NotificationCaptureRules.Kind.SMS_APP -> {
                // The SMS route already sees these messages, with their full text.
                if (smsRouteActive()) return
                val messages = NotificationCaptureRules.recentMessages(smsMessages(sbn, notification), now)
                for (m in messages) {
                    if (!db.hasEnabledLinkForSender(m.sender)) continue
                    // Each SMS keeps its own time, so two identical charges stay two.
                    enqueueIfNew(settings, sbn, m.sender, m.body, m.timestampMs, now, messageTimeIsIdentity = true)
                }
            }
            NotificationCaptureRules.Kind.BANK_APP -> {
                val sender = NotificationCaptureRules.appSender(sbn.packageName)
                if (!db.hasEnabledLinkForSender(sender)) return
                val extras = notification.extras
                val body = NotificationCaptureRules.appAlertBody(
                    title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
                    text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString(),
                    bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString(),
                )
                if (NotificationCaptureRules.isPlaceholder(body)) return
                val ts = notification.`when`.takeIf { it > 0L } ?: sbn.postTime
                // A bank app may update one alert with a new time; the time isn't its identity.
                enqueueIfNew(settings, sbn, sender, body, ts, now, messageTimeIsIdentity = false)
            }
        }
    }

    private fun smsRouteActive(): Boolean {
        return BuildConfig.SUPPORTS_DIRECT_SMS &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECEIVE_SMS) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun smsMessages(
        sbn: StatusBarNotification,
        notification: Notification,
    ): List<NotificationCaptureRules.Message> {
        val fallbackTs = notification.`when`.takeIf { it > 0L } ?: sbn.postTime
        val extras = notification.extras
        val title = (
            extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)
                ?: extras.getCharSequence(Notification.EXTRA_TITLE)
            )?.toString().orEmpty()

        val style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notification)
        if (style != null && style.messages.isNotEmpty()) {
            val conversationTitle = style.conversationTitle?.toString().orEmpty()
            return style.messages.mapNotNull { msg ->
                val text = msg.text?.toString().orEmpty()
                if (text.isBlank()) return@mapNotNull null
                // A message without a person is one the user sent; skip it.
                val sender = msg.person?.name?.toString()?.takeIf { it.isNotBlank() }
                    ?: return@mapNotNull null
                NotificationCaptureRules.Message(
                    sender = if (style.isGroupConversation) conversationTitle.ifBlank { sender } else sender,
                    body = text,
                    timestampMs = msg.timestamp.takeIf { it > 0L } ?: fallbackTs,
                )
            }
        }

        val body = (
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
                ?: extras.getCharSequence(Notification.EXTRA_TEXT)
            )?.toString().orEmpty()
        if (title.isBlank() || body.isBlank()) return emptyList()
        return listOf(NotificationCaptureRules.Message(title, body, fallbackTs))
    }

    /** Skips an alert this notification already delivered (an in-place update or repost). */
    private fun enqueueIfNew(
        settings: NotificationCaptureSettings,
        sbn: StatusBarNotification,
        sender: String,
        body: String,
        timestampMs: Long,
        nowMs: Long,
        messageTimeIsIdentity: Boolean,
    ) {
        val fingerprint = CaptureDedupe.fingerprint(body) ?: return
        val key = NotificationCaptureRules.repostKey(
            notificationKey = sbn.key.orEmpty(),
            sender = sender,
            bodyFingerprint = fingerprint,
            messageTimeMs = if (messageTimeIsIdentity) timestampMs else null,
        )
        if (!settings.markCapturedIfNew(key, nowMs)) return
        enqueue(sender, body, timestampMs)
    }

    private fun enqueue(sender: String, body: String, timestampMs: Long) {
        val input = Data.Builder()
            .putString(SmsProcessWorker.KEY_MODE, SmsProcessWorker.MODE_SINGLE_SMS)
            .putString(SmsProcessWorker.KEY_SENDER, sender)
            .putString(SmsProcessWorker.KEY_BODY, body)
            .putLong(SmsProcessWorker.KEY_TIMESTAMP_MS, timestampMs)
            .putString(SmsProcessWorker.KEY_SOURCE, CaptureDedupe.SOURCE_NOTIFICATION)
            .build()
        val request = OneTimeWorkRequestBuilder<SmsProcessWorker>()
            .setInputData(input)
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .build()
        val key = (sender + "\u0001" + CaptureDedupe.normalizeBody(body)).hashCode()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(
            "qadr_notif_${key}_$timestampMs",
            ExistingWorkPolicy.KEEP,
            request,
        )
    }

    companion object {
        private const val TAG = "BankNotificationListener"
    }
}
