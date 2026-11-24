import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { RemotePressable } from "@/components/RemotePressable";
import type { Movie } from "@workspace/api-client-react";

const posterPlaceholder = require("@/assets/images/hero-placeholder.png");

export function formatMovieCount(count: number): string {
  if (count < 1_000) return String(count);
  if (count < 1_000_000) return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
}

interface Props {
  movie: Movie;
  width?: number;
}

export function MovieCard({ movie, width = 130 }: Props) {
  const colors = useColors();
  const router = useRouter();
  const height = Math.round(width * 1.5);

  const onPress = () => {
    if (process.env.EXPO_OS !== "web") {
      Haptics.selectionAsync().catch(() => undefined);
    }
    router.push(`/movie/${movie.id}?autoplay=1`);
  };

  return (
    <RemotePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${movie.title}, ${movie.genre}, ${movie.year}`}
      style={({ pressed }) => [{ width, opacity: pressed ? 0.85 : 1 }]}
    >
      <View
        style={[
          styles.imgWrap,
          {
            width,
            height,
            backgroundColor: colors.card,
            borderRadius: 10,
          },
        ]}
      >
        <Image
          source={movie.imageUrl}
          placeholder={posterPlaceholder}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={200}
        />
        {movie.isFree ? (
          <View style={[styles.badge, { backgroundColor: colors.primary }]}>
            <Text style={[styles.badgeText, { color: colors.primaryForeground }]}>FREE</Text>
          </View>
        ) : null}
        {movie.isSeries ? (
          <View style={[styles.badge, styles.badgeRight, { backgroundColor: "rgba(0,0,0,0.7)" }]}>
            <Text style={[styles.badgeText, { color: "#fff" }]}>SERIE</Text>
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>
        {movie.title}
      </Text>
      <Text numberOfLines={1} style={[styles.meta, { color: colors.mutedForeground }]}>
        {movie.genre} · {movie.year}
      </Text>
      <View style={styles.metricsRow}>
        <View style={styles.metric} accessible accessibilityLabel={`${formatMovieCount(movie.viewCount)} views`}>
          <Feather name="eye" size={11} color={colors.mutedForeground} />
          <Text numberOfLines={1} style={[styles.metricText, { color: colors.mutedForeground }]}>
            {formatMovieCount(movie.viewCount)}
          </Text>
        </View>
        <View style={styles.metric} accessible accessibilityLabel={`${formatMovieCount(movie.likeCount)} likes`}>
          <Feather name="heart" size={11} color={colors.mutedForeground} />
          <Text numberOfLines={1} style={[styles.metricText, { color: colors.mutedForeground }]}>
            {formatMovieCount(movie.likeCount)}
          </Text>
        </View>
      </View>
    </RemotePressable>
  );
}

const styles = StyleSheet.create({
  imgWrap: {
    overflow: "hidden",
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeRight: { left: undefined, right: 6 },
  badgeText: { fontSize: 9, fontFamily: "Inter_700Bold", letterSpacing: 0.5 },
  title: { marginTop: 8, fontFamily: "Inter_600SemiBold", fontSize: 13 },
  meta: { marginTop: 2, fontFamily: "Inter_400Regular", fontSize: 11 },
  metricsRow: { flexDirection: "row", flexWrap: "wrap", columnGap: 8, rowGap: 3, marginTop: 6 },
  metric: { flexDirection: "row", alignItems: "center", gap: 3 },
  metricText: { fontFamily: "Inter_400Regular", fontSize: 9 },
});
