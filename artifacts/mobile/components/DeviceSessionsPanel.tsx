import Feather from "@expo/vector-icons/Feather";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { customFetch } from "@workspace/api-client-react";

interface DeviceSession {
  sessionId: string;
  userAgent: string | null;
  state: "active" | "blocked" | "revoked";
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

interface DeviceSessionsResponse {
  devices: DeviceSession[];
  maxDevices: number | null;
  activeCount: number;
  currentState: DeviceSession["state"];
}

function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const mobile = /android|iphone|ipad|mobile/i.test(userAgent);
  const browser = /edg\//i.test(userAgent) ? "Edge"
    : /firefox\//i.test(userAgent) ? "Firefox"
      : /chrome\//i.test(userAgent) ? "Chrome"
        : /safari\//i.test(userAgent) ? "Safari"
          : "Browser";
  return `${mobile ? "Mobile" : "Computer"} · ${browser}`;
}

export function DeviceSessionsPanel() {
  const colors = useColors();
  const [data, setData] = useState<DeviceSessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await customFetch<DeviceSessionsResponse>("/api/users/me/devices");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load signed-in devices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activateCurrent = async () => {
    setBusy(true);
    try {
      await customFetch("/api/users/me/devices/current/activate", { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "This device could not be activated.");
    } finally {
      setBusy(false);
    }
  };

  const removeDevice = (device: DeviceSession) => {
    Alert.alert(
      "Remove device access?",
      `${deviceLabel(device.userAgent)} will no longer be able to use this account.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await customFetch(
                  `/api/users/me/devices/${encodeURIComponent(device.sessionId)}`,
                  { method: "DELETE" },
                );
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not remove this device.");
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const allowance = data?.maxDevices === null
    ? "Unlimited devices"
    : `${data?.activeCount ?? 0} of ${data?.maxDevices ?? "—"} devices in use`;

  return (
    <View style={{ marginTop: 24 }}>
      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 1, marginBottom: 8, paddingHorizontal: 4 }}>
        SIGNED-IN DEVICES
      </Text>
      <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16 }}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>Manage devices</Text>
        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 4 }}>
          {allowance}. Remove an old device to free a slot.
        </Text>

        {data?.currentState === "blocked" && (
          <View style={{ backgroundColor: colors.background, borderRadius: 10, padding: 12, marginTop: 12 }}>
            <Text style={{ color: colors.foreground, fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19 }}>
              This device is over your plan's limit. Remove another device, then activate this one.
            </Text>
            <Pressable
              onPress={() => void activateCurrent()}
              disabled={busy}
              style={{ marginTop: 10, alignSelf: "flex-start", backgroundColor: colors.primary, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, opacity: busy ? 0.6 : 1 }}
            >
              <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>Activate this device</Text>
            </Pressable>
          </View>
        )}

        {data?.currentState === "revoked" && (
          <Text style={{ color: colors.destructive, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 12 }}>
            Access for this device was removed. Sign out and sign in again to start a new session.
          </Text>
        )}

        {error ? (
          <Text accessibilityRole="alert" style={{ color: colors.destructive, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 12 }}>{error}</Text>
        ) : null}
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 14 }} />
        ) : (
          <View style={{ marginTop: 8 }}>
            {(data?.devices ?? []).map((device, index) => (
              <View
                key={device.sessionId}
                style={{ borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.border, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <Feather name={device.isCurrent ? "smartphone" : "monitor"} size={17} color={device.state === "active" ? colors.primary : colors.mutedForeground} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", fontSize: 13 }}>
                    {device.isCurrent ? "This device" : deviceLabel(device.userAgent)}
                    {device.isCurrent ? " · Current" : ""}
                  </Text>
                  <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
                    Last active {new Date(device.lastSeenAt).toLocaleString()}
                  </Text>
                  {device.state !== "active" ? (
                    <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2, textTransform: "capitalize" }}>{device.state}</Text>
                  ) : null}
                </View>
                {data?.currentState !== "revoked" && !device.isCurrent && device.state !== "revoked" ? (
                  <Pressable onPress={() => removeDevice(device)} disabled={busy} hitSlop={8}>
                    <Text style={{ color: colors.destructive, fontFamily: "Inter_500Medium", fontSize: 12 }}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {!data?.devices.length ? (
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 12 }}>No signed-in devices found.</Text>
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}