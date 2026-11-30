import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { DateStrip, SlotGrid } from "@/src/pickers";
import { Button, Card, EmptyState, ErrorState, fmtDate, fmtSlot, Header, Ionicons, KV, Loading, localDate, Sheet, useToast, useUI } from "@/src/ui";

export default function Reserve() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [date, setDate] = useState(localDate(0));
  const [slot, setSlot] = useState("");
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState<any>(null);

  const eq = useQuery({ queryKey: ["equipment", id], queryFn: () => api(`/equipment/${id}`) });
  const slots = useQuery({ queryKey: ["eq-slots", id, date], queryFn: () => api(`/equipment/${id}/slots?date=${date}`) });
  const reserve = useMutation({
    mutationFn: () => api("/reservations", { method: "POST", body: { equipment_id: id, quantity: qty, date, slot } }),
    onSuccess: (r) => { qc.invalidateQueries(); setDone(r); },
    onError: (e) => { toast(errMsg(e), "error"); slots.refetch(); eq.refetch(); },
  });

  const e = eq.data;
  const maxQ = e ? Math.min(e.max_quantity, e.available_quantity) : 1;
  const available = (slots.data?.slots ?? []).filter((x: any) => x.available);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Reserve equipment" subtitle={e?.name} />
      {eq.isLoading ? <Loading /> : eq.isError ? <ErrorState message={errMsg(eq.error)} onRetry={eq.refetch} /> : (
        <>
          <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl, gap: spacing.lg }}>
            <View style={{ paddingHorizontal: spacing.lg }}>
              <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View>
                  <Text style={s.h3}>Quantity</Text>
                  <Text style={s.muted}>{e.available_quantity} available now</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <Pressable testID="reserve-qty-minus" onPress={() => setQty(Math.max(1, qty - 1))} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Decrease quantity">
                    <Ionicons name="remove" size={22} color={c.onSurface} />
                  </Pressable>
                  <Text testID="reserve-qty-value" style={{ fontSize: 22, fontWeight: "800", color: c.onSurface, minWidth: 24, textAlign: "center" }}>{qty}</Text>
                  <Pressable testID="reserve-qty-plus" onPress={() => setQty(Math.min(Math.max(1, maxQ), qty + 1))} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Increase quantity">
                    <Ionicons name="add" size={22} color={c.onBrandTertiary} />
                  </Pressable>
                </View>
              </Card>
            </View>
            <View style={{ gap: spacing.md }}>
              <Text style={[s.h3, { paddingHorizontal: spacing.lg }]}>Date</Text>
              <DateStrip testIDPrefix="reserve-date" value={date} onChange={(d) => { setDate(d); setSlot(""); }} />
            </View>
            <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
              <Text style={s.h3}>Time slot</Text>
              {slots.isLoading ? <Loading /> : slots.isError ? <ErrorState message={errMsg(slots.error)} onRetry={slots.refetch} /> : available.length === 0 ? (
                <EmptyState icon="time-outline" title="No slots available for the selected date." message="Try another date." />
              ) : (
                <SlotGrid testIDPrefix="reserve-slot" value={slot} onChange={setSlot} slots={available.map((x: any) => ({ slot: x.slot, ok: true }))} />
              )}
            </View>
          </ScrollView>
          <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border, gap: 6 }}>
            {slot ? <Text style={s.muted}>{e.name} ×{qty} · {fmtDate(date)} · {fmtSlot(slot)}</Text> : null}
            <Button testID="reserve-confirm-button" title="Confirm Reservation" disabled={!slot || e.available_quantity < 1} loading={reserve.isPending} onPress={() => reserve.mutate()} />
          </View>
        </>
      )}
      <Sheet testID="reservation-confirmed-sheet" visible={!!done} onClose={() => { setDone(null); router.back(); }} title="Reservation Confirmed">
        {done ? (
          <View style={{ gap: spacing.md }}>
            <View style={{ alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md }}>
              <Ionicons name="checkmark-circle" size={64} color={c.success} />
              <Text testID="reservation-confirmed-id" style={{ fontSize: 24, fontWeight: "800", color: c.onSurface }}>{done.reservation.code}</Text>
            </View>
            <KV k="Equipment" v={`${done.reservation.equipment_name} ×${done.reservation.quantity}`} />
            <KV k="When" v={`${fmtDate(done.reservation.date)}, ${fmtSlot(done.reservation.slot)}`} />
            <Button testID="reservation-view-token-button" title="View QR Token" icon="qr-code" onPress={() => { const t = done.token.id; setDone(null); router.replace(`/token/${t}`); }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
