import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, imageUri } from "@/src/api";
import { font, radius, spacing, useTheme } from "@/src/theme";
import {
  Card, countdown, EmptyState, ErrorState, fmtDate, fmtDateTime, fmtSlot, IconButton, IconName, Ionicons, Loading,
  SectionTitle, StatusBadge, useNow, useUI,
} from "@/src/ui";

function QuickAction({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const { colors: c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 8, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={24} color={c.onBrandTertiary} />
      </View>
      <Text style={{ fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary, textAlign: "center" }} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

export default function StudentHome() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const q = useQuery({ queryKey: ["home"], queryFn: () => api("/home"), refetchInterval: 30000 });
  const d = q.data;

  const loan = d?.active_loans?.[0];
  const token = d?.active_tokens?.[0];
  const cd = loan ? countdown(loan.due_at, now) : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surface }}>
        <Image source={{ uri: d?.user?.avatar }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.surfaceTertiary }} />
        <View style={{ flex: 1 }}>
          <Text testID="home-greeting" style={{ fontSize: font.xl, fontWeight: "800", color: c.onSurface }} numberOfLines={1}>
            Hello, {d?.user?.name?.split(" ")[0] ?? "there"} 👋
          </Text>
          <Text testID="home-student-id" style={s.muted} numberOfLines={1}>{d ? `${d.user.name} · ${d.user.student_id}` : " "}</Text>
        </View>
        <IconButton testID="home-notifications-button" label="Notifications" icon="notifications-outline" badge={d?.unread_notifications} onPress={() => router.push("/notifications")} />
      </View>

      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error) || "Failed to load dashboard data"} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}>
          {loan ? (
            <Pressable testID="home-current-loan-card" onPress={() => router.push(`/token/${loan.token_id}`)} style={{ backgroundColor: cd?.overdue ? c.error : c.brandSecondary, borderRadius: radius.lg, padding: spacing.xl, gap: spacing.md }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: "#D1FAE5", fontWeight: "800", fontSize: 12, letterSpacing: 1 }}>CURRENT LOAN</Text>
                <View style={{ backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill }}>
                  <Text testID="home-loan-status" style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 11 }}>{cd?.overdue ? "OVERDUE" : "ACTIVE"}</Text>
                </View>
              </View>
              <Text style={{ color: "#FFFFFF", fontSize: 24, fontWeight: "800" }}>{loan.equipment_name}{loan.quantity > 1 ? ` ×${loan.quantity}` : ""}</Text>
              <View style={{ flexDirection: "row", gap: spacing.xl }}>
                <View>
                  <Text style={{ color: "#A7F3D0", fontSize: 12 }}>Issued</Text>
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{fmtDateTime(loan.issued_at)}</Text>
                </View>
                <View>
                  <Text style={{ color: "#A7F3D0", fontSize: 12 }}>Due</Text>
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{fmtDateTime(loan.due_at)}</Text>
                </View>
              </View>
              <View style={{ backgroundColor: "rgba(0,0,0,0.2)", borderRadius: radius.md, padding: spacing.md, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="timer-outline" size={22} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>{cd?.overdue ? "Overdue by" : "Time left"}</Text>
                <Text testID="home-loan-countdown" style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 22, marginLeft: "auto", fontVariant: ["tabular-nums"] }}>{cd?.text}</Text>
              </View>
              {d.active_loans.length > 1 ? <Text style={{ color: "#D1FAE5", fontSize: 12 }}>+{d.active_loans.length - 1} more active loan(s)</Text> : null}
            </Pressable>
          ) : (
            <Card testID="home-no-loan-card" style={{ gap: 6 }}>
              <Text style={s.h3}>No active loans.</Text>
              <Text style={s.muted}>Reserve equipment and show your QR token at the sports office.</Text>
            </Card>
          )}

          <View style={{ flexDirection: "row", marginTop: spacing.xl, gap: spacing.sm }}>
            <QuickAction testID="quick-borrow" icon="basketball-outline" label="Borrow Equipment" onPress={() => router.push("/(student)/equipment")} />
            <QuickAction testID="quick-qr-token" icon="qr-code-outline" label="My QR Token" onPress={() => (token ? router.push(`/token/${token.id}`) : loan ? router.push(`/token/${loan.token_id}`) : router.push("/(student)/bookings"))} />
            <QuickAction testID="quick-return-status" icon="swap-horizontal-outline" label="Return Status" onPress={() => router.push("/(student)/fines")} />
            <QuickAction testID="quick-book-court" icon="tennisball-outline" label="Book Court" onPress={() => router.push("/facilities")} />
          </View>

          {token ? (
            <Card testID="home-active-token-card" onPress={() => router.push(`/token/${token.id}`)} style={{ marginTop: spacing.xl, flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.surfaceInverse, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="qr-code" size={22} color={c.onSurfaceInverse} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.h3}>{token.equipment_name} ×{token.quantity}</Text>
                <Text style={s.muted}>{token.reservation_code} · {fmtDate(token.date)} {fmtSlot(token.slot)}</Text>
              </View>
              <StatusBadge status={token.status} />
            </Card>
          ) : null}

          <Pressable testID="home-fine-card" onPress={() => router.push("/(student)/fines")} style={{ marginTop: spacing.lg, borderRadius: radius.lg, padding: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: d.outstanding_fine > 0 ? c.warningSoft : c.successSoft }}>
            <Ionicons name={d.outstanding_fine > 0 ? "alert-circle" : "checkmark-circle"} size={26} color={d.outstanding_fine > 0 ? c.warning : c.success} />
            <Text testID="home-fine-text" style={{ flex: 1, fontWeight: "700", color: c.onSurface, fontSize: font.lg }}>
              {d.outstanding_fine > 0 ? `Outstanding Fine: ₹${d.outstanding_fine}` : "No Outstanding Dues"}
            </Text>
            {d.outstanding_fine > 0 ? <Text style={{ color: c.warning, fontWeight: "800" }}>View Details</Text> : null}
          </Pressable>

          <SectionTitle title="Upcoming Bookings" action="See all" onAction={() => router.push("/(student)/bookings")} testID="home-bookings-see-all" />
          {d.upcoming_bookings.length === 0 ? (
            <Card><Text style={s.muted}>No upcoming bookings.</Text></Card>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {d.upcoming_bookings.map((b: any) => (
                <Card key={b.id} testID={`home-booking-${b.code}`} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.infoSoft, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="calendar" size={20} color={c.info} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.h3}>{b.facility_name}</Text>
                    <Text style={s.muted}>{fmtDate(b.date)}, {fmtSlot(b.slot)}</Text>
                  </View>
                  <StatusBadge status={b.status} />
                </Card>
              ))}
            </View>
          )}

          <SectionTitle title="Equipment Availability" action="Browse" onAction={() => router.push("/(student)/equipment")} testID="home-equipment-browse" />
          {d.availability.length === 0 ? <EmptyState title="No equipment available." /> : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }} style={{ marginHorizontal: -spacing.lg }} contentInset={{ left: spacing.lg }}>
              <View style={{ width: spacing.lg - spacing.md }} />
              {d.availability.map((e: any) => (
                <Card key={e.id} testID={`home-availability-${e.id}`} onPress={() => router.push(`/equipment/${e.id}`)} style={{ width: 150, padding: spacing.md, gap: 6 }}>
                  <Image source={{ uri: imageUri(e.image) }} style={{ width: "100%", height: 80, borderRadius: radius.md, backgroundColor: c.surfaceTertiary }} contentFit="cover" />
                  <Text style={{ fontWeight: "700", color: c.onSurface }} numberOfLines={1}>{e.name}</Text>
                  <Text style={{ fontSize: 20, fontWeight: "800", color: c.onSurface }}>
                    {e.available_quantity}<Text style={{ fontSize: 13, color: c.muted }}>/{e.quantity}</Text>
                  </Text>
                  <StatusBadge status={e.availability_status} />
                </Card>
              ))}
              <View style={{ width: spacing.sm }} />
            </ScrollView>
          )}
        </ScrollView>
      )}
    </View>
  );
}
