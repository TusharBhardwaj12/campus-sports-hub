import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { api, errMsg } from "@/src/api";
import { spacing, useTheme } from "@/src/theme";
import { Button, Field, Header, useToast, useUI } from "@/src/ui";

export default function ForgotPassword() {
  const { colors: c } = useTheme();
  const s = useUI();
  const toast = useToast();
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState("");

  const submit = async () => {
    if (identifier.trim().length < 3) return toast("Enter your college email or Student ID.", "error");
    setLoading(true);
    try {
      const r = await api<{ message: string }>("/auth/forgot-password", { method: "POST", body: { identifier: identifier.trim() } });
      setDone(r.message);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header back title="Reset password" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        <Text style={s.body}>Enter your college email or Student ID. We will send reset instructions to your registered college email.</Text>
        <Field testID="forgot-identifier-input" label="College email / Student ID" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" placeholder="you@college.edu" />
        {done ? <Text testID="forgot-success-message" style={{ color: c.success, fontWeight: "600" }}>{done}</Text> : null}
        <Button testID="forgot-submit-button" title="Send reset link" onPress={submit} loading={loading} />
      </KeyboardAwareScrollView>
    </View>
  );
}
