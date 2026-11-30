// Inventory list shared by Staff (status actions) and Admin (full CRUD).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, imageUri } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { Button, Card, ChipRow, EmptyState, ErrorState, IconButton, Loading, SearchBar, Sheet, StatusBadge, useToast, useUI } from "@/src/ui";

const CATS = ["", "Cricket", "Football", "Basketball", "Badminton", "Tennis", "Volleyball", "Other"];

export function InventoryList({ admin }: { admin?: boolean }) {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [sel, setSel] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const list = useQuery({ queryKey: ["equipment", "inv", q, cat], queryFn: () => api(`/equipment?q=${encodeURIComponent(q)}&category=${cat}&limit=100`) });
  const done = (e: any, msg: string) => { qc.invalidateQueries(); setSel(e); toast(msg, "success"); };
  const status = useMutation({
    mutationFn: (b: { action: string; quantity?: number }) => api(`/equipment/${sel.id}/status`, { method: "POST", body: { quantity: 1, ...b } }),
    onSuccess: (e) => done(e, "Inventory updated"),
    onError: (e) => toast(errMsg(e), "error"),
  });
  const adjust = useMutation({
    mutationFn: (delta: number) => api(`/equipment/${sel.id}/adjust`, { method: "POST", body: { delta } }),
    onSuccess: (e) => done(e, "Quantity updated"),
    onError: (e) => toast(errMsg(e), "error"),
  });
  const del = useMutation({
    mutationFn: () => api(`/equipment/${sel.id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries(); setConfirmDelete(false); setSel(null); toast("Equipment deleted", "info"); },
    onError: (e) => { setConfirmDelete(false); toast(errMsg(e), "error"); },
  });
  const busy = status.isPending || adjust.isPending;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md, backgroundColor: c.surface }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={s.h1}>Inventory</Text>
          {admin ? <IconButton testID="inventory-add-button" label="Add equipment" icon="add" onPress={() => router.push("/admin/equipment-form")} /> : null}
        </View>
        <SearchBar testID="inventory-search" value={q} onChangeText={setQ} placeholder="Search equipment" />
      </View>
      <ChipRow testIDPrefix="inventory-category" value={cat} onChange={setCat} options={CATS.map((x) => ({ label: x || "All", value: x }))} />
      {list.isLoading ? <Loading /> : list.isError ? <ErrorState message={errMsg(list.error)} onRetry={list.refetch} /> : (
        <FlatList
          testID="inventory-list"
          data={list.data.items}
          keyExtractor={(e: any) => e.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState title="No equipment available." />}
          renderItem={({ item: e }: any) => (
            <Card testID={`inventory-item-${e.id}`} onPress={() => setSel(e)} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md }}>
              <Image source={{ uri: imageUri(e.image) }} style={{ width: 56, height: 56, borderRadius: radius.md, backgroundColor: c.surfaceTertiary }} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.h3} numberOfLines={1}>{e.name}</Text>
                <Text style={s.muted} numberOfLines={1}>{e.location} · {e.available_quantity}/{e.quantity} avail · {e.damaged_quantity ?? 0} damaged</Text>
                <StatusBadge status={e.availability_status} />
              </View>
            </Card>
          )}
        />
      )}
      <Sheet testID="inventory-action-sheet" visible={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""}>
        {sel ? (
          <View style={{ gap: spacing.sm }}>
            <Text testID="inventory-sheet-counts" style={s.body}>{sel.available_quantity} available · {sel.quantity} total · {sel.damaged_quantity ?? 0} damaged</Text>
            <StatusBadge status={sel.availability_status} />
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
              {sel.status === "MAINTENANCE" ? (
                <Button testID="inventory-restore-button" style={{ flex: 1 }} title="Restore" icon="refresh" disabled={busy} onPress={() => status.mutate({ action: "RESTORE" })} />
              ) : (
                <Button testID="inventory-maintenance-button" style={{ flex: 1 }} title="Maintenance" icon="construct" variant="outline" disabled={busy} onPress={() => status.mutate({ action: "MAINTENANCE" })} />
              )}
              <Button testID="inventory-mark-damaged-button" style={{ flex: 1 }} title="Mark 1 damaged" variant="outline" disabled={busy || sel.available_quantity < 1} onPress={() => status.mutate({ action: "DAMAGED" })} />
            </View>
            <Button testID="inventory-repaired-button" title="Mark 1 repaired" variant="secondary" disabled={busy || !(sel.damaged_quantity > 0)} onPress={() => status.mutate({ action: "REPAIRED" })} />
            {admin ? (
              <>
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button testID="inventory-reduce-qty-button" style={{ flex: 1 }} title="− 1 unit" variant="outline" disabled={busy} onPress={() => adjust.mutate(-1)} />
                  <Button testID="inventory-add-qty-button" style={{ flex: 1 }} title="+ 1 unit" variant="outline" disabled={busy} onPress={() => adjust.mutate(1)} />
                </View>
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button testID="inventory-edit-button" style={{ flex: 1 }} title="Edit" icon="create-outline" onPress={() => { const id = sel.id; setSel(null); router.push({ pathname: "/admin/equipment-form", params: { id } }); }} />
                  <Button testID="inventory-delete-button" style={{ flex: 1 }} title="Delete" icon="trash-outline" variant="danger" onPress={() => setConfirmDelete(true)} />
                </View>
                {confirmDelete ? (
                  <View style={{ gap: spacing.sm, backgroundColor: c.errorSoft, padding: spacing.md, borderRadius: radius.md }}>
                    <Text style={{ color: c.error, fontWeight: "700" }}>Delete {sel.name}? It will be hidden from students.</Text>
                    <Button testID="inventory-delete-confirm" title="Confirm delete" variant="danger" loading={del.isPending} onPress={() => del.mutate()} />
                  </View>
                ) : null}
              </>
            ) : null}
            <Button testID="inventory-details-button" title="View details & units" variant="ghost" onPress={() => { const id = sel.id; setSel(null); router.push(`/equipment/${id}`); }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
