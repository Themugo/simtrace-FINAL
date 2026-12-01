import CryptoKit
import DeviceCheck
import ExpoModulesCore
import Foundation
import Security

/**
 * SIMTRACE installation identity — iOS.
 *
 * - Installation key: EC P-256 private key generated inside the Secure Enclave (non-exportable).
 *   On the Simulator (no Secure Enclave) a Keychain key is created and reported as "unknown".
 * - Signatures: ecdsaSignatureMessageX962SHA256 (ASN.1 DER), matching the backend verifier.
 * - App Attest: DCAppAttestService key generation, attestation and per-request assertions.
 *   Attestation objects are verified only by the SIMTRACE backend.
 *
 * iOS apps cannot read IMEI, serial number or factory Wi-Fi MAC; this module does not try.
 */
final class IdentityException: GenericException<String> {
  override var reason: String { param }
}

public class SimtraceInstallationIdentityModule: Module {
  // DER header for an uncompressed P-256 SubjectPublicKeyInfo (id-ecPublicKey, prime256v1).
  private static let p256SpkiHeader: [UInt8] = [
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
  ]

  private func tag(_ alias: String) -> Data { "site.simtrace.installation.\(alias)".data(using: .utf8)! }

  private func loadKey(_ alias: String) -> SecKey? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag(alias),
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecReturnRef as String: true,
    ]
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let found = item else { return nil }
    return (found as! SecKey)
  }

  private func deleteKey(_ alias: String) {
    let query: [String: Any] = [kSecClass as String: kSecClassKey, kSecAttrApplicationTag as String: tag(alias)]
    SecItemDelete(query as CFDictionary)
  }

  private func createKey(_ alias: String, secureEnclave: Bool) throws -> SecKey {
    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
                                                      secureEnclave ? .privateKeyUsage : [], &error) else {
      throw error!.takeRetainedValue() as Error
    }
    var attributes: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256,
      kSecPrivateKeyAttrs as String: [
        kSecAttrIsPermanent as String: true,
        kSecAttrApplicationTag as String: tag(alias),
        kSecAttrAccessControl as String: access,
      ],
    ]
    if secureEnclave { attributes[kSecAttrTokenID as String] = kSecAttrTokenIDSecureEnclave }
    guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else { throw error!.takeRetainedValue() as Error }
    return key
  }

  public func definition() -> ModuleDefinition {
    Name("SimtraceInstallationIdentity")

    Constants(["platform": "ios"])

    AsyncFunction("generateKey") { (alias: String, _: Bool) -> [String: String] in
      self.deleteKey(alias)
      var storage = "ios_secure_enclave"
      let key: SecKey
      if SecureEnclave.isAvailable {
        key = try self.createKey(alias, secureEnclave: true)
      } else {
        key = try self.createKey(alias, secureEnclave: false)
        storage = "unknown"
      }
      guard let publicKey = SecKeyCopyPublicKey(key) else { throw IdentityException("Public key unavailable") }
      var error: Unmanaged<CFError>?
      guard let raw = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else { throw error!.takeRetainedValue() as Error }
      let spki = Data(SimtraceInstallationIdentityModule.p256SpkiHeader) + raw
      return ["publicKeySpki": spki.base64EncodedString(), "storage": storage]
    }

    AsyncFunction("hasKey") { (alias: String) -> Bool in self.loadKey(alias) != nil }

    AsyncFunction("deleteKey") { (alias: String) -> Bool in
      self.deleteKey(alias)
      return true
    }

    AsyncFunction("sign") { (alias: String, payload: String) -> String in
      guard let key = self.loadKey(alias) else { throw IdentityException("Installation key not found") }
      var error: Unmanaged<CFError>?
      guard let signature = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, Data(payload.utf8) as CFData, &error) as Data? else {
        throw error!.takeRetainedValue() as Error
      }
      return signature.base64EncodedString()
    }

    AsyncFunction("randomNonce") { (bytes: Int) -> String in
      var buffer = [UInt8](repeating: 0, count: max(16, min(48, bytes)))
      _ = SecRandomCopyBytes(kSecRandomDefault, buffer.count, &buffer)
      return Data(buffer).base64EncodedString()
        .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    AsyncFunction("appAttestSupported") { () -> Bool in DCAppAttestService.shared.isSupported }

    AsyncFunction("appAttestGenerateKey") { (promise: Promise) in
      guard DCAppAttestService.shared.isSupported else { return promise.reject("ERR_APP_ATTEST_UNSUPPORTED", "App Attest is not supported on this device") }
      DCAppAttestService.shared.generateKey { keyId, error in
        if let keyId { promise.resolve(keyId) } else { promise.reject("ERR_APP_ATTEST_KEY", error?.localizedDescription ?? "App Attest key generation failed") }
      }
    }

    /// clientDataHash is base64 (computed by the server binding: SHA-256 of the SIMTRACE challenge string).
    AsyncFunction("appAttestAttestKey") { (keyId: String, clientDataHashBase64: String, promise: Promise) in
      guard let hash = Data(base64Encoded: clientDataHashBase64) else { return promise.reject("ERR_ARGUMENT", "Invalid clientDataHash") }
      DCAppAttestService.shared.attestKey(keyId, clientDataHash: hash) { attestation, error in
        if let attestation { promise.resolve(attestation.base64EncodedString()) } else { promise.reject("ERR_APP_ATTEST", error?.localizedDescription ?? "Attestation failed") }
      }
    }

    /// Assertion over SHA-256 of the canonical signed-request string.
    AsyncFunction("appAttestAssertion") { (keyId: String, clientData: String, promise: Promise) in
      let hash = Data(SHA256.hash(data: Data(clientData.utf8)))
      DCAppAttestService.shared.generateAssertion(keyId, clientDataHash: hash) { assertion, error in
        if let assertion { promise.resolve(assertion.base64EncodedString()) } else { promise.reject("ERR_APP_ATTEST_ASSERTION", error?.localizedDescription ?? "Assertion failed") }
      }
    }

    AsyncFunction("requestIntegrityToken") { (_: Double, _: String, promise: Promise) in
      promise.reject("ERR_UNSUPPORTED", "Play Integrity is Android-only")
    }
  }
}
