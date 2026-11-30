// Design tokens (from /app/design_guidelines.json). Light + dark themes.
// Plain key = background, `on` key = content on it.
import { useMemo, useSyncExternalStore } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const light = {
  surface: "#F3F4F6",
  onSurface: "#111827",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#1F2937",
  surfaceTertiary: "#E5E7EB",
  onSurfaceTertiary: "#374151",
  surfaceInverse: "#111827",
  onSurfaceInverse: "#F9FAFB",
  muted: "#6B7280",

  brand: "#10B981",
  onBrand: "#FFFFFF",
  brandPrimary: "#047857",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#065F46",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#D1FAE5",
  onBrandTertiary: "#065F46",

  success: "#059669",
  onSuccess: "#FFFFFF",
  successSoft: "#D1FAE5",
  warning: "#D97706",
  onWarning: "#FFFFFF",
  warningSoft: "#FEF3C7",
  error: "#DC2626",
  onError: "#FFFFFF",
  errorSoft: "#FEE2E2",
  info: "#0D9488",
  onInfo: "#FFFFFF",
  infoSoft: "#CCFBF1",

  border: "#E5E7EB",
  borderStrong: "#D1D5DB",
  divider: "#F3F4F6",
  scrim: "rgba(17,24,39,0.45)",
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  surface: "#111827",
  onSurface: "#F9FAFB",
  surfaceSecondary: "#1F2937",
  onSurfaceSecondary: "#F3F4F6",
  surfaceTertiary: "#374151",
  onSurfaceTertiary: "#E5E7EB",
  surfaceInverse: "#F3F4F6",
  onSurfaceInverse: "#111827",
  muted: "#9CA3AF",

  brand: "#10B981",
  onBrand: "#111827",
  brandPrimary: "#10B981",
  onBrandPrimary: "#111827",
  brandSecondary: "#34D399",
  onBrandSecondary: "#111827",
  brandTertiary: "#064E3B",
  onBrandTertiary: "#34D399",

  success: "#34D399",
  onSuccess: "#111827",
  successSoft: "#064E3B",
  warning: "#FBBF24",
  onWarning: "#111827",
  warningSoft: "#451A03",
  error: "#F87171",
  onError: "#111827",
  errorSoft: "#450A0A",
  info: "#2DD4BF",
  onInfo: "#111827",
  infoSoft: "#134E4A",

  border: "#374151",
  borderStrong: "#4B5563",
  divider: "#1F2937",
  scrim: "rgba(0,0,0,0.6)",
};

export const defaultScheme = "light" satisfies ColorScheme;

export const themes: { light: ThemeColors; dark?: ThemeColors } = { light, dark };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 6, md: 12, lg: 20, pill: 999 };
export const font = { sm: 12, base: 14, lg: 16, xl: 20, xxl: 24, hero: 32 };

// In-app override (works on web too, where Appearance.setColorScheme is a no-op).
let override: ColorScheme | null = null;
const listeners = new Set<() => void>();

export function setColorScheme(scheme: ColorScheme | null) {
  override = scheme;
  try {
    Appearance.setColorScheme?.(scheme ?? "unspecified");
  } catch {
    // not supported on this platform; override still applies
  }
  listeners.forEach((l) => l());
}

function useOverride() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => override,
    () => override,
  );
}

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const ov = useOverride();
  const pick = ov ?? system;
  const scheme: ColorScheme = (pick === "light" || pick === "dark") && themes[pick] ? pick : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.light };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
