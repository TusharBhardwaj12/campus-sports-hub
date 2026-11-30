import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, apiUpload, errMsg, imageUri } from "@/src/api";
import { radius, spacing, useTheme } from "@/src/theme";
import { Button, Chip, Field, Header, Loading, useToast, useUI } from "@/src/ui";

const CATS = ["Cricket", "Football", "Basketball", "Badminton", "Tennis", "Volleyball", "Other"];
const CONDS = ["New", "Good", "Fair", "Worn"];

export default function EquipmentForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const existing = useQuery({ queryKey: ["equipment", id], queryFn: () => api(`/equipment/${id}`), enabled: !!id });
  const [f, setF] = useState({ name: "", category: "Football", description: "", quantity: "5", location: "", condition: "Good", fine_rate: "", borrow_duration_hours: "2", usage_instructions: "" });
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const e = existing.data;
    if (e) setF({ name: e.name, category: e.category, description: e.description ?? "", quantity: String(e.quantity), location: e.location, condition: e.condition ?? "Good", fine_rate: e.fine_rate ? String(e.fine_rate) : "", borrow_duration_hours: String(e.borrow_duration_hours ?? 2), usage_instructions: e.usage_instructions ?? "" });
  }, [existing.data]);

  const save = useMutation({
    mutationFn: () => {
      const body: any = { ...f, fine_rate: f.fine_rate ? Number(f.fine_rate) : null, borrow_duration_hours: Number(f.borrow_duration_hours) || 2 };
      if (id) {
        delete body.quantity;
        return api(`/equipment/${id}`, { method: "PUT", body });
      }
      return api("/equipment", { method: "POST", body: { ...body, quantity: Number(f.quantity) } });
    },
    onSuccess: () => { qc.invalidateQueries(); toast(id ? "Equipment updated" : "Equipment added", "success"); router.back(); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const upload = useMutation({
    mutationFn: (a: ImagePicker.ImagePickerAsset) => apiUpload(`/equipment/${id}/image`, { uri: a.uri, mimeType: a.mimeType ?? "image/jpeg", name: a.fileName ?? "equipment.jpg" }),
    onSuccess: () => { qc.invalidateQueries(); toast("Image uploaded", "success"); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const pickImage = async () => {
    const cur = await ImagePicker.getMediaLibraryPermissionsAsync();
    let ok = cur.granted;
    if (!ok && cur.canAskAgain) {
      const r = await ImagePicker.requestMediaLibraryPermissionsAsync();
      ok = r.granted;
      if (!ok && !r.canAskAgain) setBlocked(true);
    } else if (!ok) setBlocked(true);
    if (!ok) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (!res.canceled) upload.mutate(res.assets[0]);
  };
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  if (id && existing.isLoading) return <View style={{ flex: 1, backgroundColor: c.surface }}><Header back title="Edit equipment" /><Loading /></View>;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title={id ? "Edit equipment" : "Add equipment"} />
      <KeyboardAwareScrollView bottomOffset={100} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.lg, paddingBottom: spacing.xl }}>
        {id ? (
          <View style={{ gap: spacing.sm }}>
            <Image source={{ uri: imageUri(existing.data?.image) }} style={{ width: "100%", height: 160, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary }} contentFit="cover" />
            <Button testID="equipment-upload-image-button" title="Upload image" icon="image-outline" variant="outline" loading={upload.isPending} onPress={pickImage} />
            {blocked ? <Button testID="equipment-image-open-settings" title="Open Settings to allow photos" variant="ghost" onPress={() => Linking.openSettings()} /> : null}
          </View>
        ) : null}
        <Field testID="eq-form-name" label="Name" value={f.name} onChangeText={set("name")} placeholder="e.g. Football" />
        <View>
          <Text style={s.label}>Category</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATS.map((x) => <Chip key={x} testID={`eq-form-category-${x.toLowerCase()}`} label={x} selected={f.category === x} onPress={() => setF({ ...f, category: x })} />)}
          </View>
        </View>
        {!id ? <Field testID="eq-form-quantity" label="Quantity" value={f.quantity} onChangeText={set("quantity")} keyboardType="number-pad" /> : <Text style={s.muted}>Change quantity from the inventory list (+/− unit).</Text>}
        <Field testID="eq-form-location" label="Location" value={f.location} onChangeText={set("location")} placeholder="e.g. Sports Room A" />
        <View>
          <Text style={s.label}>Condition</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CONDS.map((x) => <Chip key={x} testID={`eq-form-condition-${x.toLowerCase()}`} label={x} selected={f.condition === x} onPress={() => setF({ ...f, condition: x })} />)}
          </View>
        </View>
        <Field testID="eq-form-fine-rate" label="Late fine per hour (₹, blank = default)" value={f.fine_rate} onChangeText={set("fine_rate")} keyboardType="number-pad" />
        <Field testID="eq-form-duration" label="Borrowing duration (hours)" value={f.borrow_duration_hours} onChangeText={set("borrow_duration_hours")} keyboardType="number-pad" />
        <Field testID="eq-form-description" label="Description" value={f.description} onChangeText={set("description")} multiline />
        <Field testID="eq-form-instructions" label="Usage instructions" value={f.usage_instructions} onChangeText={set("usage_instructions")} multiline />
      </KeyboardAwareScrollView>
      <View style={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border }}>
        <Button testID="eq-form-save-button" title={id ? "Save changes" : "Add equipment"} loading={save.isPending} disabled={f.name.length < 2 || f.location.length < 2} onPress={() => save.mutate()} />
      </View>
    </View>
  );
}
