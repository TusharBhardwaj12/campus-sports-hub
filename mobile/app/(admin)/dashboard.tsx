import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { useAuth } from "@/src/auth";
import { spacing, useTheme } from "@/src/theme";
import { BarChart, Card, ErrorState, HBarList, IconButton, Loading, StatCard, useUI } from "@/src/ui";

function ChartCard({ title, children, testID }: { title: string; children: React.ReactNode; testID: string }) {
  const s = useUI();
  return (
    <Card testID={testID} style={{ gap: spacing.md }}>
      <Text style={s.h3}>{title}</Text>
      {children}
    </Card>
  );
}

export default function AdminDashboard() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const d = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => api("/admin/dashboard"), refetchInterval: 30000 });
  const a = useQuery({ queryKey: ["admin-analytics"], queryFn: () => api("/admin/analytics?days=7") });
  const refetch = () => { d.refetch(); a.refetch(); };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={s.muted}>Admin · {user ? user.name : ""}</Text>
          <Text style={s.h1}>Dashboard</Text>
        </View>
        <IconButton testID="admin-search-button" label="Search" icon="search" onPress={() => router.push("/admin/search")} />
      </View>
      {d.isLoading ? <Loading /> : d.isError ? <ErrorState message={errMsg(d.error)} onRetry={refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.lg, paddingBottom: spacing.xl }} refreshControl={<RefreshControl refreshing={d.isRefetching} onRefresh={refetch} tintColor={c.brandPrimary} />}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            <StatCard testID="admin-stat-total" label="Total Equipment" value={d.data.total_equipment} icon="cube" tone="brand" />
            <StatCard testID="admin-stat-available" label="Available" value={d.data.available} icon="checkmark-circle" tone="success" />
            <StatCard testID="admin-stat-issued" label="Issued" value={d.data.issued} icon="arrow-up-circle" tone="info" />
            <StatCard testID="admin-stat-overdue" label="Overdue" value={d.data.overdue} icon="warning" tone="error" />
            <StatCard testID="admin-stat-damaged" label="Damaged" value={d.data.damaged} icon="construct" tone="warning" />
            <StatCard testID="admin-stat-bookings" label="Today's Bookings" value={d.data.todays_bookings} icon="calendar" tone="info" onPress={() => router.push("/admin/bookings")} />
            <StatCard testID="admin-stat-students" label="Active Students (7d)" value={d.data.active_students} icon="people" tone="neutral" onPress={() => router.push("/(admin)/people")} />
            <StatCard testID="admin-stat-fines" label="Outstanding Fines" value={`₹${d.data.outstanding_fines}`} icon="cash" tone="warning" onPress={() => router.push("/admin/fines")} />
          </View>
          {a.isLoading ? <Loading label="Loading analytics…" /> : a.isError ? <ErrorState message={errMsg(a.error)} onRetry={a.refetch} /> : (
            <>
              <ChartCard testID="chart-daily-trend" title="Daily issue / return (7 days)">
                <BarChart testID="chart-daily" data={a.data.daily_trend} series={[{ key: "issued", label: "Issued" }, { key: "returned", label: "Returned" }]} />
              </ChartCard>
              <ChartCard testID="chart-utilization" title="Equipment utilization (now)">
                <HBarList data={a.data.equipment_utilization} suffix="%" />
              </ChartCard>
              <ChartCard testID="chart-most-borrowed" title="Most borrowed">
                <HBarList data={a.data.most_borrowed} />
              </ChartCard>
              <ChartCard testID="chart-overdue" title="Overdue / late returns trend">
                <BarChart data={a.data.overdue_trend} />
              </ChartCard>
              <ChartCard testID="chart-fines" title="Fine collection (₹)">
                <BarChart data={a.data.fine_collection} suffix="" />
              </ChartCard>
              <ChartCard testID="chart-facility" title="Facility booking utilization (7 days)">
                <HBarList data={a.data.facility_utilization} suffix="%" />
              </ChartCard>
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}
