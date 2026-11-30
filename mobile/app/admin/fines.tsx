import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FlatList, Linking, RefreshControl, Text, View } from "react-native";

import { api, errMsg, fileUrl } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, ChipRow, EmptyState, ErrorState, fmtDateTime, Header, IconButton, Loading, SearchBar, StatusBadge, useToast, useUI } from "@/src/ui";

export default function AdminFines() {
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState("PENDING");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["admin-fines", status, term], queryFn: () => api(`/fines?status=${status}&q=${encodeURIComponent(term)}`) });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pay" | "waive" }) => api(`/fines/${id}/${action}`, { method: "POST", body: { note: "" } }),
    onSuccess: (_, v) => { qc.invalidateQueries(); toast(v.action === "pay" ? "Marked paid" : "Fine waived", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const total = (r.data ?? []).reduce((a: number, f: any) => a + f.amount, 0);
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Fines" subtitle={r.data ? `${r.data.length} fines · ₹${total}` : undefined} right={<IconButton testID="fines-export-button" label="Export" icon="download-outline" onPress={() => Linking.openURL(fileUrl("/admin/reports/fines.csv"))} />} />
      <View style={{ paddingHorizontal: spacing.lg }}>
        <SearchBar testID="admin-fines-search" value={q} onChangeText={setQ} placeholder="Student name, ID or fine code" />
      </View>
      <ChipRow testIDPrefix="admin-fines-filter" value={status} onChange={setStatus} options={[{ label: "Pending", value: "PENDING" }, { label: "Disputed", value: "DISPUTED" }, { label: "Paid", value: "PAID" }, { label: "Waived", value: "WAIVED" }, { label: "All", value: "" }]} />
      {r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : (
        <FlatList
          testID="admin-fines-list"
          data={r.data}
          keyExtractor={(f: any) => f.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { r.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="cash-outline" title="No outstanding fines." />}
          renderItem={({ item: f }: any) => (
            <Card testID={`admin-fine-${f.code}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={s.h3}>₹{f.amount} · {f.type}</Text>
                <StatusBadge status={f.status} />
              </View>
              <Text style={s.body}>{f.student_name} · {f.student_code}</Text>
              <Text style={s.muted}>{f.equipment_name} — {f.reason} · {fmtDateTime(f.created_at)}</Text>
              {f.dispute_reason ? <Text style={{ color: c.warning }}>Dispute: {f.dispute_reason}</Text> : null}
              {f.status === "PENDING" || f.status === "DISPUTED" ? (
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button testID={`admin-fine-pay-${f.code}`} style={{ flex: 1, minHeight: 40 }} title="Mark paid" onPress={() => act.mutate({ id: f.id, action: "pay" })} />
                  <Button testID={`admin-fine-waive-${f.code}`} style={{ flex: 1, minHeight: 40 }} title="Waive" variant="outline" onPress={() => act.mutate({ id: f.id, action: "waive" })} />
                </View>
              ) : null}
            </Card>
          )}
        />
      )}
    </View>
  );
}
