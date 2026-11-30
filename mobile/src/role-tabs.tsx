import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Redirect, Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import React from "react";
import { Platform } from "react-native";

import { homeFor, Role, useAuth } from "@/src/auth";
import { Loading, IconName } from "@/src/ui";
import { useTheme } from "@/src/theme";

export type TabDef = { name: string; title: string; icon: IconName; sf: string };

const isIOS26 = Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;

export function RoleTabs({ role, tabs }: { role: Role; tabs: TabDef[] }) {
  const { user } = useAuth();
  const { colors: c } = useTheme();
  if (user === null) return <Loading />;
  if (user === false) return <Redirect href="/login" />;
  if (user.role !== role) return <Redirect href={homeFor(user.role) as any} />;

  if (isIOS26) {
    return (
      <NativeTabs tintColor={c.brandPrimary}>
        {tabs.map((t) => (
          <NativeTabs.Trigger key={t.name} name={t.name}>
            <NativeTabs.Trigger.Icon sf={t.sf as any} />
            <NativeTabs.Trigger.Label>{t.title}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.brandPrimary,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontWeight: "700", fontSize: 11 },
        tabBarStyle: { backgroundColor: c.surfaceSecondary, borderTopColor: c.border, ...(Platform.OS === "web" ? { height: 64 } : {}) },
        tabBarItemStyle: { alignSelf: "center" },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarButtonTestID: `tab-${t.name}`,
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={(focused ? t.icon : `${t.icon}-outline`) as any} size={24} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
