import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, ErrorState, fmtDate, fmtDateTime, fmtSlot, Header, KV, Loading, SectionTitle, StatusBadge, useToast, useUI } from "@/src/ui";

export default function StudentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-student", id], queryFn: () => api(`/admin/students/${id}`) });
  const block = useMutation({
    mutationFn: (blocked: boolean) => api(`/admin/users/${id}/status`, { method: "POST", body: { blocked } }),
    onSuccess: (r) => { qc.invalidateQueries(); toast(r.status === "BLOCKED" ? "Student blocked" : "Student unblocked", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const d = q.data;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title={d?.student.name ?? "Student"} subtitle={d?.student.student_id} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xl }}>
          <Card style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
            <Image source={{ uri: d.student.avatar }} style={{ width: 56, height: 56, borderRadius: 28 }} />
            <View style={{ flex: 1 }}>
              <Text style={s.h3}>{d.student.name}</Text>
              <Text style={s.muted}>{d.student.email}</Text>
              <Text style={s.muted}>{d.student.department} · {d.student.phone}</Text>
            </View>
            <StatusBadge testID="student-detail-status" status={d.student.status} />
          </Card>
          <Card style={{ marginTop: spacing.md, paddingVertical: spacing.sm }}>
            <KV k="Outstanding fine" v={`₹${d.outstanding_fine}`} strong />
            <KV k="Active loans" v={String(d.loans.filter((l: any) => l.status !== "RETURNED").length)} />
            <KV k="Total loans" v={String(d.loans.length)} />
          </Card>
          <Button testID="student-block-toggle" style={{ marginTop: spacing.md }} title={d.student.status === "BLOCKED" ? "Unblock student" : "Block student"} variant={d.student.status === "BLOCKED" ? "primary" : "danger"} loading={block.isPending} onPress={() => block.mutate(d.student.status !== "BLOCKED")} />
          <SectionTitle title="Borrowing history" />
          <View style={{ gap: spacing.sm }}>
            {d.loans.length === 0 ? <Text style={s.muted}>No loans.</Text> : d.loans.map((l: any) => (
              <Card key={l.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={s.h3}>{l.equipment_name} ×{l.quantity}</Text>
                  <StatusBadge status={l.status} />
                </View>
                <Text style={s.muted}>Issued {fmtDateTime(l.issued_at)} · {l.returned_at ? `Returned ${fmtDateTime(l.returned_at)}` : `Due ${fmtDateTime(l.due_at)}`}</Text>
                {l.fine_total ? <Text style={{ color: c.warning, fontWeight: "700" }}>Fine ₹{l.fine_total}</Text> : null}
              </Card>
            ))}
          </View>
          <SectionTitle title="Fines" />
          <View style={{ gap: spacing.sm }}>
            {d.fines.length === 0 ? <Text style={s.muted}>No outstanding fines.</Text> : d.fines.map((f: any) => (
              <Card key={f.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.h3}>₹{f.amount} · {f.type}</Text>
                  <Text style={s.muted}>{f.equipment_name} — {f.reason}</Text>
                </View>
                <StatusBadge status={f.status} />
              </Card>
            ))}
          </View>
          <SectionTitle title="Facility bookings" />
          <View style={{ gap: spacing.sm }}>
            {d.bookings.length === 0 ? <Text style={s.muted}>No bookings.</Text> : d.bookings.slice(0, 10).map((b: any) => (
              <Card key={b.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={s.body}>{b.facility_name} · {fmtDate(b.date)} {fmtSlot(b.slot)}</Text>
                <StatusBadge status={b.status} />
              </Card>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
