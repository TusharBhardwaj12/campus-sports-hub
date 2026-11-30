import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, imageUri } from "@/src/api";
import { useAuth } from "@/src/auth";
import { font, radius, spacing, useTheme } from "@/src/theme";
import { Button, Card, ErrorState, Header, Ionicons, KV, Loading, StatusBadge, useToast, useUI } from "@/src/ui";

export default function EquipmentDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["equipment", id], queryFn: () => api(`/equipment/${id}`) });
  const borrow = useMutation({
    mutationFn: () => api("/reservations", { method: "POST", body: { equipment_id: id, quantity: 1, borrow_now: true } }),
    onSuccess: (r: any) => {
      qc.invalidateQueries();
      toast(`Reservation Confirmed · ${r.reservation.code}`, "success");
      router.replace(`/token/${r.token.id}`);
    },
    onError: (e) => toast(errMsg(e), "error"),
  });

  const e = q.data;
  const blocked = e && (e.availability_status === "UNAVAILABLE" || e.availability_status === "MAINTENANCE");
  const isStudent = user && user.role === "STUDENT";

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title={e?.name ?? "Equipment"} subtitle={e?.category} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <>
          <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xl, gap: spacing.lg }}>
            <Image source={{ uri: imageUri(e.image) }} style={{ width: "100%", aspectRatio: 1.6, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary }} contentFit="cover" />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View>
                <Text testID="equipment-detail-available" style={{ fontSize: 32, fontWeight: "800", color: c.onSurface }}>
                  {e.available_quantity}<Text style={{ fontSize: font.lg, color: c.muted }}> / {e.quantity} available</Text>
                </Text>
              </View>
              <StatusBadge testID="equipment-detail-status" status={e.availability_status} />
            </View>
            <Text style={s.body}>{e.description}</Text>
            <Card style={{ paddingVertical: spacing.sm }}>
              <KV k="Category" v={e.category} />
              <KV k="Location" v={e.location} />
              <KV k="Condition" v={e.condition} />
              <KV k="Borrowing duration" v={`${e.borrow_duration_hours} hours`} />
              <KV k="Max per reservation" v={`${e.max_quantity} items`} />
            </Card>
            <Card style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Ionicons name="information-circle-outline" size={20} color={c.info} />
                <Text style={s.h3}>Usage instructions</Text>
              </View>
              <Text style={s.body}>{e.usage_instructions}</Text>
            </Card>
            <Card testID="equipment-fine-rules" style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Ionicons name="cash-outline" size={20} color={c.warning} />
                <Text style={s.h3}>Fine rules</Text>
              </View>
              <Text style={s.body}>• Late return: ₹{e.fine_rules.late_fine_per_hour}/hour after a {e.fine_rules.grace_minutes}-minute grace period</Text>
              <Text style={s.body}>• Minor damage: ₹{e.fine_rules.minor_damage_fine} · Damaged: ₹{e.fine_rules.damage_fine}</Text>
              <Text style={s.body}>• Lost: ₹{e.fine_rules.lost_fine} per item</Text>
            </Card>
            {e.units ? (
              <Card style={{ gap: spacing.sm }}>
                <Text style={s.h3}>Units ({e.units.length})</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {e.units.filter((u: any) => u.status !== "RETIRED").map((u: any) => <StatusBadge key={u.id} status={u.status === "RESERVED" ? "PENDING" : u.status} label={`${u.unit_code} · ${u.status}`} />)}
                </View>
              </Card>
            ) : null}
          </ScrollView>
          {isStudent ? (
            <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border }}>
              {blocked ? (
                <Button testID="equipment-unavailable-button" title="Currently Unavailable" disabled onPress={() => {}} variant="outline" />
              ) : (
                <View style={{ flexDirection: "row", gap: spacing.md }}>
                  <Button testID="equipment-reserve-button" style={{ flex: 1 }} title="Reserve" icon="calendar-outline" variant="outline" onPress={() => router.push(`/reserve/${id}`)} />
                  <Button testID="equipment-borrow-now-button" style={{ flex: 1 }} title="Borrow Now" icon="flash" loading={borrow.isPending} onPress={() => borrow.mutate()} />
                </View>
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
