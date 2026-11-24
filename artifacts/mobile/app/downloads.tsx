import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { formatBytes, useDownloads } from "@/lib/downloads";

export default function DownloadsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { downloads, totalBytes, remove } = useDownloads();
  const list = Object.values(downloads).sort((a, b) => b.downloadedAt - a.downloadedAt);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Feather name="arrow-left" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Downloads</Text>
        <View style={{ width: 24 }} />
      </View>

      {list.length === 0 ? (
        <View style={[styles.center, { padding: 32 }]}>
          <Feather name="download-cloud" size={48} color={colors.mutedForeground} />
          <Text style={{ color: colors.foreground, marginTop: 16, fontFamily: "Inter_600SemiBold", fontSize: 16 }}>
            No downloads yet
          </Text>
          <Text style={{ color: colors.mutedForeground, marginTop: 6, textAlign: "center", fontFamily: "Inter_400Regular", lineHeight: 20 }}>
            Subscribers on the 3-day pass and above can download movies for offline watching.
          </Text>
          <Pressable
            onPress={() => router.replace("/")}
            style={[styles.btn, { backgroundColor: colors.primary, marginTop: 20 }]}
          >
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Browse movies</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
            {list.length} {list.length === 1 ? "movie" : "movies"} · {formatBytes(totalBytes)}
          </Text>
          <FlatList
            data={list}
            keyExtractor={(d) => String(d.id)}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => router.push(`/movie/${item.id}`)}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Image source={item.imageUrl} style={styles.thumb} contentFit="cover" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text numberOfLines={1} style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 4 }}>
                    {formatBytes(item.sizeBytes)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    Alert.alert("Remove download?", `"${item.title}" will be removed from your device.`, [
                      { text: "Cancel", style: "cancel" },
                      { text: "Remove", style: "destructive", onPress: () => remove(item.id) },
                    ]);
                  }}
                  hitSlop={8}
                  style={{ padding: 8 }}
                >
                  <Feather name="trash-2" size={18} color={colors.mutedForeground} />
                </Pressable>
              </Pressable>
            )}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12,
  },
  title: { fontSize: 18, fontFamily: "Inter_700Bold" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  btn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 10 },
  row: {
    flexDirection: "row", alignItems: "center",
    padding: 10, borderRadius: 12, borderWidth: 1,
  },
  thumb: { width: 56, height: 80, borderRadius: 6, backgroundColor: "#000" },
});
