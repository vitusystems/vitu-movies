import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Platform,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { formatBytes, useDownloads } from "@/lib/downloads";

export default function DownloadsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    downloads,
    totalBytes,
    remove,
    folderReady,
    syncing,
    syncError,
    connectFolder,
    syncFolder,
  } = useDownloads();
  const list = Object.values(downloads).sort((a, b) => b.downloadedAt - a.downloadedAt);

  const folderCard = (
    <View style={[styles.syncCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.syncCopy}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>
          Device folder
        </Text>
        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, marginTop: 4 }}>
          {folderReady
            ? "Keep Vitu downloads and compatible videos in sync with this device."
            : "Set up a Vitu Movies folder to sync downloads with your device."}
        </Text>
        {folderReady && (
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4 }}>
            {Platform.OS === "ios"
              ? "Files app · On My iPhone · Vitu Movies"
              : "Vitu Movies inside the folder you selected"}
          </Text>
        )}
        {!!syncError && (
          <Text accessibilityRole="alert" style={{ color: colors.destructive, fontFamily: "Inter_500Medium", fontSize: 12, marginTop: 7 }}>
            {syncError}
          </Text>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={syncing}
        onPress={async () => {
          try {
            if (!folderReady) await connectFolder();
            await syncFolder();
          } catch {
            // The provider keeps a visible explanation in the folder card.
          }
        }}
        style={({ pressed }) => [
          styles.syncButton,
          { backgroundColor: colors.primary, opacity: pressed || syncing ? 0.75 : 1 },
        ]}
      >
        {syncing
          ? <ActivityIndicator size="small" color={colors.primaryForeground} />
          : <Feather name={folderReady ? "refresh-cw" : "folder"} size={16} color={colors.primaryForeground} />}
        <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
          {syncing ? "Syncing" : folderReady ? "Sync now" : "Set up"}
        </Text>
      </Pressable>
    </View>
  );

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
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>{folderCard}</View>
          <View style={[styles.center, { padding: 32 }]}>
            <Feather name="download-cloud" size={48} color={colors.mutedForeground} />
            <Text style={{ color: colors.foreground, marginTop: 16, fontFamily: "Inter_600SemiBold", fontSize: 16 }}>
              No downloads yet
            </Text>
            <Text style={{ color: colors.mutedForeground, marginTop: 6, textAlign: "center", fontFamily: "Inter_400Regular", lineHeight: 20 }}>
              Downloaded movies and compatible videos in your device folder will appear here.
            </Text>
            <Pressable
              onPress={() => router.replace("/")}
              style={[styles.btn, { backgroundColor: colors.primary, marginTop: 20 }]}
            >
              <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Browse movies</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(d) => String(d.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={
            <View style={{ paddingTop: 4, paddingBottom: 12 }}>
              {folderCard}
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 12, paddingTop: 12 }}>
                {list.length} {list.length === 1 ? "video" : "videos"} · {formatBytes(totalBytes)}
              </Text>
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(item.localOnly ? `/download-player/${item.id}` : `/movie/${item.id}`)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              {item.imageUrl
                ? <Image source={item.imageUrl} style={styles.thumb} contentFit="cover" />
                : (
                  <View style={[styles.thumbPlaceholder, { backgroundColor: colors.muted }]}>
                    <Feather name="film" size={22} color={colors.mutedForeground} />
                  </View>
                )}
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text numberOfLines={1} style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 4 }}>
                  {item.localOnly ? "Device video" : "Downloaded movie"} · {formatBytes(item.sizeBytes)}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  Alert.alert("Remove download?", `"${item.title}" will be removed from your device folder.`, [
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
  syncCard: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderWidth: 1, borderRadius: 12, padding: 12, gap: 12,
  },
  syncCopy: { flex: 1 },
  syncButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 9, gap: 7,
  },
  row: {
    flexDirection: "row", alignItems: "center",
    padding: 10, borderRadius: 12, borderWidth: 1,
  },
  thumb: { width: 56, height: 80, borderRadius: 6, backgroundColor: "#000" },
  thumbPlaceholder: {
    width: 56, height: 80, borderRadius: 6, alignItems: "center", justifyContent: "center",
  },
});
