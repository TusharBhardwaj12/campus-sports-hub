import { Linking, ScrollView, Text, View } from "react-native";

import { fileUrl } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Card, Header, IconName, Ionicons, useUI } from "@/src/ui";

const REPORTS: { k: string; path: string; title: string; sub: string; icon: IconName }[] = [
  { k: "no-dues", path: "/reports/no-dues.csv", title: "No-Dues report", sub: "Student ID, Name, Outstanding Fine, Status", icon: "checkmark-done-circle" },
  { k: "equipment", path: "/admin/reports/equipment.csv", title: "Equipment report", sub: "Stock, availability, damage, status", icon: "cube" },
  { k: "issue-return", path: "/admin/reports/issue-return.csv", title: "Issue–return report", sub: "Every loan with times, condition, fine", icon: "swap-horizontal" },
  { k: "fines", path: "/admin/reports/fines.csv", title: "Fine report", sub: "All fines with status", icon: "cash" },
  { k: "student-history", path: "/admin/reports/student-history.csv", title: "Student borrowing history", sub: "Loans, late returns, dues per student", icon: "people" },
  { k: "facility-bookings", path: "/admin/reports/facility-bookings.csv", title: "Facility bookings", sub: "All court/gym/pool bookings", icon: "calendar" },
];

export default function Reports() {
  const { colors: c } = useTheme();
  const s = useUI();
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Reports" subtitle="CSV exports open in your browser" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.sm, paddingBottom: spacing.xl }}>
        {REPORTS.map((r) => (
          <Card key={r.k} testID={`report-${r.k}`} onPress={() => Linking.openURL(fileUrl(r.path))} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={r.icon} size={22} color={c.onBrandTertiary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.h3}>{r.title}</Text>
              <Text style={s.muted}>{r.sub}</Text>
            </View>
            <Ionicons name="download-outline" size={20} color={c.brandPrimary} />
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
