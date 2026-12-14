package com.silsilalabs.qadr.sms

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/**
 * Phone notifications for household activity (shared expenses, settle-ups and member
 * changes). The web app gets these as Web Push from the household-activity-push edge
 * function, but an Android WebView has no PushManager, so this worker checks
 * qadr_household_activity every half hour instead and posts what other members did.
 *
 * It follows the same preference as Web Push: qadr_notification_prefs.channels.push
 * must be on and channels.household not turned off. The first run only records where
 * to start, so signing in never floods the shade with old activity.
 */
class HouseholdActivityWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val authStore = SecureAuthStore(appContext)
    private val client = BackgroundSyncClient(appContext, authStore)
    private val cursorPrefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override suspend fun doWork(): Result {
        return try {
            val session = authStore.load() ?: return Result.success()
            if (!session.isSupabase || session.userId.isBlank()) return Result.success()
            val me = session.userId
            val cursorKey = "since:${session.ownerKey}"
            // The cursor is "created<newline>id" of the last row seen, so rows that
            // share a timestamp (one transaction) are never skipped between pages.
            val cursor = cursorPrefs.getString(cursorKey, null)
            val nowCursor = isoNow() + "\n"

            if (cursor == null) {
                // First run: start from now so signing in doesn't replay old activity.
                cursorPrefs.edit().putString(cursorKey, nowCursor).apply()
                return Result.success()
            }
            val wants = wantsHouseholdPush(me) ?: return Result.retry()
            if (!wants || !SmsNotificationHelper.canPostHouseholdNotifications(applicationContext)) {
                // Turned off: move the start to now, so turning it on later
                // doesn't replay everything that happened meanwhile.
                cursorPrefs.edit().putString(cursorKey, nowCursor).apply()
                return Result.success()
            }
            val sinceCreated = cursor.substringBefore("\n")
            val sinceId = cursor.substringAfter("\n", "")
            val after = if (sinceId.isBlank()) {
                "created=gt.${encode(sinceCreated)}"
            } else {
                "or=" + encode(
                    "(created.gt.\"$sinceCreated\",and(created.eq.\"$sinceCreated\",id.gt.$sinceId))",
                )
            }

            val rows = when (
                val res = client.readSupabaseRows(
                    "/rest/v1/qadr_household_activity" +
                        "?select=id,household_id,actor_id,kind,subject_id,details,created" +
                        "&$after&order=created.asc,id.asc&limit=$MAX_ROWS",
                )
            ) {
                is BackgroundSyncClient.ReadResult.Rows -> res.rows
                is BackgroundSyncClient.ReadResult.Missing -> return Result.success()
                is BackgroundSyncClient.ReadResult.AuthExpired -> return Result.success()
                is BackgroundSyncClient.ReadResult.Failure ->
                    return if (res.status == 0 || res.status >= 500) Result.retry() else Result.success()
            }
            if (rows.length() == 0) return Result.success()

            val householdIds = linkedSetOf<String>()
            for (i in 0 until rows.length()) {
                rows.optJSONObject(i)?.optString("household_id")?.takeIf { it.isNotBlank() }?.let(householdIds::add)
            }
            val householdNames = loadHouseholdNames(householdIds)
            val memberNames = loadMemberNames(householdIds)
            val name = { uid: String? -> uid?.let { memberNames[it] } ?: "Someone" }

            var latest = cursor
            for (i in 0 until rows.length()) {
                val row = rows.optJSONObject(i) ?: continue
                val created = row.optString("created")
                if (created.isNotBlank()) latest = created + "\n" + row.optString("id")
                val message = HouseholdActivityText.messageFor(
                    row = row,
                    householdName = householdNames[row.optString("household_id")].orEmpty(),
                    recipient = me,
                    name = name,
                ) ?: continue
                SmsNotificationHelper.postHouseholdActivityNotification(
                    context = applicationContext,
                    activityId = row.optString("id"),
                    title = message.first,
                    body = message.second,
                )
            }
            cursorPrefs.edit().putString(cursorKey, latest).apply()
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Household activity check failed", e)
            if (runAttemptCount < 3) Result.retry() else Result.success()
        }
    }

    /** Whether push and household alerts are on; null when the preference couldn't be read. */
    private fun wantsHouseholdPush(userId: String): Boolean? {
        val res = client.readSupabaseRows(
            "/rest/v1/qadr_notification_prefs?select=channels&user_id=eq.${encode(userId)}&limit=1",
        )
        val rows = when (res) {
            is BackgroundSyncClient.ReadResult.Rows -> res.rows
            is BackgroundSyncClient.ReadResult.Missing -> return false
            is BackgroundSyncClient.ReadResult.AuthExpired -> return false
            is BackgroundSyncClient.ReadResult.Failure -> return null
        }
        val channels = rows.optJSONObject(0)?.optJSONObject("channels") ?: return false
        return channels.optBoolean("push", false) &&
            !(channels.has("household") && !channels.optBoolean("household", true))
    }

    private fun loadHouseholdNames(ids: Set<String>): Map<String, String> {
        if (ids.isEmpty()) return emptyMap()
        val res = client.readSupabaseRows(
            "/rest/v1/qadr_households?select=id,name&id=in.(${ids.joinToString(",") { encode(it) }})",
        )
        val rows = (res as? BackgroundSyncClient.ReadResult.Rows)?.rows ?: return emptyMap()
        return buildMap {
            for (i in 0 until rows.length()) {
                val r = rows.optJSONObject(i) ?: continue
                val n = r.optString("name").trim()
                if (n.isNotEmpty()) put(r.optString("id"), n)
            }
        }
    }

    /** Members are named by their email, as the in-app activity feed names them. */
    private fun loadMemberNames(householdIds: Set<String>): Map<String, String> {
        if (householdIds.isEmpty()) return emptyMap()
        val res = client.readSupabaseRows(
            "/rest/v1/qadr_household_members?select=user_id,member_email" +
                "&household_id=in.(${householdIds.joinToString(",") { encode(it) }})&user_id=not.is.null",
        )
        val rows = (res as? BackgroundSyncClient.ReadResult.Rows)?.rows ?: return emptyMap()
        return buildMap {
            for (i in 0 until rows.length()) {
                val r = rows.optJSONObject(i) ?: continue
                val uid = r.optString("user_id")
                val email = if (r.isNull("member_email")) "" else r.optString("member_email").trim()
                if (uid.isNotBlank() && email.isNotEmpty()) put(uid, email)
            }
        }
    }

    companion object {
        private const val TAG = "QadrHouseholdWorker"
        private const val PREFS_NAME = "qadr_household_activity"
        private const val UNIQUE_WORK = "qadr_household_activity_check"
        private const val MAX_ROWS = 20

        private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

        private fun isoNow(): String {
            val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("UTC")
            return fmt.format(Date())
        }

        /** Checks every 30 minutes while signed in to Supabase; cancels otherwise. */
        fun schedule(context: Context, session: SecureAuthStore.AuthSession?) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (session == null || !session.isSupabase) {
                wm.cancelUniqueWork(UNIQUE_WORK)
                return
            }
            val request = PeriodicWorkRequestBuilder<HouseholdActivityWorker>(30, TimeUnit.MINUTES)
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            wm.enqueueUniquePeriodicWork(UNIQUE_WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context.applicationContext).cancelUniqueWork(UNIQUE_WORK)
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        }
    }
}

/** Notification text for one activity row; mirrors pushFor in household-activity-push. */
object HouseholdActivityText {
    private val ROLE = mapOf("owner" to "an owner", "editor" to "an editor", "viewer" to "a viewer")

    /** (title, body), or null when the recipient did it themselves or the kind is unknown. */
    fun messageFor(
        row: JSONObject,
        householdName: String,
        recipient: String,
        name: (String?) -> String,
    ): Pair<String, String>? {
        val actor = row.str("actor_id")
        if (actor != null && actor == recipient) return null
        val d = row.optJSONObject("details") ?: JSONObject()
        fun who(id: String?) = if (id != null && id == recipient) "you" else name(id)
        fun whoCap(id: String?) = if (id != null && id == recipient) "You" else name(id)
        val subject = d.str("user_id") ?: row.str("subject_id")
        val amount = { formatMinor(d) }
        val body = when (row.optString("kind")) {
            "expense_shared" -> "${name(actor)} shared ${d.str("payee") ?: "an expense"}: ${amount()}"
            "settled" -> {
                val from = d.str("from_user")
                if (from != null) "${whoCap(from)} paid ${who(d.str("to_user"))} ${amount()}"
                else "${householdName.ifBlank { "The household" }} paid ${who(d.str("to_user"))} ${amount()}"
            }
            "member_joined" -> "${name(subject)} joined the household"
            "member_left" -> "${name(subject)} left the household"
            "member_removed" -> "${name(actor)} removed ${name(subject)}"
            "role_changed" -> {
                val role = ROLE[d.optString("to")] ?: "a member"
                if (subject == recipient) "You're now $role" else "${name(subject)} is now $role"
            }
            else -> return null
        }
        return Pair(householdName.ifBlank { "Your household" }, body)
    }

    private fun formatMinor(d: JSONObject): String {
        val currency = d.str("currency")?.takeIf { Regex("^[A-Z]{3}$").matches(it) } ?: "AED"
        val raw = d.opt("amount")
        val minor = when (raw) {
            is Number -> raw.toLong()
            is String -> raw.toDoubleOrNull()?.toLong() ?: 0L
            else -> 0L
        }
        return SmsNotificationHelper.formatCurrencyAmount(minor, currency)
    }

    private fun JSONObject.str(key: String): String? =
        if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotBlank() }
}
