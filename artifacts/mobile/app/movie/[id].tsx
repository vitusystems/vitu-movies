import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { useUser } from "@/lib/user";
import {
  useGetMovie,
  useGetUserSubscription,
  useIncrementMovieView,
  useRecordMovieDownload,
} from "@workspace/api-client-react";

export default function MovieDetailsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const { user } = useUser();

  const movie = useGetMovie(id, { query: { enabled: !!id } as never });
  const sub = useGetUserSubscription(user?.id ?? 0, { query: { enabled: !!user?.id } as never });
  const incView = useIncrementMovieView();
  const recordDownload = useRecordMovieDownload();

  const [playing, setPlaying] = useState(false);
  const viewRecorded = useRef(false);

  const onPlay = () => {
    if (!movie.data) return;
    if (!movie.data.isFree && !sub.data?.isSubscribed) {
      Alert.alert(
        "Subscription required",
        "This movie requires an active subscription. Subscribe now to watch.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Subscribe", onPress: () => router.push("/subscribe") },
        ],
      );
      return;
    }
    if (!viewRecorded.current && id) {
      incView.mutate({ id });
      viewRecorded.current = true;
    }
    setPlaying(true);
  };

  const onDownload = () => {
    if (!movie.data) return;
    if (!sub.data?.isSubscribed) {
      Alert.alert(
        "Subscription required",
        "Downloads are available for subscribers only.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Subscribe", onPress: () => router.push("/subscribe") },
        ],
      );
      return;
    }
    if (id) recordDownload.mutate({ id });
    Alert.alert(
      "Download",
      "Downloads are best done from a desktop browser. We've recorded your request.",
    );
  };

  if (movie.isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (movie.isError || !movie.data) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: 24 }]}>
        <Feather name="alert-circle" size={36} color={colors.mutedForeground} />
        <Text style={{ color: colors.foreground, marginTop: 12, fontFamily: "Inter_600SemiBold" }}>Movie not found</Text>
        <Pressable onPress={() => router.back()} style={[styles.btn, { backgroundColor: colors.primary, marginTop: 16 }]}>
          <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const m = movie.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero / player */}
        <View style={styles.hero}>
          {playing ? (
            <PlayerView url={m.videoUrl} onClose={() => setPlaying(false)} />
          ) : (
            <>
              <Image source={m.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient
                colors={["rgba(10,15,10,0.4)", "transparent", colors.background]}
                style={StyleSheet.absoluteFill}
              />
              <Pressable
                onPress={() => router.back()}
                style={[styles.backBtn, { top: insets.top + 8 }]}
                hitSlop={8}
              >
                <Feather name="arrow-left" size={22} color="#fff" />
              </Pressable>
              <Pressable onPress={onPlay} style={styles.playOverlay}>
                <View style={[styles.playCircle, { backgroundColor: colors.primary }]}>
                  <Feather name="play" size={28} color={colors.primaryForeground} style={{ marginLeft: 3 }} />
                </View>
              </Pressable>
            </>
          )}
        </View>

        {/* Title block */}
        <View style={{ paddingHorizontal: 20, marginTop: 16 }}>
          <View style={styles.titleRow}>
            {m.isFree ? (
              <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 10 }}>FREE</Text>
              </View>
            ) : null}
            {m.isSeries ? (
              <View style={[styles.badge, { backgroundColor: colors.secondary, marginLeft: 6 }]}>
                <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold", fontSize: 10 }}>SERIES</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.title, { color: colors.foreground }]}>{m.title}</Text>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {[m.year, m.genre, m.rating, m.duration].filter(Boolean).join("  ·  ")}
          </Text>
          {m.vj ? (
            <Text style={[styles.meta, { color: colors.primary, marginTop: 4 }]}>VJ {m.vj}</Text>
          ) : null}

          <View style={styles.actionRow}>
            <Pressable onPress={onPlay} style={[styles.actionBtn, { backgroundColor: colors.primary }]}>
              <Feather name="play" size={18} color={colors.primaryForeground} />
              <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", marginLeft: 8 }}>
                {playing ? "Restart" : "Watch"}
              </Text>
            </Pressable>
            <Pressable onPress={onDownload} style={[styles.actionBtnSec, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Feather name="download" size={18} color={colors.foreground} />
            </Pressable>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Synopsis</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{m.description}</Text>

          {m.actors ? (
            <>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Cast</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{m.actors}</Text>
            </>
          ) : null}

          {m.isSeries && Array.isArray(m.seasons) ? (
            <View style={{ marginTop: 12 }}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Episodes</Text>
              {m.seasons.map((s) => (
                <View key={s.season} style={{ marginTop: 8 }}>
                  <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14, marginBottom: 6 }}>
                    Season {s.season}
                  </Text>
                  {s.episodes.map((e) => (
                    <View
                      key={e.ep}
                      style={[styles.episodeRow, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", width: 26 }}>
                        {e.ep}
                      </Text>
                      <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", flex: 1 }}>
                        {e.title}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function PlayerView({ url, onClose }: { url: string; onClose: () => void }) {
  const player = useVideoPlayer(url, (p) => {
    p.play();
  });

  useEffect(() => {
    return () => {
      try { player.pause(); } catch { /* ignore */ }
    };
  }, [player]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsFullscreen
        allowsPictureInPicture
      />
      <Pressable onPress={onClose} style={[styles.closeBtn]} hitSlop={8}>
        <Feather name="x" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}

const HERO_H = 280;

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: {
    width: "100%",
    height: HERO_H,
    backgroundColor: "#000",
    position: "relative",
  },
  backBtn: {
    position: "absolute",
    left: 12,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center", justifyContent: "center",
    zIndex: 5,
  },
  closeBtn: {
    position: "absolute",
    top: 16, right: 16,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center", justifyContent: "center",
    zIndex: 10,
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center", justifyContent: "center",
  },
  playCircle: {
    width: 70, height: 70, borderRadius: 35,
    alignItems: "center", justifyContent: "center",
  },
  titleRow: { flexDirection: "row" },
  badge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4 },
  title: { fontSize: 26, fontFamily: "Inter_700Bold", marginTop: 8, lineHeight: 30 },
  meta: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 6 },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 18 },
  actionBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingVertical: 14, borderRadius: 10,
  },
  actionBtnSec: {
    width: 52, alignItems: "center", justifyContent: "center",
    borderRadius: 10, borderWidth: 1,
  },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold", marginTop: 24, marginBottom: 6 },
  body: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 21 },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 },
  episodeRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 12,
    borderRadius: 8, borderWidth: 1, marginBottom: 6,
  },
});
