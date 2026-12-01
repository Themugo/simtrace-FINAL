package expo.modules.simtraceidentity

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * SIMTRACE installation identity — Android.
 *
 * - Generates a non-exportable EC P-256 signing key in the Android Keystore (StrongBox when
 *   available, otherwise TEE). Only the X.509 SubjectPublicKeyInfo leaves the device.
 * - Signs UTF-8 payloads with SHA256withECDSA (ASN.1 DER output), as the backend expects.
 * - Requests Google Play Integrity standard tokens bound to a server-provided requestHash.
 *   The token is opaque here; it is verified only by the SIMTRACE backend through Google.
 *
 * This app cannot read the IMEI, serial number or MAC address; it does not try to.
 */
class SimtraceInstallationIdentityModule : Module() {
  private val keyStoreName = "AndroidKeyStore"

  private fun keyStore(): KeyStore = KeyStore.getInstance(keyStoreName).apply { load(null) }

  private fun storageOf(alias: String): String {
    val entry = keyStore().getEntry(alias, null) as? KeyStore.PrivateKeyEntry ?: return "unknown"
    return try {
      val factory = KeyFactory.getInstance(entry.privateKey.algorithm, keyStoreName)
      val info = factory.getKeySpec(entry.privateKey, KeyInfo::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        when (info.securityLevel) {
          KeyProperties.SECURITY_LEVEL_STRONGBOX -> "android_strongbox"
          KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "android_tee_keystore"
          else -> "unknown"
        }
      } else {
        @Suppress("DEPRECATION")
        if (info.isInsideSecureHardware) "android_tee_keystore" else "unknown"
      }
    } catch (e: Exception) { "unknown" }
  }

  private fun generate(alias: String, strongBox: Boolean) {
    val builder = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)
      .setUserAuthenticationRequired(false)
    if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) builder.setIsStrongBoxBacked(true)
    val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, keyStoreName)
    generator.initialize(builder.build())
    generator.generateKeyPair()
  }

  override fun definition() = ModuleDefinition {
    Name("SimtraceInstallationIdentity")

    Constants("platform" to "android", "sdkInt" to Build.VERSION.SDK_INT)

    AsyncFunction("generateKey") { alias: String, preferStrongBox: Boolean ->
      val store = keyStore()
      if (store.containsAlias(alias)) store.deleteEntry(alias)
      try {
        generate(alias, preferStrongBox)
      } catch (e: Exception) {
        if (preferStrongBox && (e is StrongBoxUnavailableException || e.cause is StrongBoxUnavailableException)) generate(alias, false) else throw e
      }
      val publicKey = keyStore().getCertificate(alias).publicKey
      mapOf(
        "publicKeySpki" to Base64.encodeToString(publicKey.encoded, Base64.NO_WRAP),
        "storage" to storageOf(alias)
      )
    }

    AsyncFunction("hasKey") { alias: String -> keyStore().containsAlias(alias) }

    AsyncFunction("deleteKey") { alias: String ->
      val store = keyStore()
      if (store.containsAlias(alias)) store.deleteEntry(alias)
      true
    }

    AsyncFunction("sign") { alias: String, payload: String ->
      val key = keyStore().getKey(alias, null) as? PrivateKey ?: throw CodedException("ERR_KEY_MISSING", "Installation key not found", null)
      val signature = Signature.getInstance("SHA256withECDSA").apply { initSign(key); update(payload.toByteArray(Charsets.UTF_8)) }.sign()
      Base64.encodeToString(signature, Base64.NO_WRAP)
    }

    AsyncFunction("randomNonce") { bytes: Int ->
      val buffer = ByteArray(bytes.coerceIn(16, 48))
      SecureRandom().nextBytes(buffer)
      Base64.encodeToString(buffer, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    AsyncFunction("requestIntegrityToken") { cloudProjectNumber: Double, requestHash: String, promise: Promise ->
      val context = appContext.reactContext ?: return@AsyncFunction promise.reject(CodedException("ERR_NO_CONTEXT", "No Android context", null))
      val manager = IntegrityManagerFactory.createStandard(context)
      manager.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(cloudProjectNumber.toLong()).build())
        .addOnSuccessListener { provider ->
          provider.request(StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
            .addOnSuccessListener { response -> promise.resolve(response.token()) }
            .addOnFailureListener { e -> promise.reject(CodedException("ERR_INTEGRITY_REQUEST", e.message ?: "Integrity request failed", e)) }
        }
        .addOnFailureListener { e -> promise.reject(CodedException("ERR_INTEGRITY_UNAVAILABLE", e.message ?: "Play Integrity unavailable", e)) }
    }

    // App Attest is iOS-only; present for a uniform JS surface.
    AsyncFunction("appAttestSupported") { false }
  }
}
