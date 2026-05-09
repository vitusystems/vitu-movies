import { Stack } from "expo-router";
import React from "react";

export default function VjLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#0a0f0a" } }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="index" />
      <Stack.Screen name="movies" />
      <Stack.Screen name="upload" />
      <Stack.Screen name="withdrawals" />
    </Stack>
  );
}
