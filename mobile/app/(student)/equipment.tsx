import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, imageUri } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { Chip, ChipRow, EmptyState, ErrorState, Ionicons, Loading, SearchBar, Sheet, StatusBadge, useUI } from "@/src/ui";

const CATS = ["", "Cricket", "Football", "Basketball", "Badminton", "Tennis", "Volleyball", "Other"];
const AVAIL = ["", "AVAILABLE", "LOW STOCK", "UNAVAILABLE", "MAINTENANCE"];

export default function EquipmentBrowse() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [avail, setAvail] = useState("");
  const [loc, setLoc] = useState("");
  const [sort, setSort] = useState("name");
  const [filters, setFilters] = useState(false);

  const meta = useQuery({ queryKey: ["equipment-meta"], queryFn: () => api("/equipment/meta") });
  const params = useMemo(() => new URLSearchParams({ q, category: cat, availability: avail, location: loc, sort }).toString(), [q, cat, avail, loc, sort]);
  const list = useQuery({ queryKey: ["equipment", params], queryFn: () => api(`/equipment?${params}`) });
  const activeFilters = (avail ? 1 : 0) + (loc ? 1 : 0) + (sort !== "name" ? 1 : 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, backgroundColor: c.surface }}>
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
          <Text style={s.h1}>Equipment</Text>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <SearchBar testID="equipment-search-input" value={q} onChangeText={setQ} placeholder="Search football, rackets…" />
            </View>
            <Pressable testID="equipment-filter-button" onPress={() => setFilters(true)} accessibilityLabel="Filters" style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: activeFilters ? c.brandPrimary : c.surfaceSecondary, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="options-outline" size={22} color={activeFilters ? c.onBrandPrimary : c.onSurface} />
            </Pressable>
          </View>
        </View>
        <ChipRow testIDPrefix="category-chip" value={cat} onChange={setCat} options={CATS.map((x) => ({ label: x || "All", value: x }))} />
      </View>

      {list.isLoading ? <Loading /> : list.isError ? <ErrorState message={errMsg(list.error) || "Unable to load equipment inventory"} onRetry={list.refetch} /> : (
        <FlatList
          key={cols}
          testID="equipment-list"
          data={list.data.items}
          numColumns={cols}
          keyExtractor={(e: any) => e.id}
          columnWrapperStyle={{ gap: spacing.md }}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState icon="basketball-outline" title="No equipment available." message="Try a different category or clear filters." />}
          renderItem={({ item: e }: any) => (
            <Pressable testID={`equipment-card-${e.id}`} onPress={() => router.push(`/equipment/${e.id}`)} style={({ pressed }) => ({ flex: 1 / cols, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: "hidden", opacity: pressed ? 0.85 : 1 })}>
              <Image source={{ uri: imageUri(e.image) }} style={{ width: "100%", aspectRatio: 1.3, backgroundColor: c.surfaceTertiary }} contentFit="cover" transition={150} />
              <View style={{ padding: spacing.md, gap: 4 }}>
                <Text style={{ fontWeight: "700", color: c.onSurface, fontSize: 15 }} numberOfLines={1}>{e.name}</Text>
                <Text style={s.muted} numberOfLines={1}>{e.category} · {e.location}</Text>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 2 }}>
                  <Text testID={`equipment-available-${e.id}`} style={{ fontSize: 20, fontWeight: "800", color: c.onSurface }}>{e.available_quantity}</Text>
                  <Text style={s.muted}>/ {e.quantity} available</Text>
                </View>
                <Text style={[s.muted, { marginBottom: 4 }]}>Condition: {e.condition}</Text>
                <StatusBadge testID={`equipment-status-${e.id}`} status={e.availability_status} />
              </View>
            </Pressable>
          )}
        />
      )}

      <Sheet testID="equipment-filter-sheet" visible={filters} onClose={() => setFilters(false)} title="Filters">
        <Text style={s.label}>Availability</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: spacing.lg }}>
          {AVAIL.map((a) => <Chip key={a} testID={`filter-availability-${(a || "any").toLowerCase().replace(" ", "-")}`} label={a || "Any"} selected={avail === a} onPress={() => setAvail(a)} />)}
        </View>
        <Text style={s.label}>Location</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: spacing.lg }}>
          {["", ...(meta.data?.locations ?? [])].map((l: string) => <Chip key={l} testID={`filter-location-${(l || "any").toLowerCase().replace(/\s+/g, "-")}`} label={l || "Any"} selected={loc === l} onPress={() => setLoc(l)} />)}
        </View>
        <Text style={s.label}>Sort by</Text>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: spacing.lg }}>
          <Chip testID="sort-name" label="Name" selected={sort === "name"} onPress={() => setSort("name")} />
          <Chip testID="sort-availability" label="Most available" selected={sort === "availability"} onPress={() => setSort("availability")} />
        </View>
        <Pressable testID="filter-clear-button" onPress={() => { setAvail(""); setLoc(""); setSort("name"); }} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: c.brandPrimary, fontWeight: "700" }}>Clear filters</Text>
        </Pressable>
      </Sheet>
    </View>
  );
}
