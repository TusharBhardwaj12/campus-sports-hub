import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Card, EmptyState, ErrorState, fmtDateTime, Header, Loading, SearchBar, useUI } from "@/src/ui";

export default function Audit() {
  const { colors: c } = useTheme();
  const s = useUI();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["audit", term], queryFn: () => api(`/admin/audit-logs?q=${encodeURIComponent(term)}&limit=100`) });
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Audit log" />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <SearchBar testID="audit-search" value={q} onChangeText={setQ} placeholder="Action, user, description" />
      </View>
      {r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : (
        <FlatList
          data={r.data}
          keyExtractor={(a: any) => a.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { r.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState title="No log entries." />}
          renderItem={({ item: a }: any) => (
            <Card style={{ gap: 2, padding: spacing.md }}>
              <Text style={{ fontWeight: "800", color: a.action.startsWith("MANUAL") ? c.warning : c.onSurface, fontSize: 13 }}>{a.action}</Text>
              <Text style={s.body}>{a.description}</Text>
              <Text style={s.muted}>{a.user_name} ({a.role}) · {fmtDateTime(a.created_at)}</Text>
            </Card>
          )}
        />
      )}
    </View>
  );
}
