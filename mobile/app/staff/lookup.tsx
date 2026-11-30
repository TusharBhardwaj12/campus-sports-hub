import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, EmptyState, ErrorState, fmtDate, fmtDateTime, fmtSlot, Header, Loading, SearchBar, StatusBadge, useUI } from "@/src/ui";

export default function Lookup() {
  const { colors: c } = useTheme();
  const s = useUI();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["lookup", term], queryFn: () => api(`/staff/lookup?q=${encodeURIComponent(term)}`), enabled: term.length >= 2 });

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Manual Student Lookup" subtitle="Offline fallback · logged as manual override" />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
        <SearchBar testID="lookup-search-input" value={q} onChangeText={setQ} placeholder="Student ID, name or Reservation ID" />
      </View>
      {term.length < 2 ? <EmptyState icon="search" title="Search for a student" message="Use Student ID (e.g. CS21B001), name, or reservation ID (RES-…)." /> :
        r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : r.data.length === 0 ? <EmptyState title="No students found." /> : (
          <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.lg, paddingBottom: spacing.xl }}>
            {r.data.map((m: any) => (
              <Card key={m.student.id} testID={`lookup-student-${m.student.student_id}`} style={{ gap: spacing.md }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View>
                    <Text style={s.h3}>{m.student.name}</Text>
                    <Text style={s.muted}>{m.student.student_id} · {m.student.department}</Text>
                  </View>
                  <StatusBadge status={m.student.status} />
                </View>
                {m.outstanding_fine > 0 ? <Text style={{ color: c.warning, fontWeight: "700" }}>Unresolved fine: ₹{m.outstanding_fine}</Text> : null}
                <Text style={s.label}>Reservations to issue</Text>
                {m.reservations.length === 0 ? <Text style={s.muted}>None</Text> : m.reservations.map((x: any) => (
                  <View key={x.id} style={{ gap: 6 }}>
                    <Text style={s.body}>{x.equipment_name} ×{x.quantity} · {x.code} · {fmtDate(x.date)} {fmtSlot(x.slot)}</Text>
                    <Button testID={`lookup-issue-${x.code}`} title="Verify & issue manually" variant="secondary" disabled={!x.token_id} onPress={() => router.push({ pathname: "/staff/verify", params: { token_id: x.token_id, manual: "1" } })} style={{ minHeight: 44 }} />
                  </View>
                ))}
                <Text style={s.label}>Active loans to return</Text>
                {m.loans.length === 0 ? <Text style={s.muted}>None</Text> : m.loans.map((l: any) => (
                  <View key={l.id} style={{ gap: 6 }}>
                    <Text style={s.body}>{l.equipment_name} ×{l.quantity} · due {fmtDateTime(l.due_at)}</Text>
                    <Button testID={`lookup-return-${l.code}`} title="Verify & return manually" variant="outline" onPress={() => router.push({ pathname: "/staff/verify", params: { token_id: l.token_id, manual: "1" } })} style={{ minHeight: 44 }} />
                  </View>
                ))}
              </Card>
            ))}
          </ScrollView>
        )}
    </View>
  );
}
