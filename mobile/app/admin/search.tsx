import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Card, EmptyState, ErrorState, fmtDate, fmtSlot, Header, Loading, SearchBar, StatusBadge, useUI } from "@/src/ui";

export default function AdminSearch() {
  const { colors: c } = useTheme();
  const s = useUI();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["admin-search", term], queryFn: () => api(`/admin/search?q=${encodeURIComponent(term)}`), enabled: term.length > 0 });
  const d = r.data;
  const Section = ({ title, items, render }: { title: string; items: any[]; render: (x: any) => React.ReactNode }) =>
    items?.length ? (
      <View style={{ gap: spacing.sm }}>
        <Text style={s.label}>{title} ({items.length})</Text>
        {items.map(render)}
      </View>
    ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Search" />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <SearchBar testID="admin-search-input" value={q} onChangeText={setQ} placeholder="Students, equipment, loans, fines, bookings" />
      </View>
      {!term ? <EmptyState icon="search" title="Search everything" /> : r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.lg, paddingBottom: spacing.xl }}>
          <Section title="Students" items={d.students} render={(u) => (
            <Card key={u.id} testID={`search-student-${u.student_id}`} onPress={() => router.push(`/admin/student/${u.id}`)}><Text style={s.h3}>{u.name}</Text><Text style={s.muted}>{u.student_id} · {u.email}</Text></Card>
          )} />
          <Section title="Equipment" items={d.equipment} render={(e) => (
            <Card key={e.id} onPress={() => router.push(`/equipment/${e.id}`)}><Text style={s.h3}>{e.name}</Text><Text style={s.muted}>{e.available_quantity}/{e.quantity} · {e.location}</Text></Card>
          )} />
          <Section title="Transactions" items={d.transactions} render={(l) => (
            <Card key={l.id} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={s.body}>{l.code} · {l.equipment_name} · {l.student_name}</Text><StatusBadge status={l.status} /></Card>
          )} />
          <Section title="Fines" items={d.fines} render={(f) => (
            <Card key={f.id} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={s.body}>{f.code} · ₹{f.amount} · {f.student_name}</Text><StatusBadge status={f.status} /></Card>
          )} />
          <Section title="Bookings" items={d.bookings} render={(b) => (
            <Card key={b.id} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={s.body}>{b.facility_name} · {fmtDate(b.date)} {fmtSlot(b.slot)}</Text><StatusBadge status={b.status} /></Card>
          )} />
          {Object.values(d).every((x: any) => !x.length) ? <EmptyState title="No results." /> : null}
        </ScrollView>
      )}
    </View>
  );
}
