package com.silsilalabs.qadr.sms

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/**
 * On-device settings for notification capture: whether it's on, and which bank apps the
 * user picked. Nothing here is synced.
 */
class NotificationCaptureSettings(context: Context) {

    data class BankApp(val packageName: String, val label: String)

    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var enabled: Boolean
        get() = prefs.getBoolean(KEY_ENABLED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_ENABLED, value).apply()
        }

    fun bankApps(): List<BankApp> {
        val raw = prefs.getString(KEY_BANK_APPS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val pkg = o.optString("packageName", "").trim()
                if (pkg.isEmpty()) null else BankApp(pkg, o.optString("label", pkg).ifBlank { pkg })
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun bankAppPackages(): Set<String> = bankApps().map { it.packageName }.toSet()

    fun saveBankApps(apps: List<BankApp>) {
        val arr = JSONArray()
        apps.distinctBy { it.packageName }.take(MAX_BANK_APPS).forEach {
            arr.put(JSONObject().put("packageName", it.packageName).put("label", it.label))
        }
        prefs.edit().putString(KEY_BANK_APPS, arr.toString()).apply()
    }

    /** Whether the user turned on notification access for this app in system settings. */
    fun hasListenerAccess(): Boolean {
        val flat = Settings.Secure.getString(appContext.contentResolver, "enabled_notification_listeners")
            ?: return false
        val mine = ComponentName(appContext, BankNotificationListener::class.java)
        return flat.split(":").any { entry ->
            ComponentName.unflattenFromString(entry)?.let { it == mine } == true
        }
    }

    companion object {
        private const val PREFS = "qadr_notification_capture"
        private const val KEY_ENABLED = "enabled"
        private const val KEY_BANK_APPS = "bank_apps"
        const val MAX_BANK_APPS = 20
    }
}
