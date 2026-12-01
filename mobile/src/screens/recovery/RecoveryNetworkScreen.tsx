/**
 * Recovery network settings on the phone.
 *
 *  - "Protect this phone": if this phone is a verified, protected device, it advertises its
 *    rotating beacon (the owner turns protection on from the recovery centre).
 *  - "Help find lost devices": explicit, revocable participation in scanning, with the current
 *    consent text shown verbatim from the server and its version echoed back.
 *  - An honest capability report: what this phone and OS actually allow.
 */
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { mobileEnrollmentApi } from "../../api/enrollment";
import { recoveryNetworkApi, type ConsentText } from "../../api/recoveryNetwork";
import { loadInstallation, type InstallationRecord } from "../../services/installationIdentity";
import type { CapabilityReport, Level } from "../../services/recoveryNetwork/capabilities";
import { loadScanner, type StoredScanner } from "../../services/recoveryNetwork/secureStorage";
import {
  platformCapabilities, recoveryNetwork, registerRecoveryNetworkTask, requestRecoveryPermissions, setRecoveryNetworkUser, unregisterRecoveryNetworkTask,
} from "../../services/recoveryNetwork/runtime";

const C = { navy: "#071A35", deep: "#041329", panel: "#0B2344", blue: "#0866E8", cyan: "#19C8F5", ice: "#DCEBFA", white: "#FFFFFF", ok: "#16B879", warn: "#E5A52B", danger: "#E53945", muted: "#8EA8C5" };

const LEVEL_TEXT: Record<Level, string> = {
  supported: "Available",
  foreground_only: "Only while the app is open",
  restricted_by_platform: "Limited by the operating system",
  permission_required: "Permission needed",
  bluetooth_off: "Bluetooth is off",
  unsupported: "Not available on this phone",
};

export default function RecoveryNetworkScreen() {
  const user = useSelector((state: RootState) => (state as any).auth?.user);
  const [record, setRecord] = useState<InstallationRecord | null>(null);
  const [device, setDevice] = useState<{ deviceId: string; ownershipVerificationStatus?: string; deviceName?: string; model?: string } | null>(null);
  const [consent, setConsent] = useState<ConsentText | null>(null);
  const [caps, setCaps] = useState<CapabilityReport | null>(null);
  const [scanner, setScanner] = useState<StoredScanner | null>(null);
  const [advertising, setAdvertising] = useState<"unknown" | "advertising" | "stopped" | "unsupported">("unknown");
  const [agreed, setAgreed] = useState(false);
  const [background, setBackground] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "warn" | "danger"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!user?.id) return;
    setRecoveryNetworkUser(user.id);
    const installation = await loadInstallation(user.id);
    setRecord(installation);
    setScanner(await loadScanner());
    setCaps(await platformCapabilities());
    try { setConsent(await recoveryNetworkApi.consent()); } catch { /* shown when acting */ }
    if (installation) {
      try {
        const status = await mobileEnrollmentApi.status(installation.installationId);
        setDevice(status?.device ?? null);
        if (status?.device?.deviceId) setAdvertising(await recoveryNetwork.reconcileBeacon(status.device.deviceId) === "active" ? "advertising" : "stopped");
      } catch { /* offline: keep last state */ }
    }
  }, [user?.id]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") { void refresh(); void recoveryNetwork.drainBackground().then(() => recoveryNetwork.flush()).catch(() => undefined); }
    });
    return () => sub.remove();
  }, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage(null);
    try { await action(); await refresh(); }
    catch (e: any) { setMessage({ tone: "danger", text: e?.response?.data?.message || e?.response?.data?.error || e?.message || "Something went wrong. Nothing was changed." }); }
    finally { setBusy(false); }
  }

  const protectThisPhone = () => run(async () => {
    if (!device?.deviceId) throw new Error("Link this phone to one of your devices during enrollment first.");
    await requestRecoveryPermissions("advertise", false);
    const result = await recoveryNetwork.startAdvertising(device.deviceId);
    if (result.state === "unsupported") setMessage({ tone: "warn", text: "This phone cannot advertise a recovery beacon. It can still share its own location with you if you allow it." });
    else setMessage({ tone: "info", text: "This phone is advertising its rotating recovery beacon." });
  });

  const join = () => run(async () => {
    if (!consent) throw new Error("The participation terms could not be loaded. Check your connection.");
    await requestRecoveryPermissions("scan", background);
    const joined = await recoveryNetwork.joinScanning({ consentVersionShown: consent.consentVersion, backgroundScanning: background, userId: user.id });
    if (joined.background) await registerRecoveryNetworkTask();
    setAgreed(false);
    setMessage({ tone: "info", text: joined.background ? "Thank you. This phone now helps find lost devices, including in the background where your phone allows it." : "Thank you. This phone helps find lost devices while the app is open." });
  });

  const leave = () => run(async () => {
    const result = await recoveryNetwork.leaveScanning();
    await unregisterRecoveryNetworkTask();
    setMessage({ tone: result.serverConfirmed ? "info" : "warn", text: result.serverConfirmed ? "This phone no longer participates. Queued detections were deleted." : "This phone stopped participating and deleted queued detections. SIMTRACE will be told the next time you are online." });
  });

  if (!user?.id) return <View style={styles.center}><Text style={styles.body}>Sign in to manage the recovery network.</Text></View>;
  if (!caps) return <View style={styles.center}><ActivityIndicator color={C.cyan} /></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>RECOVERY NETWORK</Text>
      <Text style={styles.title}>Protect and help recover</Text>
      <Text style={styles.body}>SIMTRACE phones can detect the rotating Bluetooth beacon of a device reported lost or stolen. Detection depends on people nearby, Bluetooth and your phone's operating system. It is never guaranteed.</Text>

      {message && <View style={[styles.notice, { borderLeftColor: message.tone === "danger" ? C.danger : message.tone === "warn" ? C.warn : C.cyan }]}><Text style={styles.body}>{message.text}</Text></View>}
      {!record && <View style={[styles.notice, { borderLeftColor: C.warn }]}><Text style={styles.body}>Enroll this phone first (Settings → Device enrollment). The recovery network needs this phone's secure installation key.</Text></View>}

      <View style={styles.card}>
        <Text style={styles.h2}>What this phone can do</Text>
        <Row label="Advertise its recovery beacon" level={caps.advertise} />
        <Row label="Detect beacons while the app is open" level={caps.scanForeground} />
        <Row label="Detect beacons in the background" level={caps.scanBackground} />
        <Row label="Attach this phone's location to detections" level={caps.attachLocation} />
        {caps.notes.map((note) => <Text key={note} style={styles.small}>• {note}</Text>)}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Protect this phone</Text>
        {!device ? <Text style={styles.small}>This phone is not linked to one of your registered devices.</Text>
          : device.ownershipVerificationStatus !== "verified" ? <Text style={styles.small}>Verify ownership of {device.deviceName || device.model || "this device"} before it can be protected.</Text>
          : <>
            <Text style={styles.body}>{advertising === "advertising" ? "Advertising a rotating beacon. It contains no IMEI, phone number, SIM or account identifier, and it resolves to you only while this phone has an active lost or stolen report." : "Turn on recovery protection for this device in the SIMTRACE recovery centre (simtrace.site → Recovery centre), then start the beacon here."}</Text>
            {advertising !== "advertising" && <Button label="Start recovery beacon" onPress={protectThisPhone} disabled={busy || !record} />}
          </>}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Help find lost devices</Text>
        {scanner ? <>
          <Text style={styles.body}>This phone participates{scanner.backgroundScanning ? " (background where allowed)" : " while the app is open"}. Consent version {scanner.consentVersion}.</Text>
          <Text style={styles.small}>You are never told whether a detection matched a lost device, and owners never learn who you are.</Text>
          <Button label="Stop participating" secondary onPress={leave} disabled={busy} />
        </> : <>
          {(consent?.scanning ?? []).map((line) => <Text key={line} style={styles.small}>• {line}</Text>)}
          <View style={styles.switchRow}><Text style={[styles.body, { flex: 1 }]}>Also scan in the background (uses more battery; limited on many phones)</Text><Switch value={background} onValueChange={setBackground} disabled={caps.scanBackground === "unsupported"} /></View>
          <View style={styles.switchRow}><Text style={[styles.body, { flex: 1 }]}>I have read and agree{consent ? ` (version ${consent.consentVersion})` : ""}</Text><Switch value={agreed} onValueChange={setAgreed} accessibilityLabel="Agree to participation terms" /></View>
          <Button label="Join the recovery network" onPress={join} disabled={busy || !agreed || !record || !consent || caps.scanForeground === "unsupported"} />
        </>}
      </View>
      {busy && <ActivityIndicator style={{ marginTop: 16 }} color={C.cyan} />}
    </ScrollView>
  );
}

function Row({ label, level }: { label: string; level: Level }) {
  const color = level === "supported" ? C.ok : level === "unsupported" ? C.danger : C.warn;
  return <View style={styles.row}><Text style={[styles.body, { flex: 1 }]}>{label}</Text><Text style={[styles.badge, { color }]}>{LEVEL_TEXT[level]}</Text></View>;
}

function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" style={[styles.button, secondary && styles.buttonSecondary, disabled && { opacity: 0.5 }]} onPress={onPress} disabled={disabled}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>;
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
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 8 },
  badge: { fontSize: 12, fontWeight: "700" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  button: { minHeight: 48, borderRadius: 10, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", marginTop: 12, paddingHorizontal: 14 },
  buttonSecondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: "rgba(220,235,250,0.3)" },
  buttonText: { color: C.white, fontWeight: "700", fontSize: 15 },
});
