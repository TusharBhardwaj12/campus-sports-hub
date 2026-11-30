import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Linking, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, EmptyState, ErrorState, fmtDateTime, IconButton, Loading, SectionTitle, StatCard, StatusBadge, useUI } from "@/src/ui";


export default function StaffDashboard() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["staff-dashboard"], queryFn: () => api("/staff/dashboard"), refetchInterval: 30000 });
  const d = q.data;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={s.muted}>Sports Office</Text>
          <Text testID="staff-greeting" style={s.h1} numberOfLines={1}>Hi, {user ? user.name.split(" ")[0] : ""}</Text>
        </View>
        <IconButton testID="staff-lookup-button" label="Manual lookup" icon="search" onPress={() => router.push("/staff/lookup")} />
        <IconButton testID="staff-notifications-button" label="Notifications" icon="notifications-outline" onPress={() => router.push("/notifications")} />
      </View>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xl }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}>
          <Button testID="staff-scan-cta" title="Scan QR Token" icon="qr-code" onPress={() => router.push("/(staff)/scan")} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.lg }}>
            <StatCard testID="stat-issued-today" label="Issued today" value={d.issued_today} icon="arrow-up-circle" tone="brand" />
            <StatCard testID="stat-returned-today" label="Returned today" value={d.returned_today} icon="arrow-down-circle" tone="success" />
            <StatCard testID="stat-overdue" label="Overdue" value={d.overdue} icon="warning" tone="error" onPress={() => router.push("/(staff)/loans")} />
            <StatCard testID="stat-damaged" label="Damaged units" value={d.damaged_units} icon="construct" tone="warning" />
            <StatCard testID="stat-pending-reservations" label="Pending reservations" value={d.pending_reservations} icon="hourglass" tone="info" />
            <StatCard testID="stat-active-loans" label="Total active loans" value={d.active_loans} icon="time" tone="neutral" onPress={() => router.push("/(staff)/loans")} />
          </View>
          <Button testID="staff-export-no-dues" style={{ marginTop: spacing.lg }} title="Export No-Dues Report (CSV)" icon="download-outline" variant="outline" onPress={() => Linking.openURL(fileUrl("/reports/no-dues.csv"))} />
          <SectionTitle title="Recent activity" />
          {d.recent.length === 0 ? <EmptyState title="No activity yet." /> : (
            <View style={{ gap: spacing.sm }}>
              {d.recent.map((l: any) => (
                <Card key={l.id} testID={`recent-loan-${l.code}`} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.h3}>{l.equipment_name} ×{l.quantity}</Text>
                    <Text style={s.muted}>{l.student_name} · {l.student_code}</Text>
                    <Text style={s.muted}>{l.status === "RETURNED" ? `Returned ${fmtDateTime(l.returned_at)}` : `Issued ${fmtDateTime(l.issued_at)}`}</Text>
                  </View>
                  <StatusBadge status={l.status} />
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}
