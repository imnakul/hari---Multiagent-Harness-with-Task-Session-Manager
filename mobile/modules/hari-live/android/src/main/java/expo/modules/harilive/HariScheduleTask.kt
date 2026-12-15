package expo.modules.harilive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

// Fork (Hari, L-494): runs a scheduled prompt with no window (Headless JS).
// The JS task ("HariScheduleRun", registered in index.ts) sends it, waking the
// computer first when it doesn't answer, which can take minutes; so this runs
// as a foreground service, which also keeps the network up in Doze.

class HariScheduleTask : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = notification(this)
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    return super.onStartCommand(intent, flags, startId)
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val data = Arguments.createMap()
    data.putString("id", intent?.getStringExtra(HariSchedule.EXTRA_ID) ?: "")
    data.putString("fingerprint", intent?.getStringExtra(HariSchedule.EXTRA_FINGERPRINT) ?: "")
    // Fork (Hari, L-500): when the alarm went off, to say if it was late.
    data.putDouble("firedAt", (intent?.getLongExtra(HariSchedule.EXTRA_FIRED_AT, 0L) ?: 0L).toDouble())
    // Up to 8 minutes: a wake and a slow start take a while.
    return HeadlessJsTaskConfig(TASK, data, 8 * 60_000L, true)
  }

  companion object {
    private const val TASK = "HariScheduleRun"
    private const val CHANNEL = "hari-schedules"
    private const val NOTIFICATION_ID = 0x5C4ED

    /** False when Android refused to start it (no background start allowed). */
    fun start(context: Context, id: String, fingerprint: String): Boolean {
      val intent = Intent(context, HariScheduleTask::class.java)
        .putExtra(HariSchedule.EXTRA_ID, id)
        .putExtra(HariSchedule.EXTRA_FINGERPRINT, fingerprint)
        .putExtra(HariSchedule.EXTRA_FIRED_AT, System.currentTimeMillis())
      return try {
        HeadlessJsTaskService.acquireWakeLockNow(context)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
        true
      } catch (error: Exception) {
        Log.w("HariSchedule", "Could not start the scheduled prompt", error)
        false
      }
    }

    private fun notification(context: Context): Notification {
      val manager = context.getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
        val channel = NotificationChannel(CHANNEL, "Scheduled prompts", NotificationManager.IMPORTANCE_LOW)
        channel.description = "Shown while Hari sends a scheduled prompt to your computer"
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
      }
      val builder =
        if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL)
        else @Suppress("DEPRECATION") Notification.Builder(context)
      return builder
        .setSmallIcon(R.drawable.hari_live_icon)
        .setContentTitle("Sending a scheduled prompt")
        .setContentText("Waking your computer if it's asleep")
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
    }
  }
}
