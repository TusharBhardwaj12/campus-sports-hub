// Shared UI kit: buttons, cards, badges, states, header, chips, stats, toast, helpers.
import { Ionicons } from "@react-native-vector-icons/ionicons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { font, makeStyles, radius, spacing, ThemeColors, useTheme } from "@/src/theme";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export { Ionicons };

// ------------------------------------------------------------------ helpers
export const tap = () => {
  if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

export function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
export function fmtDateTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const yest = new Date(today.getTime() - 864e5).toDateString() === d.toDateString();
  const day = sameDay ? "Today" : yest ? "Yesterday" : d.toLocaleDateString([], { day: "numeric", month: "short" });
  return `${day}, ${fmtTime(iso)}`;
}
export function fmtDate(date: string) {
  const d = new Date(`${date}T00:00:00`);
  const t = new Date();
  if (d.toDateString() === t.toDateString()) return "Today";
  if (new Date(t.getTime() + 864e5).toDateString() === d.toDateString()) return "Tomorrow";
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}
export function fmtSlot(slot: string) {
  const [a, b] = slot.split("-");
  const h = (s: string) => {
    const n = parseInt(s, 10);
    return `${n % 12 === 0 ? 12 : n % 12}${n < 12 ? " AM" : " PM"}`;
  };
  return `${h(a)} – ${h(b)}`;
}
export function timeAgo(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
export function localDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 864e5);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function countdown(targetIso: string, now: number) {
  const diff = new Date(targetIso).getTime() - now;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3.6e6);
  const m = Math.floor((abs % 3.6e6) / 6e4);
  const s = Math.floor((abs % 6e4) / 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return { overdue: diff < 0, text: h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`, ms: diff };
}

// ------------------------------------------------------------------ status
type Tone = "success" | "warning" | "error" | "info" | "neutral" | "brand";
const STATUS_TONE: Record<string, Tone> = {
  AVAILABLE: "success", "LOW STOCK": "warning", UNAVAILABLE: "error", MAINTENANCE: "neutral",
  ACTIVE: "info", CREATED: "info", ISSUED: "brand", RETURNED: "success", EXPIRED: "neutral", CANCELLED: "neutral",
  OVERDUE: "error", CONFIRMED: "success", PENDING: "warning", COMPLETED: "neutral", PAID: "success", WAIVED: "info",
  DISPUTED: "warning", BLOCKED: "error", CLEARED: "success", "DUES PENDING": "warning", REJECTED: "error",
  GOOD: "success", MINOR_DAMAGE: "warning", DAMAGED: "error", LOST: "error", BOOKED: "neutral",
};
function toneColors(c: ThemeColors, tone: Tone) {
  switch (tone) {
    case "success": return { bg: c.successSoft, fg: c.success };
    case "warning": return { bg: c.warningSoft, fg: c.warning };
    case "error": return { bg: c.errorSoft, fg: c.error };
    case "info": return { bg: c.infoSoft, fg: c.info };
    case "brand": return { bg: c.brandTertiary, fg: c.onBrandTertiary };
    default: return { bg: c.surfaceTertiary, fg: c.onSurfaceTertiary };
  }
}

export function StatusBadge({ status, testID, label }: { status: string; testID?: string; label?: string }) {
  const { colors } = useTheme();
  const t = toneColors(colors, STATUS_TONE[status] ?? "neutral");
  return (
    <View testID={testID} style={{ backgroundColor: t.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} />
      <Text style={{ color: t.fg, fontSize: 11, fontWeight: "800", letterSpacing: 0.4 }}>{label ?? status.replace("_", " ")}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ primitives
const useStyles = makeStyles((c) => ({
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: c.border },
  btn: { minHeight: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: spacing.lg },
  btnText: { fontSize: font.lg, fontWeight: "700" },
  h1: { fontSize: font.xxl, fontWeight: "800", color: c.onSurface, letterSpacing: -0.4 },
  h2: { fontSize: font.xl, fontWeight: "800", color: c.onSurface, letterSpacing: -0.2 },
  h3: { fontSize: font.lg, fontWeight: "700", color: c.onSurface },
  body: { fontSize: font.base, color: c.onSurfaceSecondary, lineHeight: 20 },
  muted: { fontSize: font.sm, color: c.muted },
  input: { minHeight: 52, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.borderStrong, paddingHorizontal: spacing.lg, color: c.onSurface, fontSize: font.lg, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) },
  label: { fontSize: font.sm, fontWeight: "700", color: c.onSurfaceTertiary, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.6 },
  header: { backgroundColor: c.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", borderWidth: 1, flexShrink: 0 },
  state: { alignItems: "center", justifyContent: "center", padding: spacing.xxl, gap: spacing.md },
  stat: { flex: 1, minWidth: "45%", backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: c.border, gap: 6 },
  row: { flexDirection: "row", alignItems: "center" },
}));

export const useUI = useStyles;

export function Card({ children, style, testID, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; onPress?: () => void }) {
  const s = useStyles();
  if (onPress)
    return (
      <Pressable testID={testID} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
        {children}
      </Pressable>
    );
  return <View testID={testID} style={[s.card, style]}>{children}</View>;
}

export function Button({ title, onPress, variant = "primary", loading, disabled, icon, testID, style }: {
  title: string; onPress: () => void; variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  loading?: boolean; disabled?: boolean; icon?: IconName; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const s = useStyles();
  const { colors: c } = useTheme();
  const map = {
    primary: { bg: c.brandPrimary, fg: c.onBrandPrimary, bd: c.brandPrimary },
    secondary: { bg: c.brandTertiary, fg: c.onBrandTertiary, bd: c.brandTertiary },
    outline: { bg: c.surfaceSecondary, fg: c.onSurface, bd: c.borderStrong },
    danger: { bg: c.error, fg: c.onError, bd: c.error },
    ghost: { bg: "transparent", fg: c.brandPrimary, bd: "transparent" },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={off}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.btn, { backgroundColor: map.bg, borderWidth: 1, borderColor: map.bd, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={map.fg} /> : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={map.fg} /> : null}
          <Text style={[s.btnText, { color: map.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, testID, badge, label }: { icon: IconName; onPress: () => void; testID?: string; badge?: number; label: string }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityLabel={label} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={22} color={c.onSurface} />
      {badge ? (
        <View style={{ position: "absolute", top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.error, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
          <Text style={{ color: c.onError, fontSize: 10, fontWeight: "800" }}>{badge > 9 ? "9+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Header({ title, subtitle, back, right, onBack }: { title: string; subtitle?: string; back?: boolean; right?: React.ReactNode; onBack?: () => void }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
      {back ? <IconButton testID="header-back-button" label="Back" icon="chevron-back" onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace("/"))} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={s.h2} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={s.muted} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Field({ label, testID, ...props }: TextInputProps & { label?: string; testID?: string }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput testID={testID} placeholderTextColor={c.muted} style={[s.input, props.multiline && { minHeight: 90, paddingTop: 14, textAlignVertical: "top" }]} {...props} />
    </View>
  );
}

export function SearchBar({ value, onChangeText, placeholder, testID }: { value: string; onChangeText: (t: string) => void; placeholder: string; testID?: string }) {
  const { colors: c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, height: 48, gap: 8 }}>
      <Ionicons name="search" size={18} color={c.muted} />
      <TextInput testID={testID} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={c.muted} style={[{ flex: 1, color: c.onSurface, fontSize: font.base, height: 48 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null]} returnKeyType="search" />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={10} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({ label, selected, onPress, testID }: { label: string; selected?: boolean; onPress: () => void; testID?: string }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <Pressable testID={testID} onPress={() => { tap(); onPress(); }} style={[s.chip, { backgroundColor: selected ? c.brandPrimary : c.surfaceSecondary, borderColor: selected ? c.brandPrimary : c.border }]}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: selected ? c.onBrandPrimary : c.onSurfaceSecondary }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ options, value, onChange, testIDPrefix }: { options: { label: string; value: string }[]; value: string; onChange: (v: string) => void; testIDPrefix: string }) {
  return (
    <View style={{ height: 56, justifyContent: "center" }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: spacing.lg, alignItems: "center" }}>
        {options.map((o) => (
          <Chip key={o.value} testID={`${testIDPrefix}-${o.value.toLowerCase().replace(/\s+/g, "-") || "all"}`} label={o.label} selected={value === o.value} onPress={() => onChange(o.value)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function Segmented({ options, value, onChange, testIDPrefix }: { options: { label: string; value: string }[]; value: string; onChange: (v: string) => void; testIDPrefix: string }) {
  const { colors: c } = useTheme();
  return (
    <View style={{ flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.md, padding: 4 }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable key={o.value} testID={`${testIDPrefix}-${o.value.toLowerCase()}`} onPress={() => { tap(); onChange(o.value); }} style={{ flex: 1, height: 40, borderRadius: radius.sm + 2, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.surfaceSecondary : "transparent" }}>
            <Text style={{ fontWeight: "700", fontSize: 13, color: sel ? c.onSurface : c.muted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View style={s.state} testID="loading-state">
      <ActivityIndicator color={c.brandPrimary} size="large" />
      <Text style={s.muted}>{label}</Text>
    </View>
  );
}

export function EmptyState({ icon = "file-tray-outline", title, message, action }: { icon?: IconName; title: string; message?: string; action?: React.ReactNode }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View style={s.state} testID="empty-state">
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={30} color={c.onBrandTertiary} />
      </View>
      <Text style={[s.h3, { textAlign: "center" }]}>{title}</Text>
      {message ? <Text style={[s.body, { textAlign: "center", color: c.muted }]}>{message}</Text> : null}
      {action}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View style={s.state} testID="error-state">
      <Ionicons name="cloud-offline-outline" size={40} color={c.error} />
      <Text style={[s.body, { textAlign: "center" }]}>{message}</Text>
      {onRetry ? <Button testID="retry-button" title="Retry" variant="outline" icon="refresh" onPress={onRetry} /> : null}
    </View>
  );
}

export function SectionTitle({ title, action, onAction, testID }: { title: string; action?: string; onAction?: () => void; testID?: string }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View style={[s.row, { justifyContent: "space-between", marginTop: spacing.xl, marginBottom: spacing.md }]}>
      <Text style={s.h3}>{title}</Text>
      {action ? (
        <Pressable testID={testID} onPress={onAction} hitSlop={10} style={{ minHeight: 32, justifyContent: "center" }}>
          <Text style={{ color: c.brandPrimary, fontWeight: "700" }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function StatCard({ label, value, icon, tone = "neutral", testID, onPress }: { label: string; value: string | number; icon: IconName; tone?: Tone; testID?: string; onPress?: () => void }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  const t = toneColors(c, tone);
  const Wrap: any = onPress ? Pressable : View;
  return (
    <Wrap testID={testID} onPress={onPress} style={s.stat}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={18} color={t.fg} />
      </View>
      <Text style={{ fontSize: 26, fontWeight: "800", color: c.onSurface, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={s.muted}>{label}</Text>
    </Wrap>
  );
}

export function KV({ k, v, testID, strong }: { k: string; v: React.ReactNode; testID?: string; strong?: boolean }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  return (
    <View style={[s.row, { justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.divider, gap: 12 }]}>
      <Text style={s.muted}>{k}</Text>
      {typeof v === "string" || typeof v === "number" ? (
        <Text testID={testID} style={{ color: c.onSurface, fontWeight: strong ? "800" : "600", fontSize: font.base, flexShrink: 1, textAlign: "right" }}>{v}</Text>
      ) : v}
    </View>
  );
}

// ------------------------------------------------------------------ toast
type ToastT = { msg: string; tone: "success" | "error" | "info" };
const ToastCtx = createContext<(msg: string, tone?: ToastT["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastT | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const show = useCallback((msg: string, tone: ToastT["tone"] = "info") => {
    setToast({ msg, tone });
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(tone === "error" ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setToast(null));
    }, 3200);
  }, [anim]);
  const bg = toast?.tone === "error" ? c.error : toast?.tone === "success" ? c.success : c.surfaceInverse;
  const fg = toast?.tone === "error" ? c.onError : toast?.tone === "success" ? c.onSuccess : c.onSurfaceInverse;
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          testID="toast-message"
          style={{ position: "absolute", left: spacing.lg, right: spacing.lg, top: insets.top + spacing.sm, backgroundColor: bg, borderRadius: radius.md, padding: spacing.lg, flexDirection: "row", gap: 10, alignItems: "center", opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }], elevation: 6, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}
        >
          <Ionicons name={toast.tone === "error" ? "alert-circle" : toast.tone === "success" ? "checkmark-circle" : "information-circle"} size={22} color={fg} />
          <Text style={{ color: fg, fontWeight: "600", flex: 1, fontSize: font.base }}>{toast.msg}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ bottom sheet (lightweight modal)
export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; testID?: string }) {
  const { colors: c } = useTheme();
  const insets = useSafeAreaInsets();
  const s = useStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: c.scrim }} onPress={onClose} testID={`${testID}-backdrop`} />
      <View testID={testID} style={{ backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, maxHeight: "85%" }}>
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.borderStrong, marginBottom: spacing.md }} />
        <View style={[s.row, { justifyContent: "space-between", marginBottom: spacing.md }]}>
          <Text style={s.h2}>{title}</Text>
          <Pressable testID={`${testID}-close`} onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={c.onSurface} />
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

// ------------------------------------------------------------------ bar chart (tap a bar for its value)
export function BarChart({ data, testID, suffix = "", series }: { data: { label: string; value?: number; [k: string]: any }[]; testID?: string; suffix?: string; series?: { key: string; label: string }[] }) {
  const { colors: c } = useTheme();
  const s = useStyles();
  const keys = series ?? [{ key: "value", label: "" }];
  const palette = [c.brandPrimary, c.warning];
  const max = Math.max(1, ...data.flatMap((d) => keys.map((k) => Number(d[k.key] ?? 0))));
  const [sel, setSel] = useState<number | null>(null);
  return (
    <View testID={testID}>
      <Text style={[s.muted, { minHeight: 18, marginBottom: 6 }]} testID={testID ? `${testID}-selected` : undefined}>
        {sel !== null ? `${data[sel].label}: ${keys.map((k) => `${k.label ? k.label + " " : ""}${data[sel][k.key] ?? 0}${suffix}`).join(" · ")}` : "Tap a bar for details"}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 140, gap: 6 }}>
        {data.map((d, i) => (
          <Pressable key={d.label + i} onPress={() => setSel(i === sel ? null : i)} style={{ flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center" }} testID={testID ? `${testID}-bar-${i}` : undefined}>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: "100%" }}>
              {keys.map((k, ki) => (
                <View key={k.key} style={{ width: keys.length > 1 ? 8 : 18, height: `${Math.max(3, (Number(d[k.key] ?? 0) / max) * 100)}%`, backgroundColor: palette[ki % 2], borderRadius: 4, opacity: sel === null || sel === i ? 1 : 0.35 }} />
              ))}
            </View>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
        {data.map((d, i) => (
          <Text key={d.label + i} numberOfLines={1} style={{ flex: 1, fontSize: 9, color: c.muted, textAlign: "center" }}>{d.label}</Text>
        ))}
      </View>
      {series ? (
        <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
          {series.map((k, i) => (
            <View key={k.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: palette[i % 2] }} />
              <Text style={s.muted}>{k.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function HBarList({ data, suffix = "", testID }: { data: { label: string; value: number }[]; suffix?: string; testID?: string }) {
  const { colors: c } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  const [sel, setSel] = useState<number | null>(null);
  return (
    <View testID={testID} style={{ gap: 10 }}>
      {data.map((d, i) => (
        <Pressable key={d.label} onPress={() => setSel(i === sel ? null : i)} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: c.onSurfaceSecondary, fontSize: 13, fontWeight: sel === i ? "800" : "500" }} numberOfLines={1}>{d.label}</Text>
            <Text style={{ color: c.onSurface, fontSize: 13, fontWeight: "700" }}>{d.value}{suffix}</Text>
          </View>
          <View style={{ height: 8, backgroundColor: c.surfaceTertiary, borderRadius: 4, overflow: "hidden" }}>
            <View style={{ width: `${(d.value / max) * 100}%`, height: 8, backgroundColor: sel === i ? c.brandSecondary : c.brandPrimary, borderRadius: 4 }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}
