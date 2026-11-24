import { BlurView } from "expo-blur";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { Tabs } from "expo-router";
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import Feather from "@expo/vector-icons/Feather";
import React from "react";
import { Platform, StyleSheet, View } from "react-native";

import { useColors } from "@/hooks/useColors";

function NativeTabLayout() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <Icon sf={{ default: "house", selected: "house.fill" }} />
        <Label>Home</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="subscribe">
        <Icon sf={{ default: "crown", selected: "crown.fill" }} />
        <Label>Plans</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="translated">
        <Icon sf="captions.bubble" />
        <Label>Translated</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="clear-copies">
        <Icon sf="film" />
        <Label>Clear copies</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Icon sf={{ default: "person", selected: "person.fill" }} />
        <Label>Profile</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function ClassicTabLayout() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";
  const isWeb = Platform.OS === "web";

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarPosition: Platform.isTV ? "left" : "bottom",
        tabBarLabelPosition: Platform.isTV ? "beside-icon" : "below-icon",
        tabBarItemStyle: Platform.isTV ? { minHeight: 64 } : undefined,
        tabBarStyle: {
          position: Platform.isTV ? "relative" : "absolute",
          backgroundColor: isIOS ? "transparent" : colors.background,
          borderTopWidth: Platform.isTV ? 0 : 1,
          borderTopColor: Platform.isTV ? "transparent" : colors.border,
          borderRightWidth: Platform.isTV ? 1 : 0,
          borderRightColor: colors.border,
          elevation: 0,
          ...(Platform.isTV ? { width: 208, paddingHorizontal: 10, paddingVertical: 20 } : {}),
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
          ),
        tabBarLabelStyle: {
          fontFamily: "Inter_500Medium",
          fontSize: Platform.isTV ? 15 : 10,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="subscribe"
        options={{
          title: "Plans",
          tabBarIcon: ({ color }) => <Feather name="award" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="translated"
        options={{
          title: "Translated",
          tabBarIcon: ({ color }) => <Feather name="globe" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="clear-copies"
        options={{
          title: "Clear copies",
          tabBarIcon: ({ color }) => <Feather name="film" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color} />,
        }}
      />
      <Tabs.Screen name="search" options={{ href: null }} />
    </Tabs>
  );
}

export default function TabLayout() {
  if (isLiquidGlassAvailable()) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}
