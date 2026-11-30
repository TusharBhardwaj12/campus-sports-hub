import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, apiUpload, errMsg } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { Button, Card, ErrorState, Field, fmtDate, fmtDateTime, fmtSlot, Header, Ionicons, KV, Loading, Sheet, StatusBadge, useNow, useToast, useUI } from "@/src/ui";

const CONDITIONS = [
  { k: "GOOD", l: "Good" },
  { k: "MINOR_DAMAGE", l: "Minor Damage" },
  { k: "DAMAGED", l: "Damaged" },
  { k: "LOST", l: "Lost" },
];

export default function Verify() {
  const { payload, token_id, manual } = useLocalSearchParams<{ payload?: string; token_id?: string; manual?: string }>();
  const isManual = manual === "1";
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();
  const [condition, setCondition] = useState("GOOD");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [permBlocked, setPermBlocked] = useState(false);
  const [result, setResult] = useState<any>(null);

  const v = useQuery({
    queryKey: ["validate", payload, token_id],
    queryFn: () => (payload ? api("/tokens/validate", { method: "POST", body: { payload } }) : api(`/tokens/${token_id}/validate`, { method: "POST" })),
    retry: false,
    gcTime: 0,
  });
  const issue = useMutation({
    mutationFn: () => api("/loans/issue", { method: "POST", body: payload ? { payload, manual: isManual } : { token_id, manual: true } }),
    onSuccess: (loan) => { qc.invalidateQueries(); setResult({ kind: "ISSUE", loan }); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const ret = useMutation({
    mutationFn: async () => {
      let photo_path: string | null = null;
      if (photo) {
        try {
          photo_path = (await apiUpload<{ path: string }>("/uploads/return-photo", { uri: photo.uri, mimeType: photo.mimeType ?? "image/jpeg", name: photo.fileName ?? "return.jpg" })).path;
        } catch (e) {
          toast(errMsg(e), "error");
        }
      }
      return api(`/loans/${v.data.loan.id}/return`, { method: "POST", body: { condition, notes, photo_path, manual: isManual } });
    },
    onSuccess: (r) => { qc.invalidateQueries(); setResult({ kind: "RETURN", ...r }); },
    onError: (e) => toast(errMsg(e), "error"),
  });

  const pick = async (camera: boolean) => {
    const current = camera ? await ImagePicker.getCameraPermissionsAsync() : await ImagePicker.getMediaLibraryPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) {
      const r = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      granted = r.granted;
      if (!granted && !r.canAskAgain) setPermBlocked(true);
    } else if (!granted) setPermBlocked(true);
    if (!granted) return;
    setPhotoSheet(false);
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.5, mediaTypes: ["images"] })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.5, mediaTypes: ["images"] });
    if (!res.canceled) setPhoto(res.assets[0]);
  };

  const d = v.data;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(staff)/scan"));

  if (result) {
    const isIssue = result.kind === "ISSUE";
    return (
      <View style={{ flex: 1, backgroundColor: c.surface, padding: spacing.xl, paddingTop: insets.top + spacing.xxl, gap: spacing.lg }} testID="verify-result">
        <View style={{ alignItems: "center", gap: spacing.sm }}>
          <Ionicons name="checkmark-circle" size={88} color={c.success} />
          <Text testID="verify-result-title" style={s.h1}>{isIssue ? "Equipment ISSUED" : "Return recorded"}</Text>
        </View>
        <Card style={{ paddingVertical: spacing.sm }}>
          {isIssue ? (
            <>
              <KV k="Loan" v={result.loan.code} />
              <KV k="Equipment" v={`${result.loan.equipment_name} ×${result.loan.quantity}`} />
              <KV k="Student" v={result.loan.student_name} />
              <KV k="Due" v={fmtDateTime(result.loan.due_at)} strong />
            </>
          ) : (
            <>
              <KV k="Equipment" v={`${result.loan.equipment_name} ×${result.loan.quantity}`} />
              <KV k="Condition" v={result.loan.return_condition.replace("_", " ")} />
              <KV k="Late by" v={`${result.late_minutes ?? result.loan.late_minutes ?? 0} min`} />
              <KV testID="verify-result-fine" k="Fine" v={`₹${result.fine_total}`} strong />
              {result.fines.map((f: any, i: number) => <KV key={i} k={f.type} v={`₹${f.amount} · ${f.reason}`} />)}
            </>
          )}
        </Card>
        <Button testID="verify-scan-next-button" title="Scan next" icon="qr-code" onPress={back} />
        <Button testID="verify-done-button" title="Back to dashboard" variant="outline" onPress={() => router.replace("/(staff)/dashboard")} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title={d?.mode === "RETURN" ? "Return equipment" : "Verify token"} subtitle={isManual ? "Manual override" : "QR scan"} />
      {v.isLoading ? <Loading label="Validating token…" /> : v.isError ? (
        <View style={{ flex: 1, justifyContent: "center", padding: spacing.lg }} testID="verify-error">
          <ErrorState message={errMsg(v.error)} />
          <Button title="Scan again" onPress={back} testID="verify-scan-again-button" />
        </View>
      ) : (
        <>
          <KeyboardAwareScrollView bottomOffset={120} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.lg, paddingBottom: spacing.xl }}>
            <View testID="verify-banner" style={{ backgroundColor: d.valid ? c.successSoft : c.errorSoft, borderRadius: radius.lg, padding: spacing.lg, flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
              <Ionicons name={d.valid ? "shield-checkmark" : "close-circle"} size={32} color={d.valid ? c.success : c.error} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "800", fontSize: 18, color: d.valid ? c.success : c.error }}>{d.valid ? (d.mode === "ISSUE" ? "Valid token — ready to issue" : "Issued token — ready to return") : "Invalid token"}</Text>
                {d.message ? <Text testID="verify-message" style={{ color: c.error, fontWeight: "600" }}>{d.message}</Text> : null}
              </View>
            </View>
            <Card style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
              <Image source={{ uri: d.student.avatar }} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.surfaceTertiary }} />
              <View style={{ flex: 1 }}>
                <Text testID="verify-student-name" style={s.h2}>{d.student.name}</Text>
                <Text testID="verify-student-id" style={s.muted}>{d.student.student_id} · {d.student.department}</Text>
              </View>
            </Card>
            {d.outstanding_fine > 0 ? (
              <View style={{ backgroundColor: c.warningSoft, padding: spacing.md, borderRadius: radius.md }}>
                <Text testID="verify-outstanding-fine" style={{ color: c.warning, fontWeight: "700" }}>Student has an unresolved fine: ₹{d.outstanding_fine}</Text>
              </View>
            ) : null}
            <Card style={{ paddingVertical: spacing.sm }}>
              <KV testID="verify-equipment" k="Equipment" v={d.token.equipment_name} strong />
              <KV testID="verify-quantity" k="Quantity" v={String(d.token.quantity)} />
              <KV k="Reservation" v={d.token.reservation_code} />
              <KV k="Reservation time" v={`${fmtDate(d.token.date)}, ${fmtSlot(d.token.slot)}`} />
              <KV k="Token status" v={<StatusBadge testID="verify-token-status" status={d.token.status} />} />
              {d.mode === "RETURN" && d.loan ? (
                <>
                  <KV k="Issue time" v={fmtDateTime(d.loan.issued_at)} />
                  <KV k="Due time" v={fmtDateTime(d.loan.due_at)} strong />
                  <KV k="Current time" v={new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })} />
                </>
              ) : null}
            </Card>

            {d.mode === "RETURN" ? (
              <View style={{ gap: spacing.md }}>
                <Text style={s.h3}>Return condition</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                  {CONDITIONS.map((o) => {
                    const sel = condition === o.k;
                    const danger = o.k === "DAMAGED" || o.k === "LOST";
                    return (
                      <Pressable key={o.k} testID={`return-condition-${o.k.toLowerCase()}`} onPress={() => setCondition(o.k)} style={{ width: "48%", minHeight: 52, borderRadius: radius.md, borderWidth: 2, borderColor: sel ? (danger ? c.error : c.brandPrimary) : c.border, backgroundColor: sel ? (danger ? c.errorSoft : c.brandTertiary) : c.surfaceSecondary, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontWeight: "700", color: c.onSurface }}>{o.l}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Field testID="return-notes-input" label="Condition notes" value={notes} onChangeText={setNotes} multiline placeholder="e.g. grip worn, small crack near handle" />
                {photo ? (
                  <View style={{ gap: spacing.sm }}>
                    <Image source={{ uri: photo.uri }} style={{ width: "100%", height: 180, borderRadius: radius.md }} contentFit="cover" />
                    <Button testID="return-photo-remove" title="Remove photo" variant="ghost" onPress={() => setPhoto(null)} />
                  </View>
                ) : (
                  <Button testID="return-photo-button" title="Add equipment photo (optional)" icon="camera-outline" variant="outline" onPress={() => setPhotoSheet(true)} />
                )}
              </View>
            ) : null}
          </KeyboardAwareScrollView>
          <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border }}>
            {d.mode === "ISSUE" ? (
              <Button testID="confirm-issue-button" title="CONFIRM ISSUE" icon="checkmark-done" loading={issue.isPending} onPress={() => issue.mutate()} />
            ) : d.mode === "RETURN" ? (
              <Button testID="confirm-return-button" title="CONFIRM RETURN" icon="checkmark-done" loading={ret.isPending} onPress={() => ret.mutate()} />
            ) : (
              <Button testID="verify-back-button" title="Scan another token" variant="outline" onPress={back} />
            )}
          </View>
        </>
      )}
      <Sheet testID="photo-source-sheet" visible={photoSheet} onClose={() => { setPhotoSheet(false); setPermBlocked(false); }} title="Equipment photo">
        <View style={{ gap: spacing.sm }}>
          <Text style={s.body}>A photo helps document the equipment condition at return.</Text>
          {permBlocked ? (
            <>
              <Text style={{ color: c.error, fontWeight: "600" }}>Permission is blocked. Enable it in Settings to attach a photo.</Text>
              <Button testID="photo-open-settings" title="Open Settings" icon="settings-outline" onPress={() => Linking.openSettings()} />
            </>
          ) : null}
          <Button testID="photo-take-button" title="Take photo" icon="camera" onPress={() => pick(true)} />
          <Button testID="photo-library-button" title="Choose from library" icon="images-outline" variant="outline" onPress={() => pick(false)} />
        </View>
      </Sheet>
    </View>
  );
}
