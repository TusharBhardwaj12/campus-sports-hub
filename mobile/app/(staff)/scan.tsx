import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { radius, spacing, useTheme } from "@/src/theme";
import { Button, Field, Ionicons, Loading, Sheet, useUI } from "@/src/ui";

export default function Scan() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const [perm, request] = useCameraPermissions();
  const [focused, setFocused] = useState(false);
  const [paste, setPaste] = useState(false);
  const [payload, setPayload] = useState("");
  const lock = useRef(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    lock.current = false;
    return () => setFocused(false);
  }, []));

  const open = (p: string) => {
    if (lock.current) return;
    lock.current = true;
    router.push({ pathname: "/staff/verify", params: { payload: p } });
  };

  const footer = (
    <View style={{ position: "absolute", left: spacing.lg, right: spacing.lg, bottom: spacing.lg, gap: spacing.sm }}>
      <Button testID="scan-manual-lookup-button" title="Manual Student Lookup" icon="search" variant="outline" onPress={() => router.push("/staff/lookup")} />
      <Button testID="scan-paste-token-button" title="Enter token code" icon="keypad-outline" variant="ghost" onPress={() => setPaste(true)} />
    </View>
  );

  let body: React.ReactNode;
  if (!perm) body = <Loading label="Initializing camera…" />;
  else if (!perm.granted) {
    body = (
      <View style={{ flex: 1, padding: spacing.xl, paddingBottom: 150, justifyContent: "center", alignItems: "center", gap: spacing.lg }} testID="camera-permission-view">
        <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="camera" size={38} color={c.onBrandTertiary} />
        </View>
        <Text style={[s.h2, { textAlign: "center" }]}>Camera access needed</Text>
        <Text style={[s.body, { textAlign: "center" }]}>
          The camera is used only to scan student QR borrowing tokens for issue and return. Nothing is recorded.
        </Text>
        {perm.canAskAgain ? (
          <Button testID="camera-allow-button" title={perm.status === "denied" ? "Try again" : "Allow camera"} icon="camera-outline" onPress={request} style={{ alignSelf: "stretch" }} />
        ) : (
          <Button testID="camera-open-settings-button" title="Open Settings" icon="settings-outline" onPress={() => Linking.openSettings()} style={{ alignSelf: "stretch" }} />
        )}
        <Text style={s.muted}>You can still use Manual Student Lookup below.</Text>
      </View>
    );
  } else {
    body = (
      <View style={{ flex: 1, backgroundColor: "#000000" }}>
        {focused ? (
          <CameraView testID="scanner-camera" style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => open(data)} />
        ) : null}
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 250, height: 250, borderRadius: radius.lg, borderWidth: 4, borderColor: "#10B981" }} />
          <Text style={{ color: "#FFFFFF", marginTop: spacing.lg, fontWeight: "700", fontSize: 16 }}>Align the student QR inside the frame</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, backgroundColor: c.surface }}>
        <Text style={s.h1}>Scan Token</Text>
        <Text style={s.muted}>Scan to issue or return equipment</Text>
      </View>
      <View style={{ flex: 1 }}>
        {body}
        {footer}
      </View>
      <Sheet testID="paste-token-sheet" visible={paste} onClose={() => setPaste(false)} title="Enter token code">
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
          <Text style={s.muted}>Use this if the camera cannot read the QR. Unable to scan QR? Try manual lookup.</Text>
          <Field testID="paste-token-input" value={payload} onChangeText={setPayload} placeholder="CSH1.…" autoCapitalize="none" autoCorrect={false} />
          <Button testID="paste-token-submit" title="Validate" disabled={payload.trim().length < 10} onPress={() => { setPaste(false); lock.current = false; open(payload.trim()); setPayload(""); }} />
        </KeyboardAwareScrollView>
      </Sheet>
    </View>
  );
}
