package expo.modules.harilive

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import org.json.JSONObject

// Fork (Hari, L-494): exact alarms for scheduled prompts. Each alarm starts
// HariScheduleTask, which sends the prompt (waking the computer first when it
// doesn't answer). Alarms are kept here too, because Android drops them on a
// restart and an app update; the receiver sets them again.

object HariSchedule {
  private const val PREFS = "hari_schedules"
  private const val ACTION = "expo.modules.harilive.SCHEDULE"
  const val EXTRA_ID = "scheduleId"
  const val EXTRA_FINGERPRINT = "fingerprint"
  const val EXTRA_FIRED_AT = "firedAt"
  private const val MISSED_CHANNEL = "hari-schedules-missed"
  private const val SHOW_REQUEST = 0x5C4EE

  /** Sets (or moves) the alarm for this schedule. */
  fun arm(context: Context, id: String, fingerprint: String, runAt: Long) {
    prefs(context).edit()
      .putString(id, JSONObject().put("fingerprint", fingerprint).put("runAt", runAt).toString())
      .apply()
    set(context, id, fingerprint, runAt)
  }

  fun cancel(context: Context, id: String) {
    prefs(context).edit().remove(id).apply()
    alarms(context).cancel(pending(context, id, ""))
  }

  /** Ids of the alarms set for one computer. */
  fun armed(context: Context, fingerprint: String): List<String> =
    entries(context).filter { it.second == fingerprint }.map { it.first }

  /** After a restart or update: every kept alarm again; missed ones go off now. */
  fun rearm(context: Context) {
    val soon = System.currentTimeMillis() + 5_000L
    for ((id, fingerprint, runAt) in entries(context)) set(context, id, fingerprint, maxOf(runAt, soon))
  }

  fun fired(context: Context, id: String) {
    prefs(context).edit().remove(id).apply()
  }

  // Fork (Hari, L-500): what lets an alarm start Hari when it isn't running.
  // Android exempts an app from battery optimisation only when asked; Xiaomi's
  // HyperOS also needs Autostart, which has no API to read, so it is only
  // pointed to.

  /** Whether battery optimisation leaves Hari alone, and whether the phone has Autostart. */
  fun background(context: Context): Map<String, Boolean> {
    val power = context.getSystemService(PowerManager::class.java)
    val manufacturer = Build.MANUFACTURER.lowercase()
    return mapOf(
      "unrestricted" to (power?.isIgnoringBatteryOptimizations(context.packageName) ?: true),
      "autostart" to (manufacturer in setOf("xiaomi", "redmi", "poco")),
    )
  }

  /** The system's "Let Hari run in the background?" question. */
  fun allowBackground(context: Context): Intent =
    Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
      .setData(Uri.fromParts("package", context.packageName, null))

  /** HyperOS and MIUI's Autostart list (the caller falls back to the app's page). */
  fun autostart(): Intent =
    Intent().setComponent(
      ComponentName(
        "com.miui.securitycenter",
        "com.miui.permcenter.autostart.AutoStartManagementActivity",
      ),
    )

  /**
   * The alarm went off but Android refused to start the work in the
   * background: a tap opens Hari, which sends what is due.
   */
  fun postMissed(context: Context, id: String) {
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(MISSED_CHANNEL) == null) {
      val channel = NotificationChannel(MISSED_CHANNEL, "Scheduled prompts waiting", NotificationManager.IMPORTANCE_HIGH)
      channel.description = "When a scheduled prompt couldn't be sent in the background"
      manager.createNotificationChannel(channel)
    }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    val open = PendingIntent.getActivity(
      context,
      id.hashCode(),
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val builder =
      if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, MISSED_CHANNEL)
      else @Suppress("DEPRECATION") Notification.Builder(context)
    try {
      manager.notify(
        "schedule:$id",
        0,
        builder
          .setSmallIcon(R.drawable.hari_live_icon)
          .setContentTitle("A scheduled prompt is waiting")
          .setContentText("Tap to open Hari and send it")
          .setContentIntent(open)
          .setAutoCancel(true)
          .setCategory(Notification.CATEGORY_REMINDER)
          .build(),
      )
    } catch (error: SecurityException) {
      Log.w("HariSchedule", "Could not post the waiting prompt", error)
    }
  }

  private fun entries(context: Context): List<Triple<String, String, Long>> =
    prefs(context).all.mapNotNull { (id, raw) ->
      try {
        val value = JSONObject(raw as? String ?: return@mapNotNull null)
        Triple(id, value.getString("fingerprint"), value.getLong("runAt"))
      } catch (error: Exception) {
        null
      }
    }

  private fun set(context: Context, id: String, fingerprint: String, runAt: Long) {
    val manager = alarms(context)
    val intent = pending(context, id, fingerprint)
    try {
      // USE_EXACT_ALARM (Android 13+) and SCHEDULE_EXACT_ALARM (12) are granted
      // to a sideloaded app; a phone maker that revokes them still gets a
      // close-enough alarm.
      if (Build.VERSION.SDK_INT >= 31 && !manager.canScheduleExactAlarms()) {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, runAt, intent)
      } else {
        // Fork (Hari, L-500): an alarm clock, as alarm apps set. Doze and the
        // phone makers' battery savers hold back other alarms of an app that
        // isn't running; this one goes at its minute and lets the work start
        // in the background. Android shows the alarm icon until it goes off.
        val show = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
          PendingIntent.getActivity(context, SHOW_REQUEST, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        if (show != null) manager.setAlarmClock(AlarmManager.AlarmClockInfo(runAt, show), intent)
        else manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, runAt, intent)
      }
    } catch (error: SecurityException) {
      Log.w("HariSchedule", "Exact alarm refused; using an inexact one", error)
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, runAt, intent)
    }
  }

  // The action carries the id, so each schedule has its own alarm.
  private fun pending(context: Context, id: String, fingerprint: String): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, HariScheduleReceiver::class.java)
        .setAction("$ACTION.$id")
        .putExtra(EXTRA_ID, id)
        .putExtra(EXTRA_FINGERPRINT, fingerprint),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

  private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}

class HariScheduleReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> HariSchedule.rearm(context)
      else -> {
        val id = intent.getStringExtra(HariSchedule.EXTRA_ID) ?: return
        val fingerprint = intent.getStringExtra(HariSchedule.EXTRA_FINGERPRINT) ?: return
        // Fork (Hari, L-500): kept for the next start when Android refuses to
        // run it now, and the person told so.
        if (HariScheduleTask.start(context, id, fingerprint)) HariSchedule.fired(context, id)
        else HariSchedule.postMissed(context, id)
      }
    }
  }
}
