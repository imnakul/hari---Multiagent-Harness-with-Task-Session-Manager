package expo.modules.harilive

import android.content.Context
import android.graphics.drawable.Icon
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.util.Log
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject

// Fork (Hari, L-475): the "Wake computer" Quick Settings tile. The app keeps a
// copy of the last used computer's network cards here, so the tile can send
// Wake-on-LAN with the app closed.

internal object HariWakeCards {
  private const val PREFS = "hari_wake"
  private const val KEY = "cards"

  /** Saves the cards of the computer used last (empty lists are ignored). */
  fun save(context: Context, macs: List<String>, broadcasts: List<String>) {
    if (macs.isEmpty()) return
    val json = JSONObject()
      .put("macs", JSONArray(macs))
      .put("broadcasts", JSONArray(broadcasts))
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putString(KEY, json.toString()).apply()
  }

  fun read(context: Context): Pair<List<String>, List<String>>? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
    return try {
      val json = JSONObject(raw)
      val macs = json.getJSONArray("macs").let { array -> List(array.length()) { array.getString(it) } }
      val broadcasts = json.getJSONArray("broadcasts").let { array -> List(array.length()) { array.getString(it) } }
      if (macs.isEmpty()) null else macs to broadcasts
    } catch (_: Exception) {
      null
    }
  }
}

class HariWakeTile : TileService() {
  override fun onStartListening() {
    super.onStartListening()
    qsTile?.apply {
      state = Tile.STATE_INACTIVE
      label = "Wake computer"
      icon = Icon.createWithResource(this@HariWakeTile, R.drawable.hari_live_icon)
      updateTile()
    }
  }

  override fun onClick() {
    super.onClick()
    val cards = HariWakeCards.read(this)
    if (cards == null) {
      toast("Open Hari once while the computer is on")
      return
    }
    val context = applicationContext
    // Sockets can't run on the main thread.
    Thread {
      val message = try {
        HariPc.wake(cards.first, cards.second)
        "Wake signal sent (works on the computer's Wi-Fi)"
      } catch (error: Exception) {
        Log.w("HariWakeTile", "Wake failed", error)
        "Couldn't send the wake signal: ${error.message}"
      }
      Handler(Looper.getMainLooper()).post {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
      }
    }.start()
  }

  private fun toast(message: String) {
    Toast.makeText(applicationContext, message, Toast.LENGTH_SHORT).show()
  }
}
