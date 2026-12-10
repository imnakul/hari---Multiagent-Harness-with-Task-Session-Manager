package expo.modules.harilive

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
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
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, runAt, intent)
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
        HariSchedule.fired(context, id)
        HariScheduleTask.start(context, id, fingerprint)
      }
    }
  }
}
