import Feather from "@expo/vector-icons/Feather";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { useDownloads } from "@/lib/downloads";

export default function DownloadPlayerScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const movie = useDownloads().downloads[Number(rawId)];
  const player = useVideoPlayer(movie?.localUri ?? null);

  useEffect(() => {
    if (movie?.localUri) player.play();
  }, [movie?.localUri, player]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10}>
          <Feather name="arrow-left" size={23} color={colors.foreground} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>
          {movie?.title ?? "Downloaded video"}
        </Text>
        <View style={{ width: 23 }} />
      </View>
      {movie?.localUri ? (
        <VideoView
          player={player}
          nativeControls
          contentFit="contain"
          style={styles.video}
        />
      ) : (
        <View style={styles.unavailable}>
          <Feather name="alert-circle" size={36} color={colors.mutedForeground} />
          <Text style={{ color: colors.foreground, marginTop: 12, fontFamily: "Inter_600SemiBold", fontSize: 16 }}>
            Video unavailable
          </Text>
          <Text style={{ color: colors.mutedForeground, marginTop: 6, textAlign: "center", fontFamily: "Inter_400Regular" }}>
            Sync the device folder to update this download.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    minHeight: 52, paddingHorizontal: 16, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between",
  },
  title: { flex: 1, marginHorizontal: 16, textAlign: "center", fontFamily: "Inter_600SemiBold", fontSize: 16 },
  video: { flex: 1, width: "100%" },
  unavailable: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
});
