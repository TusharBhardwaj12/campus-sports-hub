import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, ChipRow, EmptyState, ErrorState, fmtDate, fmtSlot, Ionicons, Loading, Sheet, StatusBadge, useToast, useUI } from "@/src/ui";

const GROUPS = [
  { label: "Upcoming", value: "UPCOMING" },
  { label: "Active", value: "ACTIVE" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Cancelled", value: "CANCELLED" },
];

export default function MyBookings() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [group, setGroup] = useState("UPCOMING");
  const [confirm, setConfirm] = useState<any>(null);
  const q = useQuery({ queryKey: ["my-bookings"], queryFn: () => api<any[]>("/bookings/me") });
  const cancel = useMutation({
    mutationFn: (b: any) => api(b.kind === "FACILITY" ? `/facility-bookings/${b.id}/cancel` : `/reservations/${b.id}/cancel`, { method: "POST" }),
    onSuccess: () => { setConfirm(null); qc.invalidateQueries(); toast("Booking cancelled", "info"); },
    onError: (e) => { setConfirm(null); toast(errMsg(e), "error"); },
  });
  const items = (q.data ?? []).filter((b) => b.group === group);
  if (group === "UPCOMING") items.sort((a, b) => a.start.localeCompare(b.start));

  const openToken = async (b: any) => {
    try {
      const t = await api("/tokens", { method: "POST", body: { reservation_id: b.id } });
      router.push(`/token/${t.id}`);
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, backgroundColor: c.surface }}>
        <View style={{ paddingHorizontal: spacing.lg, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={s.h1}>My Bookings</Text>
          <Button testID="bookings-book-court-button" title="Book Court" icon="add" variant="secondary" onPress={() => router.push("/facilities")} style={{ minHeight: 44 }} />
        </View>
        <ChipRow testIDPrefix="bookings-tab" value={group} onChange={setGroup} options={GROUPS} />
      </View>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <FlatList
          testID="bookings-list"
          data={items}
          keyExtractor={(b) => b.kind + b.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="calendar-outline" title={group === "UPCOMING" ? "No upcoming bookings." : `No ${group.toLowerCase()} bookings.`} />}
          renderItem={({ item: b }) => (
            <Card testID={`booking-${b.code}`} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: b.kind === "FACILITY" ? c.infoSoft : c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={b.kind === "FACILITY" ? "tennisball" : "basketball"} size={20} color={b.kind === "FACILITY" ? c.info : c.onBrandTertiary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.h3} numberOfLines={1}>{b.title}</Text>
                  <Text style={s.muted}>{b.kind === "FACILITY" ? "Facility" : "Equipment"} · {b.code}</Text>
                </View>
                <StatusBadge status={b.status} />
              </View>
              <Text style={s.body}><Ionicons name="time-outline" size={14} color={c.muted} /> {fmtDate(b.date)} · {fmtSlot(b.slot)}</Text>
              {(b.kind === "EQUIPMENT" && (b.status === "CONFIRMED" || b.status === "ISSUED")) || ((b.status === "CONFIRMED" || b.status === "PENDING") && group === "UPCOMING") ? (
                <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: 4 }}>
                  {b.kind === "EQUIPMENT" && (b.status === "CONFIRMED" || b.status === "ISSUED") ? (
                    <Button testID={`booking-qr-${b.code}`} style={{ flex: 1, minHeight: 44 }} title="Show QR" icon="qr-code" onPress={() => openToken(b)} />
                  ) : null}
                  {(b.status === "CONFIRMED" || b.status === "PENDING") && group === "UPCOMING" ? (
                    <Button testID={`booking-cancel-${b.code}`} style={{ flex: 1, minHeight: 44 }} title="Cancel" variant="outline" loading={cancel.isPending && cancel.variables?.id === b.id} onPress={() => setConfirm(b)} />
                  ) : null}
                </View>
              ) : null}
            </Card>
          )}
        />
      )}
      <Sheet testID="booking-cancel-sheet" visible={!!confirm} onClose={() => setConfirm(null)} title="Cancel booking?">
        <Text style={[s.body, { marginBottom: spacing.lg }]}>{confirm?.title} · {confirm ? `${fmtDate(confirm.date)}, ${fmtSlot(confirm.slot)}` : ""}</Text>
        <View style={{ gap: spacing.sm }}>
          <Button testID="booking-cancel-confirm" title="Yes, cancel" variant="danger" loading={cancel.isPending} onPress={() => cancel.mutate(confirm)} />
          <Button testID="booking-cancel-keep" title="Keep booking" variant="outline" onPress={() => setConfirm(null)} />
        </View>
      </Sheet>
    </View>
  );
}
