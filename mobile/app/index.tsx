import { Redirect } from "expo-router";

import { homeFor, useAuth } from "@/src/auth";
import { Loading } from "@/src/ui";
import { useTheme } from "@/src/theme";
import { View } from "react-native";

export default function Index() {
  const { user } = useAuth();
  const { colors } = useTheme();
  if (user === null)
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface, justifyContent: "center" }}>
        <Loading label="Starting Campus Sports Hub…" />
      </View>
    );
  if (user === false) return <Redirect href="/login" />;
  return <Redirect href={homeFor(user.role) as any} />;
}
