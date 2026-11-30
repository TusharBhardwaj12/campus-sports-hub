import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import {
  Button, Card, ChipRow, countdown, EmptyState, ErrorState, Field, fmtDateTime, Loading, SearchBar, Segmented, Sheet,
  StatusBadge, useNow, useToast, useUI,
} from "@/src/ui";

function ActiveLoan({ l, now }: { l: any; now: number }) {
  const { colors: c } = useTheme();
  const s = useUI();
  const cd = countdown(l.due_at, now);
  return (
    <Card testID={`loan-active-${l.code}`} onPress={() => router.push(`/token/${l.token_id}`)} style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={s.h3}>{l.equipment_name} ×{l.quantity}</Text>
        <StatusBadge status={cd.overdue ? "OVERDUE" : l.status} />
      </View>
      <Text style={s.muted}>Issued {fmtDateTime(l.issued_at)} · Due {fmtDateTime(l.due_at)}</Text>
      <View style={{ backgroundColor: cd.overdue ? c.errorSoft : c.brandTertiary, borderRadius: radius.md, padding: spacing.md, flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: cd.overdue ? c.error : c.onBrandTertiary, fontWeight: "700" }}>{cd.overdue ? "Overdue by" : "Time left"}</Text>
        <Text testID={`loan-countdown-${l.code}`} style={{ color: cd.overdue ? c.error : c.onBrandTertiary, fontWeight: "800", fontSize: 18, fontVariant: ["tabular-nums"] }}>{cd.text}</Text>
      </View>
    </Card>
  );
}

export default function MyFines() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();
  const [tab, setTab] = useState("ACTIVE");
  const [status, setStatus] = useState("");
  const [equip, setEquip] = useState("");
  const [range, setRange] = useState("");
  const [dispute, setDispute] = useState<any>(null);
  const [reason, setReason] = useState("");

  const summary = useQuery({ queryKey: ["fines-summary"], queryFn: () => api("/fines/summary") });
  const dateFrom = range ? new Date(Date.now() - Number(range) * 864e5).toISOString() : "";
  const loans = useQuery({
    queryKey: ["my-loans", tab, status, equip, dateFrom.slice(0, 10)],
    queryFn: () => api(`/loans?scope=${tab === "ACTIVE" ? "active" : "history"}&equipment=${encodeURIComponent(equip)}&date_from=${dateFrom}${status ? `&status=${status}` : ""}`),
  });
  const disputeM = useMutation({
    mutationFn: () => api(`/fines/${dispute.id}/dispute`, { method: "POST", body: { reason } }),
    onSuccess: () => { setDispute(null); setReason(""); qc.invalidateQueries(); toast("Dispute submitted", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const fineByLoan: Record<string, any[]> = {};
  (summary.data?.fines ?? []).forEach((f: any) => { (fineByLoan[f.loan_id] ||= []).push(f); });
  const sm = summary.data;

  const header = (
    <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
      {sm ? (
        <Card testID="no-dues-card" style={{ gap: spacing.md, backgroundColor: sm.outstanding > 0 ? c.warningSoft : c.successSoft, borderColor: "transparent" }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: c.onSurface, fontWeight: "700" }}>No-Dues Status</Text>
            <StatusBadge testID="no-dues-status" status={sm.no_dues_status} />
          </View>
          <Text testID="fines-outstanding-amount" style={{ fontSize: 34, fontWeight: "800", color: c.onSurface }}>₹{sm.outstanding}<Text style={{ fontSize: 14, color: c.muted }}> outstanding</Text></Text>
          <View style={{ flexDirection: "row", gap: spacing.lg }}>
            <Text style={s.muted}>Pending ₹{sm.pending}</Text>
            <Text style={s.muted}>Disputed ₹{sm.disputed}</Text>
            <Text style={s.muted}>Paid ₹{sm.paid}</Text>
            <Text style={s.muted}>Total ₹{sm.total}</Text>
          </View>
          {sm.outstanding > 0 ? <Text style={s.muted}>Pay at the sports office counter. Staff will mark it paid.</Text> : null}
        </Card>
      ) : null}
      {(sm?.fines ?? []).filter((f: any) => f.status === "PENDING" || f.status === "DISPUTED").map((f: any) => (
        <Card key={f.id} testID={`fine-${f.code}`} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={s.h3}>₹{f.amount} · {f.type}</Text>
            <StatusBadge status={f.status} />
          </View>
          <Text style={s.muted}>{f.equipment_name} — {f.reason}</Text>
          {f.status === "PENDING" ? <Button testID={`fine-dispute-${f.code}`} title="Dispute" variant="ghost" onPress={() => setDispute(f)} style={{ minHeight: 40, alignSelf: "flex-start", paddingHorizontal: 0 }} /> : null}
        </Card>
      ))}
      {sm && sm.outstanding === 0 && tab === "ACTIVE" ? <Text style={s.muted}>No outstanding fines.</Text> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.sm, backgroundColor: c.surface }}>
        <Text style={s.h1}>Loans & Fines</Text>
        <Segmented testIDPrefix="loans-tab" value={tab} onChange={(v) => { setTab(v); setStatus(""); }} options={[{ label: "ACTIVE", value: "ACTIVE" }, { label: "HISTORY", value: "HISTORY" }]} />
        {tab === "HISTORY" ? <SearchBar testID="loans-equipment-filter" value={equip} onChangeText={setEquip} placeholder="Filter by equipment" /> : null}
      </View>
      {tab === "HISTORY" ? (
        <View style={{ backgroundColor: c.surface }}>
          <ChipRow testIDPrefix="loans-range" value={range} onChange={setRange} options={[{ label: "All time", value: "" }, { label: "Last 7 days", value: "7" }, { label: "Last 30 days", value: "30" }]} />
        </View>
      ) : null}
      {loans.isLoading ? <Loading /> : loans.isError ? <ErrorState message={errMsg(loans.error)} onRetry={loans.refetch} /> : (
        <FlatList
          testID="loans-list"
          data={loans.data.items}
          keyExtractor={(l: any) => l.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={loans.isRefetching} onRefresh={() => { loans.refetch(); summary.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="basketball-outline" title={tab === "ACTIVE" ? "No active loans." : "No borrowing history yet."} />}
          renderItem={({ item: l }: any) => tab === "ACTIVE" ? <ActiveLoan l={l} now={now} /> : (
            <Card testID={`loan-history-${l.code}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={s.h3}>{l.equipment_name} ×{l.quantity}</Text>
                <StatusBadge status={l.return_condition ?? l.status} />
              </View>
              <Text style={s.muted}>Issued {fmtDateTime(l.issued_at)}</Text>
              <Text style={s.muted}>Returned {fmtDateTime(l.returned_at)}{l.late_minutes > 0 ? ` · ${Math.round(l.late_minutes)} min late` : ""}</Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
                <Text style={{ color: c.onSurface, fontWeight: "700" }}>Fine: ₹{l.fine_total ?? 0}</Text>
                {(fineByLoan[l.id] ?? []).map((f) => <StatusBadge key={f.id} status={f.status} label={`₹${f.amount} ${f.status}`} />)}
              </View>
            </Card>
          )}
        />
      )}
      <Sheet testID="dispute-sheet" visible={!!dispute} onClose={() => setDispute(null)} title="Dispute fine">
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
          <Text style={s.body}>₹{dispute?.amount} — {dispute?.reason}</Text>
          <Field testID="dispute-reason-input" label="Reason" value={reason} onChangeText={setReason} multiline placeholder="Explain why this fine is incorrect" />
          <Button testID="dispute-submit-button" title="Submit dispute" disabled={reason.trim().length < 3} loading={disputeM.isPending} onPress={() => disputeM.mutate()} />
        </KeyboardAwareScrollView>
      </Sheet>
    </View>
  );
}
