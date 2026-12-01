package expo.modules.simtracebeacon

import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Receives OS-delivered background BLE scan results (PendingIntent scans) and buffers only the
 * SIMTRACE-relevant fields (service UUIDs, local name, RSSI, time) in app-private storage. No
 * MAC address is stored. The buffer is bounded; JS drains it, attaches the phone's own location
 * only when a fix exists close to the detection time, and uploads through the signed queue.
 */
class BeaconScanReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION) return
    if (intent.hasExtra(BluetoothLeScanner.EXTRA_ERROR_CODE)) return
    if (!isBackgroundScanRequested(context)) return // participation withdrawn: ignore late deliveries
    @Suppress("DEPRECATION")
    val results: List<ScanResult> = if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT, ScanResult::class.java) ?: emptyList()
    } else {
      intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT) ?: emptyList()
    }
    if (results.isEmpty()) return
    synchronized(LOCK) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val buffer = JSONArray(prefs.getString(KEY_BUFFER, "[]"))
      for (result in results) {
        val event = SimtraceRecoveryBeaconModule.toEvent(result)
        buffer.put(JSONObject().apply {
          put("serviceUuids", JSONArray(event["serviceUuids"] as List<*>))
          put("localName", event["localName"] ?: JSONObject.NULL)
          put("rssi", event["rssi"])
          put("timestampMs", event["timestampMs"])
        })
      }
      val trimmed = JSONArray()
      val start = maxOf(0, buffer.length() - MAX_BUFFERED)
      for (i in start until buffer.length()) trimmed.put(buffer.get(i))
      prefs.edit().putString(KEY_BUFFER, trimmed.toString()).apply()
    }
  }

  companion object {
    const val ACTION = "expo.modules.simtracebeacon.SCAN_RESULT"
    private const val PREFS = "simtrace_recovery_beacon"
    private const val KEY_BUFFER = "background_results"
    private const val KEY_REQUESTED = "background_scan_requested"
    private const val MAX_BUFFERED = 300
    private val LOCK = Any()

    fun setBackgroundScanRequested(context: Context, requested: Boolean) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_REQUESTED, requested).apply()
      if (!requested) drain(context)
    }

    fun isBackgroundScanRequested(context: Context): Boolean =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_REQUESTED, false)

    fun drain(context: Context): List<Map<String, Any?>> = synchronized(LOCK) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val buffer = JSONArray(prefs.getString(KEY_BUFFER, "[]"))
      prefs.edit().remove(KEY_BUFFER).apply()
      (0 until buffer.length()).map { i ->
        val o = buffer.getJSONObject(i)
        val uuids = o.getJSONArray("serviceUuids")
        mapOf(
          "serviceUuids" to (0 until uuids.length()).map { uuids.getString(it) },
          "localName" to if (o.isNull("localName")) null else o.getString("localName"),
          "rssi" to o.getInt("rssi"),
          "timestampMs" to o.getLong("timestampMs"),
        )
      }
    }
  }
}
