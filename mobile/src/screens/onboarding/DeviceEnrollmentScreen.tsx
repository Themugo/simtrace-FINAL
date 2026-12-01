/**
 * Consumer device enrollment (mobile).
 * Steps: installation key (Keystore / Secure Enclave) → platform integrity (Play Integrity /
 * App Attest, verified server-side) → IMEI (manual or barcode) → contextual permissions →
 * result. Every level/status shown is the server's response.
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSelector } from "react-redux";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { CameraView, useCameraPermissions } from "expo-camera/next";
import type { RootState } from "../../store";
import { attestThisDevice, enrollThisDevice, mobileEnrollmentApi } from "../../api/enrollment";
import { loadInstallation, nativeIdentityAvailable, type InstallationRecord } from "../../services/installationIdentity";

const C = { navy: "#071A35", deep: "#041329", panel: "#0B2344", blue: "#0866E8", bright: "#087BFF", cyan: "#19C8F5", ice: "#DCEBFA", white: "#FFFFFF", ok: "#16B879", warn: "#E5A52B", danger: "#E53945", muted: "#8EA8C5" };

function luhnOk(digits: string): boolean {
  if (!/^\d{15}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i += 1) { let d = Number(digits[i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return sum % 10 === 0;
}

/** OS-exposed descriptive metadata only (never hardware identifiers). */
function osMetadata() {
  const constants: any = (Platform as any).constants ?? {};
  return {
    manufacturer: constants.Manufacturer || constants.Brand || (Platform.OS === "ios" ? "Apple" : undefined),
    model: constants.Model || constants.model || undefined,
    osVersion: String(constants.Release || constants.osVersion || Platform.Version || "") || undefined,
  };
}

const mapPermission = (status?: string) => status === "granted" ? "granted" : status === "denied" ? "denied" : "not_requested";

export default function DeviceEnrollmentScreen() {
  const user = useSelector((state: RootState) => (state as any).auth?.user);
  const [record, setRecord] = useState<InstallationRecord | null>(null);
  const [status, setStatus] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "warn" | "danger"; text: string } | null>(null);
  const [imei, setImei] = useState("");
  const [method, setMethod] = useState<"manual_entry" | "camera_barcode">("manual_entry");
  const [scanning, setScanning] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  useEffect(() => {
    if (!user?.id) return;
    void loadInstallation(user.id).then(async (existing) => {
      if (!existing) return;
      setRecord(existing);
      try { setStatus(await mobileEnrollmentApi.status(existing.installationId)); } catch { /* shown on next action */ }
    });
  }, [user?.id]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage(null);
    try { await action(); } catch (e: any) {
      setMessage({ tone: "danger", text: e?.response?.data?.error || e?.response?.data?.message || e?.message || "Something went wrong." });
    } finally { setBusy(false); }
  }

  const register = () => run(async () => {
    const result = await enrollThisDevice(user.id, osMetadata());
    setRecord(result.record); setStatus(result.status);
  });

  const attest = () => run(async () => {
    if (!record) return;
    const result = await attestThisDevice(user.id, record);
    setStatus(result.status);
    setMessage(result.outcome === "verified"
      ? { tone: "info", text: "Platform integrity verified by the SIMTRACE server." }
      : { tone: "warn", text: `Integrity check result: ${result.outcome}${result.reasons?.length ? ` (${result.reasons.join(", ")})` : ""}. Enrollment continues at a lower level.` });
  });

  const capture = () => run(async () => {
    if (!record) return;
    const result = await mobileEnrollmentApi.captureImei(record, imei, method, { make: osMetadata().manufacturer, model: osMetadata().model });
    setStatus(result.status);
    setMessage({ tone: result.observation.verificationStatus === "conflict" ? "warn" : "info", text: result.notice });
  });

  async function startScan() {
    const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    if (!permission.granted) { setMessage({ tone: "warn", text: "Camera permission not granted. Enter the IMEI manually instead." }); return; }
    setScanning(true);
  }

  const reportPermissions = () => run(async () => {
    if (!record) return;
    const [camera, location, notifications] = await Promise.all([
      Promise.resolve(cameraPermission?.status), Location.getForegroundPermissionsAsync().then((p) => p.status), Notifications.getPermissionsAsync().then((p) => p.status),
    ]);
    await mobileEnrollmentApi.reportCapabilities(record, [
      { capability: "camera", platformSupport: "supported", permissionState: mapPermission(camera) },
      { capability: "location_foreground", platformSupport: "supported", permissionState: mapPermission(location) },
      { capability: "location_background", platformSupport: "supported", permissionState: "not_requested", availabilityReason: "Off unless you explicitly enable recovery tracking" },
      { capability: "notifications", platformSupport: "supported", permissionState: mapPermission(notifications) },
      { capability: "microphone", platformSupport: "supported", permissionState: "not_requested", availabilityReason: "Optional. Never required for enrollment." },
      { capability: "bluetooth", platformSupport: "supported", permissionState: "not_requested" },
      { capability: "local_network", platformSupport: Platform.OS === "ios" ? "supported" : "unsupported", permissionState: "not_requested" },
    ]);
    setStatus(await mobileEnrollmentApi.complete(record));
  });

  const askNotifications = () => run(async () => { await Notifications.requestPermissionsAsync(); });
  const askLocation = () => run(async () => { await Location.requestForegroundPermissionsAsync(); });

  if (!user) return <View style={styles.center}><Text style={styles.body}>Sign in to enroll this device.</Text></View>;

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.kicker}>DEVICE ENROLLMENT</Text>
    <Text style={styles.title}>Protect this device</Text>
    <Text style={styles.body}>Your protection level is computed by the SIMTRACE server from evidence it verifies. This app cannot read your IMEI or other hardware identifiers.</Text>

    {!nativeIdentityAvailable && <View style={[styles.notice, { borderColor: C.warn }]}><Text style={styles.body}>Secure installation keys need the full SIMTRACE app build. They are not available in Expo Go.</Text></View>}
    {message && <View style={[styles.notice, { borderColor: message.tone === "danger" ? C.danger : message.tone === "warn" ? C.warn : C.cyan }]} accessibilityLiveRegion="polite"><Text style={styles.body}>{message.text}</Text></View>}

    <View style={styles.card}>
      <Text style={styles.h2}>1. Installation key</Text>
      <Text style={styles.body}>{record ? `Registered · ${record.storage.replace(/_/g, " ")}` : "Creates a signing key inside this phone's secure hardware. Only the public key is sent to SIMTRACE."}</Text>
      {!record && <Button label="Create installation key" onPress={register} disabled={busy || !nativeIdentityAvailable} />}
    </View>

    {record && <View style={styles.card}>
      <Text style={styles.h2}>2. Platform integrity</Text>
      <Text style={styles.body}>{Platform.OS === "android" ? "Google Play Integrity, verified by the SIMTRACE server." : "Apple App Attest, verified by the SIMTRACE server."}</Text>
      <Button label="Run integrity check" onPress={attest} disabled={busy} />
    </View>}

    {record && <View style={styles.card}>
      <Text style={styles.h2}>3. IMEI</Text>
      <Text style={styles.body}>Dial *#06# or check Settings → About, or scan the barcode on the box.</Text>
      <TextInput accessibilityLabel="IMEI, 15 digits" style={styles.input} keyboardType="number-pad" maxLength={15} value={imei} onChangeText={(v) => { setImei(v.replace(/\D/g, "")); setMethod("manual_entry"); }} placeholder="15-digit IMEI" placeholderTextColor={C.muted} />
      <Text style={[styles.small, { color: imei && !luhnOk(imei) ? C.warn : C.muted }]}>{imei ? (luhnOk(imei) ? "Format looks valid — the server will confirm." : `${imei.length}/15 digits or check digit mismatch`) : "A valid format is not proof the IMEI is genuine."}</Text>
      {scanning ? <View style={styles.cameraBox}>
        <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["code128", "ean13", "qr", "datamatrix"] }}
          onBarcodeScanned={({ data }) => { const digits = String(data).replace(/\D/g, ""); if (digits.length === 15) { setImei(digits); setMethod("camera_barcode"); setScanning(false); } }} />
        <Button label="Stop camera" onPress={() => setScanning(false)} secondary />
      </View> : <Button label="Scan barcode" onPress={startScan} secondary disabled={busy} />}
      <Button label="Record IMEI" onPress={capture} disabled={busy || !luhnOk(imei)} />
    </View>}

    {record && <View style={styles.card}>
      <Text style={styles.h2}>4. Permissions you choose</Text>
      <Text style={styles.body}>None are required. The microphone is never requested during enrollment.</Text>
      <Button label="Allow security notifications" onPress={askNotifications} secondary disabled={busy} />
      <Button label="Allow location while using SIMTRACE" onPress={askLocation} secondary disabled={busy} />
      <Button label="Finish enrollment" onPress={reportPermissions} disabled={busy} />
    </View>}

    {busy && <ActivityIndicator color={C.cyan} style={{ marginVertical: 12 }} />}

    {status && <View style={styles.card} accessibilityLabel={`Protection level ${status.level}`}>
      <Text style={styles.h2}>Protection level: {status.level}</Text>
      {(status.requirements || []).map((r: any) => <Text key={r.key} style={[styles.small, { color: r.satisfied ? C.ok : C.muted }]}>{r.satisfied ? "✓" : "○"} {r.level} · {r.label}{r.detail ? `\n    ${r.detail}` : ""}</Text>)}
      {(status.securityEvents || []).length > 0 && <Text style={[styles.small, { color: C.warn, marginTop: 8 }]}>{status.securityEvents.length} security event(s) — review in Device security.</Text>}
    </View>}
  </ScrollView>;
}

function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} onPress={onPress} disabled={disabled}
    style={[styles.button, secondary && styles.buttonSecondary, disabled && { opacity: 0.5 }]}>
    <Text style={styles.buttonText}>{label}</Text>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.navy },
  content: { padding: 16, paddingBottom: 120 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.navy, padding: 24 },
  kicker: { color: C.cyan, fontSize: 12, letterSpacing: 1.5, fontWeight: "700", marginBottom: 6 },
  title: { color: C.white, fontSize: 24, fontWeight: "800", marginBottom: 8 },
  h2: { color: C.white, fontSize: 16, fontWeight: "700", marginBottom: 6 },
  body: { color: C.ice, fontSize: 14, lineHeight: 20 },
  small: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  card: { backgroundColor: C.panel, borderRadius: 14, borderWidth: 1, borderColor: "rgba(220,235,250,0.14)", padding: 14, marginTop: 14 },
  notice: { borderLeftWidth: 3, backgroundColor: "rgba(25,200,245,0.07)", padding: 10, borderRadius: 8, marginTop: 12 },
  input: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: "rgba(220,235,250,0.2)", backgroundColor: C.deep, color: C.white, paddingHorizontal: 12, marginTop: 10, fontSize: 16 },
  button: { minHeight: 48, borderRadius: 10, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", marginTop: 10, paddingHorizontal: 14 },
  buttonSecondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: "rgba(220,235,250,0.3)" },
  buttonText: { color: C.white, fontWeight: "700", fontSize: 15 },
  cameraBox: { height: 280, marginTop: 10, borderRadius: 10, overflow: "hidden" },
});
