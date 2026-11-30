import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, ChipRow, countdown, EmptyState, ErrorState, fmtDateTime, Loading, SearchBar, StatusBadge, useNow, useUI } from "@/src/ui";

export default function ActiveLoans() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [status, setStatus] = useState("ACTIVE,OVERDUE");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["staff-loans", status, term], queryFn: () => api(`/loans?status=${status}&q=${encodeURIComponent(term)}`), refetchInterval: 30000 });

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md, backgroundColor: c.surface }}>
        <Text style={s.h1}>Active Loans</Text>
        <SearchBar testID="staff-loans-search" value={q} onChangeText={setQ} placeholder="Student, ID, equipment, loan…" />
      </View>
      <ChipRow testIDPrefix="staff-loans-filter" value={status} onChange={setStatus} options={[{ label: "All active", value: "ACTIVE,OVERDUE" }, { label: "Overdue", value: "OVERDUE" }, { label: "On time", value: "ACTIVE" }, { label: "Returned", value: "RETURNED" }]} />
      {r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : (
        <FlatList
          testID="staff-loans-list"
          data={r.data.items}
          keyExtractor={(l: any) => l.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { r.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="time-outline" title="No active loans." />}
          renderItem={({ item: l }: any) => {
            const cd = countdown(l.due_at, now);
            const open = l.status !== "RETURNED";
            return (
              <Card testID={`staff-loan-${l.code}`} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={s.h3}>{l.equipment_name} ×{l.quantity}</Text>
                  <StatusBadge status={open && cd.overdue ? "OVERDUE" : l.status} />
                </View>
                <Text style={s.body}>{l.student_name} · {l.student_code}</Text>
                <Text style={s.muted}>Issued {fmtDateTime(l.issued_at)} · Due {fmtDateTime(l.due_at)}{l.manual_override ? " · Manual" : ""}</Text>
                {open ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                    <Text style={{ fontWeight: "800", color: cd.overdue ? c.error : c.onSurface, fontVariant: ["tabular-nums"] }}>{cd.overdue ? `Overdue ${cd.text}` : `${cd.text} left`}</Text>
                    <Button testID={`staff-loan-return-${l.code}`} title="Return" variant="secondary" style={{ minHeight: 40 }} onPress={() => router.push({ pathname: "/staff/verify", params: { token_id: l.token_id, manual: "1" } })} />
                  </View>
                ) : <Text style={s.muted}>Returned {fmtDateTime(l.returned_at)} · {l.return_condition} · Fine ₹{l.fine_total ?? 0}</Text>}
              </Card>
            );
          }}
        />
      )}
    </View>
  );
}
