import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { EmptyState, ErrorState, Header, IconName, Ionicons, Loading, timeAgo, useUI } from "@/src/ui";

const ICON: Record<string, IconName> = {
  RESERVATION_CONFIRMED: "calendar", RESERVATION_CANCELLED: "close-circle", RESERVATION_EXPIRED: "hourglass",
  EQUIPMENT_ISSUED: "basketball", DUE_SOON: "alarm", OVERDUE: "warning", EQUIPMENT_RETURNED: "checkmark-done",
  FINE_GENERATED: "cash", FINE_PAID: "wallet", FINE_WAIVED: "gift", FACILITY_BOOKING_CONFIRMED: "tennisball",
  FACILITY_BOOKING_PENDING: "time", FACILITY_BOOKING_CANCELLED: "close-circle",
};

export default function Notifications() {
  const { colors: c } = useTheme();
  const s = useUI();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api("/notifications") });
  const readAll = useMutation({ mutationFn: () => api("/notifications/read-all", { method: "POST" }), onSuccess: () => qc.invalidateQueries() });
  const readOne = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: "POST" }), onSuccess: () => qc.invalidateQueries() });

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Notifications" subtitle={q.data ? `${q.data.unread} unread` : undefined}
        right={q.data?.unread ? (
          <Pressable testID="notifications-read-all" onPress={() => readAll.mutate()} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: c.brandPrimary, fontWeight: "700" }}>Mark all read</Text>
          </Pressable>
        ) : null} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <FlatList
          testID="notifications-list"
          data={q.data.items}
          keyExtractor={(n: any) => n.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="notifications-off-outline" title="You're all caught up." message="No notifications yet." />}
          renderItem={({ item: n }: any) => {
            const warn = n.type === "OVERDUE" || n.type === "FINE_GENERATED";
            return (
              <Pressable testID={`notification-${n.id}`} onPress={() => !n.read && readOne.mutate(n.id)} style={{ flexDirection: "row", gap: spacing.md, padding: spacing.lg, borderRadius: 16, backgroundColor: n.read ? c.surfaceSecondary : c.brandTertiary, borderWidth: 1, borderColor: c.border }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: warn ? c.errorSoft : c.surface, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={ICON[n.type] ?? "notifications"} size={20} color={warn ? c.error : c.brandPrimary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.h3, { fontSize: 15 }]}>{n.title}</Text>
                  <Text style={s.body}>{n.message}</Text>
                  <Text style={s.muted}>{timeAgo(n.created_at)}</Text>
                </View>
                {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brandPrimary, marginTop: 6 }} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
