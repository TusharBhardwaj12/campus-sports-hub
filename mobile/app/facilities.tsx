import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { api, errMsg, imageUri } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { EmptyState, ErrorState, Header, Ionicons, Loading, StatusBadge } from "@/src/ui";

export default function Facilities() {
  const { colors: c } = useTheme();
  const q = useQuery({ queryKey: ["facilities"], queryFn: () => api("/facilities") });
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Book a facility" subtitle="Courts, gym & pool" />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error) || "Unable to load schedule"} onRetry={q.refetch} /> : (
        <FlatList
          data={q.data}
          keyExtractor={(f: any) => f.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState title="No facilities found." />}
          renderItem={({ item: f }: any) => (
            <Pressable testID={`facility-card-${f.id}`} onPress={() => router.push(`/facility/${f.id}`)} style={({ pressed }) => ({ height: 170, borderRadius: radius.lg, overflow: "hidden", opacity: pressed ? 0.9 : 1, backgroundColor: c.surfaceTertiary })}>
              <Image source={{ uri: imageUri(f.image) }} style={{ position: "absolute", width: "100%", height: "100%" }} contentFit="cover" transition={150} />
              <LinearGradient colors={["rgba(17,24,39,0.05)", "rgba(17,24,39,0.85)"]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
              <View style={{ flex: 1, justifyContent: "flex-end", padding: spacing.lg, gap: 4 }}>
                {f.status === "MAINTENANCE" ? <StatusBadge status="MAINTENANCE" /> : null}
                <Text style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "800" }}>{f.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ color: "#E5E7EB", fontSize: 12 }}><Ionicons name="location-outline" size={12} color="#E5E7EB" /> {f.location}</Text>
                  <Text style={{ color: "#E5E7EB", fontSize: 12 }}><Ionicons name="people-outline" size={12} color="#E5E7EB" /> {f.capacity}</Text>
                  <Text style={{ color: "#E5E7EB", fontSize: 12 }}><Ionicons name="time-outline" size={12} color="#E5E7EB" /> {f.open_hour}:00–{f.close_hour}:00</Text>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
