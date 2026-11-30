import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, ErrorState, Field, Header, Loading, useToast } from "@/src/ui";

const FIELDS: { k: string; l: string }[] = [
  { k: "grace_minutes", l: "Grace period (minutes)" },
  { k: "late_fine_per_hour", l: "Late fine per hour (₹)" },
  { k: "minor_damage_fine", l: "Minor damage fine (₹)" },
  { k: "damage_fine", l: "Damage fine (₹)" },
  { k: "lost_fine", l: "Lost fine (₹ per item)" },
  { k: "default_borrow_hours", l: "Default borrow duration (hours)" },
  { k: "borrow_now_window_minutes", l: "Borrow Now pickup window (minutes)" },
  { k: "cancel_cutoff_minutes", l: "Facility cancellation cutoff (minutes)" },
  { k: "block_threshold", l: "Block borrowing above outstanding (₹)" },
];

export default function Rules() {
  const { colors: c } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["fine-rules"], queryFn: () => api("/admin/fine-rules") });
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    if (q.data) setF(Object.fromEntries(FIELDS.map((x) => [x.k, String(q.data[x.k] ?? "")])));
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api("/admin/fine-rules", { method: "PUT", body: Object.fromEntries(FIELDS.map((x) => [x.k, Number(f[x.k]) || 0])) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["fine-rules"] }); toast("Fine rules saved", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Fine rules & policy" subtitle="Stored in database · applies to new returns" />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={q.refetch} /> : (
        <>
          <KeyboardAwareScrollView bottomOffset={100} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.md, paddingBottom: spacing.xl }}>
            {FIELDS.map((x) => (
              <Field key={x.k} testID={`rule-${x.k}`} label={x.l} value={f[x.k] ?? ""} onChangeText={(v) => setF({ ...f, [x.k]: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" />
            ))}
          </KeyboardAwareScrollView>
          <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border }}>
            <Button testID="rules-save-button" title="Save rules" loading={save.isPending} onPress={() => save.mutate()} />
          </View>
        </>
      )}
    </View>
  );
}
