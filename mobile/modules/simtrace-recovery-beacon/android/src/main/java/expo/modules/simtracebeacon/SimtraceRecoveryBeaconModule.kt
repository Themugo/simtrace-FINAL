package expo.modules.simtracebeacon

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import android.os.PowerManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

/**
 * SIMTRACE recovery beacon — Android.
 *
 * Advertising (protected device): non-connectable, no device name, no TX power. Advertisement
 * carries the fixed SIMTRACE marker service UUID; the scan response carries the current
 * rotating token as a 128-bit service UUID. JS restarts advertising at every global epoch.
 * Android chooses the advertising address (normally a resolvable private address); the app
 * cannot synchronise address rotation with token rotation.
 *
 * Scanning (opt-in participants): foreground scans emit `onBeacon`; background scans use
 * BluetoothLeScanner.startScan(filters, settings, PendingIntent) so the OS delivers results to
 * [BeaconScanReceiver], which buffers them (bounded) for JS to drain. Filters are always
 * non-empty: the marker UUID, or the compact-form local name "STB1".
 */
class SimtraceRecoveryBeaconModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "React context unavailable", null)

  private var advertiseCallback: AdvertiseCallback? = null
  private var foregroundScanCallback: ScanCallback? = null

  override fun definition() = ModuleDefinition {
    Name("SimtraceRecoveryBeacon")
    Events("onBeacon", "onAdvertisingError")

    Constant("platform") { "android" }
    Constant("markerServiceUuid") { MARKER_UUID.toString() }

    AsyncFunction("getState") {
      val adapter = adapter()
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      mapOf(
        "apiLevel" to Build.VERSION.SDK_INT,
        "bluetoothOn" to (adapter?.isEnabled == true),
        "advertiserHardware" to (adapter?.bluetoothLeAdvertiser != null && adapter.isMultipleAdvertisementSupported),
        "batteryOptimizationExempt" to power.isIgnoringBatteryOptimizations(context.packageName),
        "backgroundScanActive" to BeaconScanReceiver.isBackgroundScanRequested(context),
      )
    }

    AsyncFunction("startAdvertising") { tokenUuid: String, promise: Promise ->
      val adapter = adapter() ?: return@AsyncFunction promise.reject(CodedException("BLUETOOTH_UNAVAILABLE", "Bluetooth is not available", null))
      if (!hasPermission(Manifest.permission.BLUETOOTH_ADVERTISE, minApi = 31)) return@AsyncFunction promise.reject(CodedException("PERMISSION_REQUIRED", "Bluetooth advertise permission is required", null))
      val advertiser = adapter.bluetoothLeAdvertiser ?: return@AsyncFunction promise.reject(CodedException("ADVERTISING_UNSUPPORTED", "This device cannot advertise", null))
      val token = try { UUID.fromString(tokenUuid) } catch (e: IllegalArgumentException) { return@AsyncFunction promise.reject(CodedException("INVALID_TOKEN", "Invalid token UUID", e)) }
      stopAdvertisingInternal()
      val settings = AdvertiseSettings.Builder()
        .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
        .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
        .setConnectable(false)
        .setTimeout(0)
        .build()
      val data = AdvertiseData.Builder().setIncludeDeviceName(false).setIncludeTxPowerLevel(false).addServiceUuid(ParcelUuid(MARKER_UUID)).build()
      val scanResponse = AdvertiseData.Builder().setIncludeDeviceName(false).setIncludeTxPowerLevel(false).addServiceUuid(ParcelUuid(token)).build()
      val callback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) { promise.resolve(true) }
        override fun onStartFailure(errorCode: Int) {
          advertiseCallback = null
          sendEvent("onAdvertisingError", mapOf("code" to errorCode))
          promise.reject(CodedException("ADVERTISING_FAILED", "Advertising failed ($errorCode)", null))
        }
      }
      advertiseCallback = callback
      advertiseSafely { advertiser.startAdvertising(settings, data, scanResponse, callback) }
    }

    AsyncFunction("stopAdvertising") { stopAdvertisingInternal(); true }

    AsyncFunction("startForegroundScan") { promise: Promise ->
      val scanner = adapter()?.bluetoothLeScanner ?: return@AsyncFunction promise.reject(CodedException("BLUETOOTH_UNAVAILABLE", "Bluetooth scanning is not available", null))
      if (!scanPermitted()) return@AsyncFunction promise.reject(CodedException("PERMISSION_REQUIRED", "Bluetooth scan and location permissions are required", null))
      stopForegroundScanInternal()
      val callback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) { sendEvent("onBeacon", toEvent(result)) }
        override fun onBatchScanResults(results: MutableList<ScanResult>) { results.forEach { sendEvent("onBeacon", toEvent(it)) } }
      }
      foregroundScanCallback = callback
      scanSafely { scanner.startScan(filters(), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(), callback) }
      promise.resolve(true)
    }

    AsyncFunction("stopForegroundScan") { stopForegroundScanInternal(); true }

    AsyncFunction("startBackgroundScan") { promise: Promise ->
      val scanner = adapter()?.bluetoothLeScanner ?: return@AsyncFunction promise.reject(CodedException("BLUETOOTH_UNAVAILABLE", "Bluetooth scanning is not available", null))
      if (Build.VERSION.SDK_INT < 26) return@AsyncFunction promise.reject(CodedException("BACKGROUND_SCAN_UNSUPPORTED", "Background scanning needs Android 8 or later", null))
      if (!scanPermitted()) return@AsyncFunction promise.reject(CodedException("PERMISSION_REQUIRED", "Bluetooth scan and location permissions are required", null))
      val settings = ScanSettings.Builder()
        .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
        .setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
        .setReportDelay(0)
        .build()
      scanSafely { scanner.startScan(filters(), settings, backgroundIntent()) }
      BeaconScanReceiver.setBackgroundScanRequested(context, true)
      promise.resolve(true)
    }

    AsyncFunction("stopBackgroundScan") {
      if (Build.VERSION.SDK_INT >= 26) scanSafely { adapter()?.bluetoothLeScanner?.stopScan(backgroundIntent()) }
      BeaconScanReceiver.setBackgroundScanRequested(context, false)
      true
    }

    /** Returns and clears buffered background results (bounded; oldest dropped first). */
    AsyncFunction("drainBackgroundResults") { BeaconScanReceiver.drain(context) }

    /** Clears any buffered results (participation withdrawn). */
    AsyncFunction("clearBackgroundResults") { BeaconScanReceiver.drain(context); true }

    OnDestroy {
      stopAdvertisingInternal()
      stopForegroundScanInternal()
    }
  }

  private fun adapter(): BluetoothAdapter? = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  private fun hasPermission(permission: String, minApi: Int): Boolean =
    Build.VERSION.SDK_INT < minApi || context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private fun scanPermitted(): Boolean =
    hasPermission(Manifest.permission.BLUETOOTH_SCAN, minApi = 31) &&
      context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

  private fun filters(): List<ScanFilter> = listOf(
    ScanFilter.Builder().setServiceUuid(ParcelUuid(MARKER_UUID)).build(),
    ScanFilter.Builder().setDeviceName(COMPACT_LOCAL_NAME).build(),
  )

  private fun backgroundIntent(): PendingIntent {
    val intent = Intent(context, BeaconScanReceiver::class.java).setAction(BeaconScanReceiver.ACTION)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(context, 7311, intent, flags)
  }

  @SuppressLint("MissingPermission")
  private fun stopAdvertisingInternal() {
    val callback = advertiseCallback ?: return
    advertiseSafely { adapter()?.bluetoothLeAdvertiser?.stopAdvertising(callback) }
    advertiseCallback = null
  }

  @SuppressLint("MissingPermission")
  private fun stopForegroundScanInternal() {
    val callback = foregroundScanCallback ?: return
    scanSafely { adapter()?.bluetoothLeScanner?.stopScan(callback) }
    foregroundScanCallback = null
  }

  @SuppressLint("MissingPermission")
  private inline fun advertiseSafely(block: () -> Unit) {
    try { block() } catch (e: SecurityException) { throw CodedException("PERMISSION_REQUIRED", "Bluetooth advertise permission is required", e) }
  }

  @SuppressLint("MissingPermission")
  private inline fun scanSafely(block: () -> Unit) {
    try { block() } catch (e: SecurityException) { throw CodedException("PERMISSION_REQUIRED", "Bluetooth scan permission is required", e) }
  }

  companion object {
    val MARKER_UUID: UUID = UUID.fromString("5a1c7e3a-9b2d-4f6e-8c41-73d0e2b6a915")
    const val COMPACT_LOCAL_NAME = "STB1"

    fun toEvent(result: ScanResult): Map<String, Any?> {
      val record = result.scanRecord
      // timestampNanos is elapsed-realtime; convert to wall-clock milliseconds.
      val ageMs = (android.os.SystemClock.elapsedRealtimeNanos() - result.timestampNanos) / 1_000_000L
      return mapOf(
        "serviceUuids" to (record?.serviceUuids?.map { it.uuid.toString() } ?: emptyList<String>()),
        "localName" to record?.deviceName,
        "rssi" to result.rssi,
        "timestampMs" to (System.currentTimeMillis() - ageMs),
      )
    }
  }
}
