import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Brightness from "expo-brightness";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { Button, countdown, ErrorState, fmtDate, fmtDateTime, fmtSlot, fmtTime, IconButton, Ionicons, Loading, Sheet, useNow, useToast, useUI } from "@/src/ui";

const STATUS_COPY: Record<string, string> = {
  CREATED: "Not yet active — valid from the window below",
  ACTIVE: "Show this QR at the sports office",
  ISSUED: "Equipment issued — scan the same QR to return",
  RETURNED: "Returned. This token is closed.",
  EXPIRED: "This token has expired.",
  CANCELLED: "This reservation was cancelled.",
};

export default function TokenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const q = useQuery({ queryKey: ["token", id], queryFn: () => api(`/tokens/${id}`), refetchInterval: 5000 });
  const refresh = useMutation({
    mutationFn: () => api(`/tokens/${id}/refresh`, { method: "POST" }),
    onSuccess: (d) => { qc.setQueryData(["token", id], d); toast("QR refreshed", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/reservations/${q.data.reservation_id}/cancel`, { method: "POST" }),
    onSuccess: () => { setConfirmCancel(false); qc.invalidateQueries(); toast("Reservation cancelled", "info"); },
    onError: (e) => { setConfirmCancel(false); toast(errMsg(e), "error"); },
  });

  useEffect(() => {
    if (Platform.OS === "web") return;
    let prev: number | null = null;
    Brightness.getBrightnessAsync().then((b) => { prev = b; Brightness.setBrightnessAsync(1).catch(() => {}); }).catch(() => {});
    return () => { if (prev !== null) Brightness.setBrightnessAsync(prev).catch(() => {}); };
  }, []);

  const t = q.data;
  const status: string = t?.status;
  const loan = t?.loan;
  const expires = t && (status === "ACTIVE" || status === "CREATED") ? countdown(t.valid_until, now) : null;
  const due = loan && status === "ISSUED" ? countdown(loan.due_at, now) : null;
  const showQR = t?.qr_payload && (status === "ACTIVE" || status === "CREATED" || status === "ISSUED");
  const statusColor = status === "ACTIVE" ? c.brand : status === "CREATED" ? "#0D9488" : status === "ISSUED" ? c.warning : status === "RETURNED" ? c.brand : c.error;

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1220" }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <IconButton testID="token-back-button" label="Back" icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(student)/home"))} />
        <Text style={{ color: "#F9FAFB", fontSize: 16, fontWeight: "800", letterSpacing: 2 }}>BORROWING TOKEN</Text>
      </View>
      {q.isLoading ? <Loading label="Loading secure token…" /> : q.isError ? <ErrorState message={errMsg(q.error) || "Token generation failed. Please check connection."} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl, alignItems: "center", gap: spacing.lg }}>
          <View style={{ alignItems: "center", gap: 4 }}>
            {expires ? (
              <>
                <Text style={{ color: "#9CA3AF", fontSize: 13, fontWeight: "600" }}>Expires in</Text>
                <Text testID="token-expires-countdown" style={{ color: "#FFFFFF", fontSize: 40, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{expires.overdue ? "00:00" : expires.text}</Text>
              </>
            ) : due ? (
              <>
                <Text style={{ color: "#9CA3AF", fontSize: 13, fontWeight: "600" }}>{due.overdue ? "Overdue by" : "Return due in"}</Text>
                <Text testID="token-due-countdown" style={{ color: due.overdue ? "#F87171" : "#FFFFFF", fontSize: 40, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{due.text}</Text>
              </>
            ) : null}
          </View>

          <View testID="token-qr-card" style={{ backgroundColor: "#FFFFFF", borderRadius: radius.lg, padding: spacing.xl, alignItems: "center", width: "100%", maxWidth: 380 }}>
            {showQR ? (
              <QRCode value={t.qr_payload} size={260} color="#000000" backgroundColor="#FFFFFF" ecl="M" />
            ) : (
              <View style={{ width: 260, height: 260, alignItems: "center", justifyContent: "center", gap: 12 }}>
                <Ionicons name={status === "RETURNED" ? "checkmark-done-circle" : "close-circle"} size={80} color={status === "RETURNED" ? "#059669" : "#9CA3AF"} />
                <Text style={{ color: "#374151", fontWeight: "700", textAlign: "center" }}>QR no longer valid</Text>
              </View>
            )}
            <View testID="token-status" style={{ marginTop: spacing.lg, backgroundColor: statusColor, paddingHorizontal: 16, paddingVertical: 6, borderRadius: radius.pill }}>
              <Text style={{ color: "#FFFFFF", fontWeight: "800", letterSpacing: 1 }}>STATUS: {status}</Text>
            </View>
            <Text style={{ color: "#4B5563", textAlign: "center", marginTop: 8 }}>{STATUS_COPY[status]}</Text>
          </View>

          <View style={{ width: "100%", maxWidth: 380, gap: 6 }}>
            <Text testID="token-equipment" style={{ color: "#FFFFFF", fontSize: 26, fontWeight: "800" }}>{t.equipment_name} <Text style={{ color: "#34D399" }}>×{t.quantity}</Text></Text>
            <Text style={{ color: "#D1D5DB", fontSize: 15 }}>{t.student_name}</Text>
            <Text testID="token-reservation-code" style={{ color: "#D1D5DB", fontSize: 15 }}>Reservation #{t.reservation_code}</Text>
            <Text style={{ color: "#9CA3AF" }}>{fmtDate(t.date)} · {fmtSlot(t.slot)}</Text>
            <Text testID="token-valid-window" style={{ color: "#9CA3AF" }}>Valid {fmtTime(t.valid_from)} – {fmtTime(t.valid_until)}</Text>
            {loan ? <Text style={{ color: "#9CA3AF" }}>Issued {fmtDateTime(loan.issued_at)} · Due {fmtDateTime(loan.due_at)}</Text> : null}
            {loan?.returned_at ? <Text style={{ color: "#9CA3AF" }}>Returned {fmtDateTime(loan.returned_at)} · Fine ₹{loan.fine_total ?? 0}</Text> : null}
          </View>

          {(status === "ACTIVE" || status === "CREATED" || status === "ISSUED") ? (
            <View style={{ width: "100%", maxWidth: 380, flexDirection: "row", gap: spacing.md }}>
              <Button testID="token-refresh-button" style={{ flex: 1 }} title="Refresh" icon="refresh" variant="outline" loading={refresh.isPending} onPress={() => refresh.mutate()} />
              {status !== "ISSUED" ? <Button testID="token-cancel-button" style={{ flex: 1 }} title="Cancel Reservation" variant="danger" onPress={() => setConfirmCancel(true)} /> : null}
            </View>
          ) : null}
          <Text style={{ color: "#6B7280", fontSize: 12, textAlign: "center" }}>Secure single-use token · Non-transferable · Contains no personal data</Text>
        </ScrollView>
      )}
      <Sheet testID="token-cancel-sheet" visible={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel reservation?">
        <Text style={[s.body, { marginBottom: spacing.lg }]}>The equipment will be released for other students and this QR token will stop working.</Text>
        <View style={{ gap: spacing.sm }}>
          <Button testID="token-cancel-confirm-button" title="Yes, cancel" variant="danger" loading={cancel.isPending} onPress={() => cancel.mutate()} />
          <Button testID="token-cancel-keep-button" title="Keep reservation" variant="outline" onPress={() => setConfirmCancel(false)} />
        </View>
      </Sheet>
    </View>
  );
}
