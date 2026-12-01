import CoreBluetooth
import UIKit
import ExpoModulesCore

/**
 * SIMTRACE recovery beacon — iOS.
 *
 * Platform limits (documented, not worked around):
 * - Advertising: CoreBluetooth allows only service UUIDs and a local name, about 28 bytes, and
 *   only while the app is in the foreground. In the background, service UUIDs move to Apple's
 *   overflow area, where Android and most scanners cannot read them. The beacon therefore uses
 *   the compact form [token UUID + local name "STB1"] and advertises only while the app is active.
 * - Scanning: background scanning is allowed only when filtering for specific service UUIDs, so
 *   in the background this phone detects full-form (Android) beacons through the fixed marker
 *   UUID only. Results arrive with OS-controlled delays and are buffered here for JS to drain.
 */
public class SimtraceRecoveryBeaconModule: Module {
  private static let markerUUID = CBUUID(string: "5A1C7E3A-9B2D-4F6E-8C41-73D0E2B6A915")
  private static let compactLocalName = "STB1"
  private static let bufferKey = "simtrace.recoveryBeacon.backgroundResults"
  private static let maxBuffered = 300

  private var peripheral: CBPeripheralManager?
  private var central: CBCentralManager?
  private let delegate = BeaconDelegate()
  private var pendingToken: CBUUID?
  private var scanMode: ScanMode = .off

  enum ScanMode { case off, foreground, background }

  public func definition() -> ModuleDefinition {
    Name("SimtraceRecoveryBeacon")
    Events("onBeacon", "onAdvertisingError")

    Constants(["platform": "ios", "markerServiceUuid": Self.markerUUID.uuidString.lowercased()])

    OnCreate {
      self.delegate.owner = self
    }

    AsyncFunction("getState") { () -> [String: Any] in
      let central = self.ensureCentral()
      let authorization: String
      switch CBManager.authorization {
      case .allowedAlways: authorization = "allowed"
      case .denied: authorization = "denied"
      case .restricted: authorization = "restricted"
      default: authorization = "not_determined"
      }
      return [
        "bluetoothOn": central.state == .poweredOn,
        "authorization": authorization,
        "advertiserHardware": true,
        "backgroundScanActive": self.scanMode == .background,
      ]
    }

    AsyncFunction("startAdvertising") { (tokenUuid: String) in
      guard let uuid = UUID(uuidString: tokenUuid) else { throw Exception(name: "INVALID_TOKEN", description: "Invalid token UUID") }
      self.pendingToken = CBUUID(nsuuid: uuid)
      let manager = self.ensurePeripheral()
      if manager.state == .poweredOn { self.applyAdvertising() }
    }.runOnQueue(.main)

    AsyncFunction("stopAdvertising") {
      self.pendingToken = nil
      self.peripheral?.stopAdvertising()
    }.runOnQueue(.main)

    AsyncFunction("startForegroundScan") {
      self.scanMode = .foreground
      let manager = self.ensureCentral()
      if manager.state == .poweredOn { self.applyScan() }
    }.runOnQueue(.main)

    AsyncFunction("stopForegroundScan") {
      if self.scanMode == .foreground { self.scanMode = .off; self.central?.stopScan() }
    }.runOnQueue(.main)

    AsyncFunction("startBackgroundScan") {
      self.scanMode = .background
      let manager = self.ensureCentral()
      if manager.state == .poweredOn { self.applyScan() }
    }.runOnQueue(.main)

    AsyncFunction("stopBackgroundScan") {
      if self.scanMode == .background { self.scanMode = .off; self.central?.stopScan() }
      Self.clearBuffer()
    }.runOnQueue(.main)

    AsyncFunction("drainBackgroundResults") { () -> [[String: Any]] in
      return Self.drainBuffer()
    }

    AsyncFunction("clearBackgroundResults") {
      Self.clearBuffer()
    }

    OnAppEntersBackground {
      // Background advertising would put the token in the overflow area (unreadable): stop instead.
      self.peripheral?.stopAdvertising()
      if self.scanMode == .foreground { self.central?.stopScan() }
    }

    OnAppEntersForeground {
      if self.pendingToken != nil, self.peripheral?.state == .poweredOn { self.applyAdvertising() }
      if self.scanMode != .off, self.central?.state == .poweredOn { self.applyScan() }
    }
  }

  private func ensurePeripheral() -> CBPeripheralManager {
    if let p = peripheral { return p }
    let p = CBPeripheralManager(delegate: delegate, queue: .main)
    peripheral = p
    return p
  }

  private func ensureCentral() -> CBCentralManager {
    if let c = central { return c }
    let c = CBCentralManager(delegate: delegate, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
    central = c
    return c
  }

  fileprivate func applyAdvertising() {
    guard let token = pendingToken, let manager = peripheral else { return }
    manager.stopAdvertising()
    manager.startAdvertising([
      CBAdvertisementDataServiceUUIDsKey: [token],
      CBAdvertisementDataLocalNameKey: Self.compactLocalName,
    ])
  }

  fileprivate func applyScan() {
    guard let manager = central else { return }
    manager.stopScan()
    switch scanMode {
    case .off: return
    case .foreground:
      // nil services: needed to see compact-form (iOS) beacons, which carry no marker UUID.
      manager.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    case .background:
      manager.scanForPeripherals(withServices: [Self.markerUUID], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    }
  }

  fileprivate func handleDiscovery(advertisementData: [String: Any], rssi: NSNumber) {
    let services = ((advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? [])
      + ((advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID]) ?? [])
    let localName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
    let hasMarker = services.contains(Self.markerUUID)
    guard hasMarker || localName == Self.compactLocalName else { return } // never record unrelated devices
    let event: [String: Any] = [
      "serviceUuids": services.map { $0.uuidString.lowercased() },
      "localName": localName as Any,
      "rssi": rssi.intValue,
      "timestampMs": Int64(Date().timeIntervalSince1970 * 1000),
    ]
    if UIApplication.shared.applicationState == .active {
      sendEvent("onBeacon", event)
    } else {
      Self.appendToBuffer(event)
    }
  }

  fileprivate func advertisingFailed(_ error: Error) {
    sendEvent("onAdvertisingError", ["message": error.localizedDescription])
  }

  // MARK: bounded buffer (UserDefaults, app sandbox)
  private static func appendToBuffer(_ event: [String: Any]) {
    var buffer = UserDefaults.standard.array(forKey: bufferKey) as? [[String: Any]] ?? []
    buffer.append(event.filter { !($0.value is NSNull) })
    if buffer.count > maxBuffered { buffer.removeFirst(buffer.count - maxBuffered) }
    UserDefaults.standard.set(buffer, forKey: bufferKey)
  }

  private static func drainBuffer() -> [[String: Any]] {
    let buffer = UserDefaults.standard.array(forKey: bufferKey) as? [[String: Any]] ?? []
    UserDefaults.standard.removeObject(forKey: bufferKey)
    return buffer
  }

  private static func clearBuffer() {
    UserDefaults.standard.removeObject(forKey: bufferKey)
  }
}

private final class BeaconDelegate: NSObject, CBPeripheralManagerDelegate, CBCentralManagerDelegate {
  weak var owner: SimtraceRecoveryBeaconModule?

  func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    if peripheral.state == .poweredOn { owner?.applyAdvertising() }
  }

  func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    if let error = error { owner?.advertisingFailed(error) }
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    if central.state == .poweredOn { owner?.applyScan() }
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    owner?.handleDiscovery(advertisementData: advertisementData, rssi: RSSI)
  }
}
