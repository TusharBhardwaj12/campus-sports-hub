import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Switch, Text, View } from "react-native";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { DateStrip, SlotGrid } from "@/src/pickers";
import { Button, Card, ChipRow, EmptyState, ErrorState, fmtDate, fmtSlot, Header, Ionicons, Loading, localDate, Segmented, Sheet, StatusBadge, useToast, useUI } from "@/src/ui";

function BookingsList() {
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<any>(null);
  const q = useQuery({ queryKey: ["admin-bookings", status], queryFn: () => api(`/admin/bookings?status=${status}`) });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => api(`/admin/bookings/${id}/${action}`, { method: "POST", body: { reason: "" } }),
    onSuccess: () => { setConfirm(null); qc.invalidateQueries(); toast("Booking updated", "success"); },
    onError: (e) => { setConfirm(null); toast(errMsg(e), "error"); },
  });
  return (
    <View style={{ flex: 1 }}>
      <Sheet testID="admin-booking-confirm-sheet" visible={!!confirm} onClose={() => setConfirm(null)} title={confirm?.action === "reject" ? "Reject booking?" : "Cancel booking?"}>
        <Text style={[s.body, { marginBottom: spacing.lg }]}>{confirm?.b.facility_name} · {confirm?.b.student_name} · {confirm ? `${fmtDate(confirm.b.date)}, ${fmtSlot(confirm.b.slot)}` : ""}. The student will be notified.</Text>
        <View style={{ gap: spacing.sm }}>
          <Button testID="admin-booking-confirm-yes" title="Confirm" variant="danger" loading={act.isPending} onPress={() => act.mutate({ id: confirm.b.id, action: confirm.action })} />
          <Button testID="admin-booking-confirm-no" title="Go back" variant="outline" onPress={() => setConfirm(null)} />
        </View>
      </Sheet>
      <ChipRow testIDPrefix="admin-bookings-filter" value={status} onChange={setStatus} options={[{ label: "All", value: "" }, { label: "Pending", value: "PENDING" }, { label: "Confirmed", value: "CONFIRMED" }, { label: "Completed", value: "COMPLETED" }, { label: "Cancelled", value: "CANCELLED" }]} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <FlatList
          data={q.data}
          keyExtractor={(b: any) => b.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={c.brandPrimary} />}
          ListEmptyComponent={<EmptyState title="No bookings." />}
          renderItem={({ item: b }: any) => (
            <Card testID={`admin-booking-${b.code}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={s.h3}>{b.facility_name}</Text>
                <StatusBadge status={b.status} />
              </View>
              <Text style={s.muted}>{b.student_name} · {b.student_code} · {b.code}</Text>
              <Text style={s.body}>{fmtDate(b.date)} · {fmtSlot(b.slot)}</Text>
              {b.status === "PENDING" || b.status === "CONFIRMED" ? (
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  {b.status === "PENDING" ? <Button testID={`admin-booking-approve-${b.code}`} style={{ flex: 1, minHeight: 40 }} title="Approve" onPress={() => act.mutate({ id: b.id, action: "approve" })} /> : null}
                  {b.status === "PENDING" ? <Button testID={`admin-booking-reject-${b.code}`} style={{ flex: 1, minHeight: 40 }} title="Reject" variant="danger" onPress={() => setConfirm({ b, action: "reject" })} /> : null}
                  {b.status === "CONFIRMED" ? <Button testID={`admin-booking-cancel-${b.code}`} style={{ flex: 1, minHeight: 40 }} title="Cancel" variant="outline" onPress={() => setConfirm({ b, action: "cancel" })} /> : null}
                </View>
              ) : null}
            </Card>
          )}
        />
      )}
    </View>
  );
}

function FacilityAdmin() {
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const qc = useQueryClient();
  const [sel, setSel] = useState<any>(null);
  const [date, setDate] = useState(localDate(0));
  const [slot, setSlot] = useState("");
  const q = useQuery({ queryKey: ["facilities"], queryFn: () => api("/facilities") });
  const slots = useQuery({ queryKey: ["fac-slots", sel?.id, date], queryFn: () => api(`/facilities/${sel.id}/slots?date=${date}`), enabled: !!sel });
  const patch = useMutation({
    mutationFn: (body: any) => api(`/admin/facilities/${sel.id}`, { method: "PATCH", body }),
    onSuccess: (f) => { setSel(f); qc.invalidateQueries(); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const block = useMutation({
    mutationFn: (unblock: boolean) => unblock
      ? api(`/admin/facilities/${sel.id}/block?date=${date}&slot=${slot}`, { method: "DELETE" })
      : api(`/admin/facilities/${sel.id}/block`, { method: "POST", body: { date, slot, reason: "Blocked by admin" } }),
    onSuccess: () => { setSlot(""); slots.refetch(); toast("Slot updated", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const slotState = slots.data?.slots.find((x: any) => x.slot === slot)?.state;
  const Step = ({ label, k, testID }: { label: string; k: "open_hour" | "close_hour"; testID: string }) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
      <Text style={s.body}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable testID={`${testID}-minus`} onPress={() => patch.mutate({ [k]: sel[k] - 1 })} hitSlop={8}><Ionicons name="remove-circle" size={30} color={c.brandPrimary} /></Pressable>
        <Text style={{ fontWeight: "800", color: c.onSurface, minWidth: 48, textAlign: "center" }}>{sel[k]}:00</Text>
        <Pressable testID={`${testID}-plus`} onPress={() => patch.mutate({ [k]: sel[k] + 1 })} hitSlop={8}><Ionicons name="add-circle" size={30} color={c.brandPrimary} /></Pressable>
      </View>
    </View>
  );
  return (
    <>
      {q.isLoading ? <Loading /> : (
        <FlatList
          data={q.data}
          keyExtractor={(f: any) => f.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          renderItem={({ item: f }: any) => (
            <Card testID={`admin-facility-${f.id}`} onPress={() => { setSel(f); setSlot(""); }} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text style={s.h3}>{f.name}</Text>
                <Text style={s.muted}>{f.open_hour}:00–{f.close_hour}:00 · {f.requires_approval ? "Approval required" : "Instant"}</Text>
              </View>
              <StatusBadge status={f.status === "MAINTENANCE" ? "MAINTENANCE" : "AVAILABLE"} label={f.status} />
            </Card>
          )}
        />
      )}
      <Sheet testID="facility-admin-sheet" visible={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""}>
        {sel ? (
          <View style={{ gap: spacing.sm }}>
            <Step label="Opens" k="open_hour" testID="fac-open" />
            <Step label="Closes" k="close_hour" testID="fac-close" />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}>
              <Text style={s.body}>Maintenance period</Text>
              <Switch testID="fac-maintenance-switch" value={sel.status === "MAINTENANCE"} onValueChange={(v) => patch.mutate({ status: v ? "MAINTENANCE" : "ACTIVE" })} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}>
              <Text style={s.body}>Requires approval</Text>
              <Switch testID="fac-approval-switch" value={!!sel.requires_approval} onValueChange={(v) => patch.mutate({ requires_approval: v })} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />
            </View>
            <Text style={s.label}>Block / unblock a slot</Text>
            <View style={{ marginHorizontal: -spacing.lg }}><DateStrip testIDPrefix="fac-block-date" value={date} onChange={(d) => { setDate(d); setSlot(""); }} /></View>
            {slots.data ? <SlotGrid testIDPrefix="fac-block-slot" value={slot} onChange={setSlot} slots={slots.data.slots.filter((x: any) => x.state !== "PAST").map((x: any) => ({ slot: x.slot, ok: x.state === "AVAILABLE" || x.state === "BLOCKED", note: x.state === "AVAILABLE" ? undefined : x.state }))} /> : <Loading />}
            <Button testID="fac-block-button" title={slotState === "BLOCKED" ? "Unblock slot" : "Block slot"} disabled={!slot} loading={block.isPending} onPress={() => block.mutate(slotState === "BLOCKED")} />
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

export default function AdminBookings() {
  const { colors: c } = useTheme();
  const [tab, setTab] = useState("BOOKINGS");
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Bookings & Facilities" />
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Segmented testIDPrefix="admin-bookings-tab" value={tab} onChange={setTab} options={[{ label: "Bookings", value: "BOOKINGS" }, { label: "Facilities", value: "FACILITIES" }]} />
      </View>
      {tab === "BOOKINGS" ? <BookingsList /> : <FacilityAdmin />}
    </View>
  );
}
