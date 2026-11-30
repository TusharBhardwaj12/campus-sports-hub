import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { errMsg } from "@/src/api";
import { homeFor, useAuth } from "@/src/auth";
import { font, radius, spacing, useTheme } from "@/src/theme";
import { Button, Card, Field, Ionicons, useUI } from "@/src/ui";

const HERO = "https://static.prod-images.emergentagent.com/jobs/6cf5faa7-a9ff-4328-a9ee-0e5c1cd261e9/images/038dbdfb5dd2fe8a95e27d09f0dd98f479784a7976b8044eb7eebb65d155675d.jpeg";
const DEMO = [
  { role: "Student", id: "student@college.edu", pw: "Student@123" },
  { role: "Staff", id: "staff@college.edu", pw: "Staff@123" },
  { role: "Admin", id: "admin@college.edu", pw: "Admin@123" },
];

export default function Login() {
  const { login } = useAuth();
  const { colors: c } = useTheme();
  const s = useUI();
  const insets = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!identifier.trim() || !password) return setError("Enter your college email / Student ID and password.");
    setError("");
    setLoading(true);
    try {
      const u = await login(identifier.trim(), password, remember);
      router.replace(homeFor(u.role) as any);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAwareScrollView bottomOffset={24} style={{ flex: 1, backgroundColor: c.surface }} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
      <View style={{ height: 260 }}>
        <Image source={{ uri: HERO }} style={{ position: "absolute", inset: 0 } as any} contentFit="cover" />
        <LinearGradient colors={["rgba(6,95,70,0.35)", "rgba(17,24,39,0.92)"]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ flex: 1, justifyContent: "flex-end", padding: spacing.xl, paddingTop: insets.top }}>
          <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: "#10B981", alignItems: "center", justifyContent: "center", marginBottom: spacing.md }}>
            <Ionicons name="trophy" size={28} color="#FFFFFF" />
          </View>
          <Text style={{ color: "#FFFFFF", fontSize: 30, fontWeight: "800", letterSpacing: -0.6 }}>Campus Sports Hub</Text>
          <Text style={{ color: "#D1FAE5", fontSize: font.base, marginTop: 4 }}>Borrow gear & book courts — no ID card deposit.</Text>
        </View>
      </View>

      <View style={{ padding: spacing.xl, gap: spacing.lg }}>
        <Field testID="login-identifier-input" label="College email / Student ID" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" keyboardType="email-address" placeholder="you@college.edu or CS21B001" returnKeyType="next" />
        <View>
          <Field testID="login-password-input" label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} placeholder="••••••••" returnKeyType="go" onSubmitEditing={submit} />
          <Pressable testID="login-toggle-password" onPress={() => setShow(!show)} style={{ position: "absolute", right: 8, bottom: 4, width: 44, height: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Show password">
            <Ionicons name={show ? "eye-off" : "eye"} size={20} color={c.muted} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Switch testID="login-remember-switch" value={remember} onValueChange={setRemember} trackColor={{ true: c.brandPrimary, false: c.surfaceTertiary }} />
            <Text style={s.body}>Remember me</Text>
          </View>
          <Pressable testID="login-forgot-password-link" onPress={() => router.push("/forgot-password")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: c.brandPrimary, fontWeight: "700" }}>Forgot password?</Text>
          </Pressable>
        </View>
        {error ? (
          <View testID="login-error" style={{ backgroundColor: c.errorSoft, padding: spacing.md, borderRadius: radius.md, flexDirection: "row", gap: 8 }}>
            <Ionicons name="alert-circle" size={18} color={c.error} />
            <Text style={{ color: c.error, flex: 1, fontWeight: "600" }}>{error}</Text>
          </View>
        ) : null}
        <Button testID="login-submit-button" title="Log in" icon="log-in-outline" onPress={submit} loading={loading} />

        <Card style={{ gap: spacing.sm, borderStyle: "dashed", borderColor: c.warning }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="construct-outline" size={16} color={c.warning} />
            <Text style={{ color: c.warning, fontWeight: "800", fontSize: font.sm, letterSpacing: 0.5 }}>DEVELOPMENT CREDENTIALS</Text>
          </View>
          <Text style={s.muted}>Tap to fill a seeded demo account.</Text>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            {DEMO.map((d) => (
              <Pressable key={d.role} testID={`demo-login-${d.role.toLowerCase()}`} onPress={() => { setIdentifier(d.id); setPassword(d.pw); setError(""); }} style={{ flex: 1, minHeight: 44, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontWeight: "700", color: c.onSurface }}>{d.role}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
        <Text style={[s.muted, { textAlign: "center" }]}>College SSO sign-in coming soon.</Text>
      </View>
    </KeyboardAwareScrollView>
  );
}
