import { Pressable, ScrollView, Text, View } from "react-native";

import { radius, spacing, useTheme } from "@/src/theme";
import { fmtSlot, localDate, tap } from "@/src/ui";

export function DateStrip({ value, onChange, days = 7, testIDPrefix }: { value: string; onChange: (d: string) => void; days?: number; testIDPrefix: string }) {
  const { colors: c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: spacing.lg }}>
      {Array.from({ length: days }, (_, i) => localDate(i)).map((d) => {
        const sel = d === value;
        const dt = new Date(`${d}T00:00:00`);
        return (
          <Pressable key={d} testID={`${testIDPrefix}-${d}`} onPress={() => { tap(); onChange(d); }} style={{ width: 60, height: 72, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.brandPrimary : c.surfaceSecondary, borderWidth: 1, borderColor: sel ? c.brandPrimary : c.border, flexShrink: 0 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: sel ? c.onBrandPrimary : c.muted }}>{dt.toLocaleDateString([], { weekday: "short" })}</Text>
            <Text style={{ fontSize: 22, fontWeight: "800", color: sel ? c.onBrandPrimary : c.onSurface }}>{dt.getDate()}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SlotGrid({ slots, value, onChange, testIDPrefix }: { slots: { slot: string; ok: boolean; note?: string }[]; value: string; onChange: (s: string) => void; testIDPrefix: string }) {
  const { colors: c } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {slots.map((s) => {
        const sel = s.slot === value;
        return (
          <Pressable key={s.slot} testID={`${testIDPrefix}-${s.slot}`} disabled={!s.ok} onPress={() => { tap(); onChange(s.slot); }} style={{ width: "31.5%", minHeight: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.brandPrimary : s.ok ? c.surfaceSecondary : c.surfaceTertiary, borderWidth: 1, borderColor: sel ? c.brandPrimary : c.border, opacity: s.ok ? 1 : 0.5 }}>
            <Text style={{ fontWeight: "700", fontSize: 13, color: sel ? c.onBrandPrimary : c.onSurface }}>{fmtSlot(s.slot)}</Text>
            {s.note ? <Text style={{ fontSize: 10, color: sel ? c.onBrandPrimary : c.muted }}>{s.note}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

