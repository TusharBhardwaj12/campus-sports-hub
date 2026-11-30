import { View } from "react-native";

import { ProfileScreen } from "@/src/profile-screen";
import { useTheme } from "@/src/theme";
import { Header } from "@/src/ui";

export default function Account() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header back title="Profile" />
      <ProfileScreen embedded />
    </View>
  );
}
