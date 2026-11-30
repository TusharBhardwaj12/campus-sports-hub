import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg, imageUri } from "@/src/api";
import { useAuth } from "@/src/auth";
import { radius, spacing, useTheme } from "@/src/theme";
import { Button, Card, EmptyState, ErrorState, fmtDate, fmtSlot, Header, Ionicons, KV, Loading, localDate, Sheet, useToast, useUI } from "@/src/ui";
import { DateStrip, SlotGrid } from "@/src/pickers";

const NOTE: Record<string, string> = { BOOKED: "Booked", BLOCKED: "Blocked", MAINTENANCE: "Maintenance", PAST: "Past" };

export default function FacilityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [date, setDate] = useState(localDate(0));
  const [slot, setSlot] = useState("");
  const [done, setDone] = useState<any>(null);
  const f = useQuery({ queryKey: ["facility", id], queryFn: () => api(`/facilities/${id}`) });
  const slots = useQuery({ queryKey: ["fac-slots", id, date], queryFn: () => api(`/facilities/${id}/slots?date=${date}`) });
  const book = useMutation({
    mutationFn: () => api("/facility-bookings", { method: "POST", body: { facility_id: id, date, slot } }),
    onSuccess: (b) => { qc.invalidateQueries(); setSlot(""); setDone(b); },
    onError: (e) => { toast(errMsg(e), "error"); slots.refetch(); },
  });
  const fac = f.data;
  const list = (slots.data?.slots ?? []).filter((x: any) => x.state !== "PAST");
  const isStudent = user && user.role === "STUDENT";

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title={fac?.name ?? "Facility"} subtitle={fac?.location} />
      {f.isLoading ? <Loading /> : f.isError ? <ErrorState message={errMsg(f.error)} onRetry={f.refetch} /> : (
        <>
          <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl, gap: spacing.lg }}>
            <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
              <Image source={{ uri: imageUri(fac.image) }} style={{ width: "100%", aspectRatio: 1.9, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary }} contentFit="cover" />
              <Text style={s.body}>{fac.description}</Text>
              <Card style={{ paddingVertical: spacing.sm }}>
                <KV k="Capacity" v={`${fac.capacity} people`} />
                <KV k="Opening hours" v={`${fac.open_hour}:00 – ${fac.close_hour}:00`} />
                <KV k="Approval" v={fac.requires_approval ? "Required by admin" : "Instant confirmation"} />
              </Card>
            </View>
            <View style={{ gap: spacing.md }}>
              <Text style={[s.h3, { paddingHorizontal: spacing.lg }]}>Select date</Text>
              <DateStrip testIDPrefix="facility-date" value={date} onChange={(d) => { setDate(d); setSlot(""); }} />
            </View>
            <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
              <Text style={s.h3}>Available slots</Text>
              {slots.isLoading ? <Loading /> : slots.isError ? <ErrorState message={errMsg(slots.error) || "Unable to load schedule"} onRetry={slots.refetch} /> : list.length === 0 ? (
                <EmptyState icon="time-outline" title="No slots available for the selected date." />
              ) : (
                <SlotGrid testIDPrefix="facility-slot" value={slot} onChange={setSlot} slots={list.map((x: any) => ({ slot: x.slot, ok: x.state === "AVAILABLE", note: NOTE[x.state] }))} />
              )}
            </View>
          </ScrollView>
          {isStudent ? (
            <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border, gap: 6 }}>
              {slot ? <Text style={s.muted}>{fac.name} · {fmtDate(date)} · {fmtSlot(slot)}</Text> : null}
              <Button testID="facility-confirm-booking-button" title="Confirm Booking" disabled={!slot} loading={book.isPending} onPress={() => book.mutate()} />
            </View>
          ) : null}
        </>
      )}
      <Sheet testID="facility-booked-sheet" visible={!!done} onClose={() => setDone(null)} title={done?.status === "PENDING" ? "Booking requested" : "Booking confirmed"}>
        {done ? (
          <View style={{ gap: spacing.md }}>
            <View style={{ alignItems: "center", paddingVertical: spacing.md, gap: 6 }}>
              <Ionicons name={done.status === "PENDING" ? "hourglass" : "checkmark-circle"} size={60} color={done.status === "PENDING" ? c.warning : c.success} />
              <Text testID="facility-booking-code" style={{ fontSize: 22, fontWeight: "800", color: c.onSurface }}>{done.code}</Text>
            </View>
            <KV k="Facility" v={done.facility_name} />
            <KV k="When" v={`${fmtDate(done.date)}, ${fmtSlot(done.slot)}`} />
            <Button testID="facility-view-bookings-button" title="View My Bookings" onPress={() => { setDone(null); router.replace("/(student)/bookings"); }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
