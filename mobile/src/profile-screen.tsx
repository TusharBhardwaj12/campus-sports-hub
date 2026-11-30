import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { radius, setColorScheme, spacing, useTheme } from "@/src/theme";
import { Button, Card, IconName, Ionicons, KV, Sheet, StatCard, useUI } from "@/src/ui";
import { storage } from "@/src/utils/storage";

function Row({ icon, label, right, onPress, testID }: { icon: IconName; label: string; right?: React.ReactNode; onPress?: () => void; testID: string }) {
  const { colors: c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} disabled={!onPress} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.divider }}>
      <Ionicons name={icon} size={20} color={c.onSurfaceTertiary} />
      <Text style={{ flex: 1, color: c.onSurface, fontWeight: "600" }}>{label}</Text>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null)}
    </Pressable>
  );
}

export function ProfileScreen({ embedded }: { embedded?: boolean }) {
  const { user, logout } = useAuth();
  const { colors: c, scheme } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [lang, setLang] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api("/users/me") });
  const update = useMutation({ mutationFn: (body: any) => api("/users/me", { method: "PATCH", body }), onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }) });
  const u = me.data ?? (user || {});
  const st = me.data?.stats;

  const toggleDark = async (v: boolean) => {
    setColorScheme(v ? "dark" : "light");
    await storage.setItem("color_scheme", v ? "dark" : "light");
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: embedded ? 0 : insets.top + spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg }}>
        <View style={{ alignItems: "center", gap: spacing.sm }}>
          <Image source={{ uri: u.avatar }} style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: c.surfaceTertiary }} />
          <Text testID="profile-name" style={s.h1}>{u.name}</Text>
          <Text testID="profile-id" style={s.muted}>{u.student_id ?? u.staff_id ?? u.admin_id} · {u.role}</Text>
          <View style={{ backgroundColor: u.status === "ACTIVE" ? c.successSoft : c.errorSoft, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill }}>
            <Text testID="profile-account-status" style={{ color: u.status === "ACTIVE" ? c.success : c.error, fontWeight: "800", fontSize: 12 }}>Account {u.status}</Text>
          </View>
        </View>

        {st ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            <StatCard testID="profile-stat-total-borrowed" label="Total Borrowed" value={st.total_borrowed} icon="basketball" tone="brand" />
            <StatCard testID="profile-stat-current" label="Currently Borrowed" value={st.currently_borrowed} icon="time" tone="info" />
            <StatCard testID="profile-stat-bookings" label="Total Bookings" value={st.total_bookings} icon="calendar" tone="neutral" />
            <StatCard testID="profile-stat-fine" label="Outstanding Fine" value={`₹${st.outstanding_fine}`} icon="cash" tone={st.outstanding_fine ? "warning" : "success"} onPress={() => router.push("/(student)/fines")} />
          </View>
        ) : null}

        <Card style={{ paddingVertical: spacing.sm }}>
          <KV k="Department" v={u.department ?? "—"} />
          <KV k="Email" v={u.email ?? "—"} />
          <KV k="Phone" v={u.phone ?? "—"} />
        </Card>

        <Card style={{ paddingVertical: 0 }}>
          <Row testID="settings-notifications" icon="notifications-outline" label="Notifications" right={<Switch testID="settings-notifications-switch" value={u.notifications_enabled !== false} onValueChange={(v) => update.mutate({ notifications_enabled: v })} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />} />
          <Row testID="settings-dark-mode" icon="moon-outline" label="Dark Mode" right={<Switch testID="settings-dark-mode-switch" value={scheme === "dark"} onValueChange={toggleDark} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />} />
          <Row testID="settings-language" icon="language-outline" label={`Language · ${u.language === "hi" ? "हिन्दी" : "English"}`} onPress={() => setLang(true)} />
          <Row testID="settings-privacy" icon="shield-checkmark-outline" label="Privacy" onPress={() => setPrivacy(true)} />
          {user && user.role !== "STUDENT" ? <Row testID="settings-notifications-inbox" icon="mail-outline" label="Notification inbox" onPress={() => router.push("/notifications")} /> : null}
        </Card>

        <Button testID="profile-logout-button" title="Log out" icon="log-out-outline" variant="outline" onPress={async () => { await logout(); router.replace("/login"); }} />
      </ScrollView>

      <Sheet testID="language-sheet" visible={lang} onClose={() => setLang(false)} title="Language">
        <View style={{ gap: spacing.sm }}>
          {[{ k: "en", l: "English" }, { k: "hi", l: "हिन्दी (coming soon)" }].map((o) => (
            <Button key={o.k} testID={`language-${o.k}`} title={o.l} variant={u.language === o.k ? "primary" : "outline"} onPress={() => { update.mutate({ language: o.k }); setLang(false); }} />
          ))}
        </View>
      </Sheet>
      <Sheet testID="privacy-sheet" visible={privacy} onClose={() => setPrivacy(false)} title="Privacy">
        <Text style={s.body}>Your QR borrowing token contains only a random, signed token ID — no name, Student ID or contact details. Tokens are single-use, time-bound and stop working once issued, returned, cancelled or expired. Borrowing history is visible only to you and the sports office.</Text>
      </Sheet>
    </View>
  );
}
