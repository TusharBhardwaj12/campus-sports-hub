import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, Switch, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Card, EmptyState, ErrorState, Field, IconButton, Loading, SearchBar, Segmented, Sheet, StatusBadge, useToast, useUI } from "@/src/ui";

const PERMS = ["issue", "return", "inventory_status", "manual_override", "fines_collect", "reports"];

function StaffList() {
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const qc = useQueryClient();
  const [add, setAdd] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [sel, setSel] = useState<any>(null);
  const q = useQuery({ queryKey: ["admin-staff"], queryFn: () => api("/admin/staff") });
  const create = useMutation({
    mutationFn: () => api("/admin/staff", { method: "POST", body: form }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-staff"] }); setAdd(false); setForm({ name: "", email: "", password: "", phone: "" }); toast("Staff added", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const update = useMutation({
    mutationFn: (body: any) => api(`/admin/staff/${sel.id}`, { method: "PATCH", body }),
    onSuccess: (u) => { qc.invalidateQueries({ queryKey: ["admin-staff"] }); setSel(u); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/staff/${sel.id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-staff"] }); setSel(null); toast("Staff removed", "info"); },
    onError: (e) => toast(errMsg(e), "error"),
  });

  return (
    <>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <FlatList
          data={q.data}
          keyExtractor={(u: any) => u.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
          ListHeaderComponent={<Button testID="staff-add-button" title="Add staff member" icon="person-add-outline" variant="secondary" onPress={() => setAdd(true)} style={{ marginBottom: spacing.sm }} />}
          ListEmptyComponent={<EmptyState title="No staff yet." />}
          renderItem={({ item: u }: any) => (
            <Card testID={`staff-row-${u.staff_id}`} onPress={() => setSel(u)} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Image source={{ uri: u.avatar }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceTertiary }} />
              <View style={{ flex: 1 }}>
                <Text style={s.h3}>{u.name}</Text>
                <Text style={s.muted}>{u.email} · {(u.permissions ?? []).length} permissions</Text>
              </View>
              <StatusBadge status={u.status} />
            </Card>
          )}
        />
      )}
      <Sheet testID="staff-add-sheet" visible={add} onClose={() => setAdd(false)} title="Add staff">
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
          <Field testID="staff-name-input" label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} />
          <Field testID="staff-email-input" label="Email" value={form.email} autoCapitalize="none" keyboardType="email-address" onChangeText={(v) => setForm({ ...form, email: v })} />
          <Field testID="staff-password-input" label="Temporary password (min 8)" value={form.password} secureTextEntry onChangeText={(v) => setForm({ ...form, password: v })} />
          <Field testID="staff-phone-input" label="Phone" value={form.phone} keyboardType="phone-pad" onChangeText={(v) => setForm({ ...form, phone: v })} />
          <Button testID="staff-create-button" title="Create staff account" loading={create.isPending} onPress={() => create.mutate()} />
        </KeyboardAwareScrollView>
      </Sheet>
      <Sheet testID="staff-edit-sheet" visible={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""}>
        {sel ? (
          <View style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}>
              <Text style={s.h3}>Active</Text>
              <Switch testID="staff-active-switch" value={sel.status === "ACTIVE"} onValueChange={(v) => update.mutate({ active: v })} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />
            </View>
            <Text style={s.label}>Permissions</Text>
            {PERMS.map((p) => {
              const on = (sel.permissions ?? []).includes(p);
              return (
                <View key={p} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 40 }}>
                  <Text style={s.body}>{p.replace("_", " ")}</Text>
                  <Switch testID={`staff-perm-${p}`} value={on} onValueChange={(v) => update.mutate({ permissions: v ? [...(sel.permissions ?? []), p] : sel.permissions.filter((x: string) => x !== p) })} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />
                </View>
              );
            })}
            <Button testID="staff-remove-button" title="Remove staff" variant="danger" loading={remove.isPending} onPress={() => remove.mutate()} />
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

function StudentList() {
  const { colors: c } = useTheme();
  const s = useUI();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["admin-students", term], queryFn: () => api(`/admin/students?q=${encodeURIComponent(term)}&limit=100`) });
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <SearchBar testID="students-search-input" value={q} onChangeText={setQ} placeholder="Search by name, Student ID, email" />
      </View>
      {r.isLoading ? <Loading /> : r.isError ? <ErrorState message={errMsg(r.error)} onRetry={r.refetch} /> : (
        <FlatList
          data={r.data.items}
          keyExtractor={(u: any) => u.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { r.refetch(); }} tintColor={c.brandPrimary} />}
          ListHeaderComponent={<Text style={[s.muted, { marginBottom: 4 }]}>{r.data.total} students</Text>}
          ListEmptyComponent={<EmptyState title="No students found." />}
          renderItem={({ item: u }: any) => (
            <Card testID={`student-row-${u.student_id}`} onPress={() => router.push(`/admin/student/${u.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Image source={{ uri: u.avatar }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceTertiary }} />
              <View style={{ flex: 1 }}>
                <Text style={s.h3}>{u.name}</Text>
                <Text style={s.muted}>{u.student_id} · {u.department}</Text>
                <Text style={s.muted}>{u.active_loans} active · ₹{u.outstanding_fine} due</Text>
              </View>
              <StatusBadge status={u.status} />
            </Card>
          )}
        />
      )}
    </View>
  );
}

export default function People() {
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState("STUDENTS");
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={s.h1}>Users</Text>
          <IconButton testID="people-search-button" label="Search" icon="search" onPress={() => router.push("/admin/search")} />
        </View>
        <Segmented testIDPrefix="people-tab" value={tab} onChange={setTab} options={[{ label: "Students", value: "STUDENTS" }, { label: "Staff", value: "STAFF" }]} />
      </View>
      {tab === "STUDENTS" ? <StudentList /> : <StaffList />}
    </View>
  );
}
