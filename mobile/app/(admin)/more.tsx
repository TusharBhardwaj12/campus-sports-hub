import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { spacing, useTheme } from "@/src/theme";
import { Card, IconName, Ionicons, useUI } from "@/src/ui";

const ITEMS: { icon: IconName; title: string; sub: string; href: string; id: string }[] = [
  { icon: "calendar", title: "Bookings & Facilities", sub: "Approve, cancel, block slots, opening hours", href: "/admin/bookings", id: "bookings" },
  { icon: "cash", title: "Fines", sub: "Pending / paid / disputed, waive, mark paid", href: "/admin/fines", id: "fines" },
  { icon: "options", title: "Fine rules & policy", sub: "Grace period, late fee, damage, lost", href: "/admin/rules", id: "rules" },
  { icon: "document-text", title: "Reports (CSV)", sub: "Equipment, loans, fines, history, no-dues", href: "/admin/reports", id: "reports" },
  { icon: "search", title: "Global search", sub: "Students, equipment, transactions, fines", href: "/admin/search", id: "search" },
  { icon: "list", title: "Audit log", sub: "Every admin & staff action", href: "/admin/audit", id: "audit" },
  { icon: "notifications", title: "Notifications", sub: "Your inbox", href: "/notifications", id: "notifications" },
  { icon: "person-circle", title: "Profile & settings", sub: "Dark mode, language, logout", href: "/account", id: "account" },
];

export default function More() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl }}>
        <Text style={[s.h1, { marginBottom: spacing.sm }]}>Manage</Text>
        {ITEMS.map((i) => (
          <Card key={i.id} testID={`manage-${i.id}`} onPress={() => router.push(i.href as any)} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={i.icon} size={22} color={c.onBrandTertiary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.h3}>{i.title}</Text>
              <Text style={s.muted}>{i.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
