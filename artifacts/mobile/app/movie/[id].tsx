import Feather from "@expo/vector-icons/Feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@clerk/expo";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CastingControls from "@/components/CastingControls";
import { useColors } from "@/hooks/useColors";
import { MovieCard } from "@/components/MovieCard";
import { RemotePressable } from "@/components/RemotePressable";
import { isDownloadEligible, useDownloads } from "@/lib/downloads";
import { useUser } from "@/lib/user";
import { getOrCreateDeviceId } from "@/lib/device-id";
import {
  getGetFeaturedMoviesQueryKey,
  getGetMovieQueryKey,
  getGetUserSubscriptionQueryKey,
  getListMoviesQueryKey,
  useGetMovie,
  useGetRelatedMovies,
  useGetUserSubscription,
  useIncrementMovieView,
  useRecordMovieDownload,
  useStartMovieWatchSession,
  useUpdateMovieWatchSession,
} from "@workspace/api-client-react";

const RESUME_MIN_SECONDS = 5;
const RESUME_FINISHED_GAP_SECONDS = 30;
const RESUME_SAVE_INTERVAL_MS = 5_000;

function playbackPositionKey(
  viewerId: string | null,
  movieId: number,
  episode?: { season: number; episode: number },
): string {
  const mediaKey = episode ? `s${episode.season}-e${episode.episode}` : "movie";
  return `vitu.playback-position.v1:${viewerId ?? "guest"}:${movieId}:${mediaKey}`;
}

function parsePlaybackPosition(raw: string | null): number | null {
  try {
    const value = JSON.parse(raw ?? "null") as { seconds?: unknown } | null;
    return typeof value?.seconds === "number" && Number.isFinite(value.seconds) && value.seconds > 0
      ? value.seconds
      : null;
  } catch {
    return null;
  }
}

async function storePlaybackPosition(key: string, seconds: number, duration: number): Promise<void> {
  try {
    if (
      !Number.isFinite(seconds)
      || seconds < RESUME_MIN_SECONDS
      || (Number.isFinite(duration) && duration > 0 && seconds >= duration - RESUME_FINISHED_GAP_SECONDS)
    ) {
      await AsyncStorage.removeItem(key);
      return;
    }
    await AsyncStorage.setItem(key, JSON.stringify({ seconds }));
  } catch (error) {
    console.warn("Could not save playback position:", error);
  }
}

export default function MovieDetailsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height: screenHeight } = useWindowDimensions();
  const isTV = Platform.isTV;
  const params = useLocalSearchParams<{ id: string; autoplay?: string }>();
  const id = Number(params.id);
  const { user } = useUser();
  const { userId } = useAuth();
  const dls = useDownloads();
  const dlStatus = dls.statusFor(id);
  const queryClient = useQueryClient();
  const playbackParams = isTV ? { playbackMode: "tv" as const } : undefined;

  const movie = useGetMovie(id, playbackParams, {
    query: {
      enabled: !!id,
      queryKey: getGetMovieQueryKey(id, playbackParams),
      refetchInterval: (query) => {
        if (!isTV) return false;
        const current = query.state.data;
        if (!current) return false;
        const statuses = [
          current.streamingStatus,
          ...(current.seasons ?? []).flatMap((season) => season.episodes.map((item) => item.streamingStatus)),
        ];
        return statuses.some((status) => status === "pending" || status === "processing") ? 15_000 : false;
      },
    },
  });
  const relatedMovies = useGetRelatedMovies(id, { query: { enabled: !!id } as never });
  const sub = useGetUserSubscription(user?.id ?? 0, { query: { enabled: !!user?.id } as never });
  const incView = useIncrementMovieView({
    mutation: {
      onSuccess: () => Promise.all([
        queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
      ]),
    },
  });
  const recordDownload = useRecordMovieDownload();

  const [playing, setPlaying] = useState(false);
  const [episode, setEpisode] = useState<{
    season: number;
    episode: number;
    url: string;
    playbackUrl?: string | null;
  } | null>(null);
  const [tvPlayback, setTvPlayback] = useState<{ movieId: number; url: string } | null>(null);
  const viewRecorded = useRef(false);
  const autoPlayHandled = useRef<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (!episode || !movie.data?.seasons) return;
    const latestEpisode = movie.data.seasons
      .find((season) => season.season === episode.season)
      ?.episodes.find((item) => item.ep === episode.episode);
    if (
      latestEpisode?.streamingStatus !== "ready"
      || !latestEpisode.playbackUrl
      || latestEpisode.playbackUrl === episode.playbackUrl
    ) return;
    setEpisode((current) => current
      && current.season === episode.season
      && current.episode === episode.episode
      ? { ...current, playbackUrl: latestEpisode.playbackUrl }
      : current);
  }, [movie.data?.seasons, episode?.season, episode?.episode, episode?.playbackUrl]);

  useEffect(() => {
    if (!isTV || movie.data?.id !== id || !movie.data.playbackUrl) return;
    if (movie.data.streamingStatus === "ready" || tvPlayback?.movieId !== id) {
      setTvPlayback({ movieId: id, url: movie.data.playbackUrl });
    }
  }, [id, isTV, movie.data?.id, movie.data?.playbackUrl, movie.data?.streamingStatus, tvPlayback?.movieId]);

  const playableUri =
    dlStatus.state === "done"
      ? dlStatus.localUri
      : (isTV && tvPlayback?.movieId === id
          ? tvPlayback.url
          : (movie.data as (typeof movie.data & { playbackUrl?: string | null }) | undefined)?.playbackUrl)
        || movie.data?.videoUrl;
  const originalUri = dlStatus.state === "done" ? dlStatus.localUri : movie.data?.videoUrl;

  const onPlay = () => {
    if (!movie.data) return;
    if (!movie.data.isFree && !sub.data?.isSubscribed && dlStatus.state !== "done") {
      Alert.alert("Subscription required", "This movie requires an active subscription.", [
        { text: "Cancel", style: "cancel" },
        { text: "Subscribe", onPress: () => router.push("/subscribe") },
      ]);
      return;
    }
    if (!viewRecorded.current && id) {
      viewRecorded.current = true;
      void getOrCreateDeviceId()
        .then((deviceId) => incView.mutate({ id, data: { deviceId } }))
        .catch(() => {});
    }
    if (movie.data.isSeries && !episode) {
      const first = movie.data.seasons?.[0]?.episodes?.[0];
      if (first) setEpisode({
        season: movie.data.seasons?.[0]?.season ?? 1,
        episode: first.ep,
        url: first.url,
        playbackUrl: (first as { playbackUrl?: string | null }).playbackUrl,
      });
    }
    setPlaying(true);
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [id, playing]);

  useEffect(() => {
    if (params.autoplay !== "1" || !movie.data || movie.data.id !== id || sub.isLoading) return;
    const requestKey = `${id}:autoplay`;
    if (autoPlayHandled.current === requestKey) return;
    autoPlayHandled.current = requestKey;
    onPlay();
  }, [params.autoplay, movie.data, sub.isLoading, sub.data?.isSubscribed, dlStatus.state, id]);

  const onDownload = async () => {
    if (!movie.data) return;
    if (dlStatus.state === "done") {
      Alert.alert("Remove download?", `"${movie.data.title}" will be removed from your device.`, [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => dls.remove(id) },
      ]);
      return;
    }
    if (dlStatus.state === "downloading") return;

    if (!sub.data?.isSubscribed) {
      Alert.alert("Subscribe to download", "Downloads require an active subscription.", [
        { text: "Cancel", style: "cancel" },
        { text: "View plans", onPress: () => router.push("/subscribe") },
      ]);
      return;
    }
    if (!isDownloadEligible(sub.data.plan)) {
      Alert.alert(
        "Download unavailable",
        "Offline downloads are available with an active 3-day plan or longer.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "View plans", onPress: () => router.push("/subscribe") },
        ],
      );
      return;
    }
    let downloadUrl: string;
    try {
      const result = await recordDownload.mutateAsync({
        id,
        data: { videoUrl: episode?.url || movie.data.videoUrl },
      });
      downloadUrl = result.downloadUrl;
      if (user?.id) {
        void queryClient.invalidateQueries({ queryKey: getGetUserSubscriptionQueryKey(user.id) });
      }
    } catch {
      Alert.alert("Download unavailable", "Vitu couldn't verify your download access. Check your connection and try again.");
      return;
    }
    await dls.startDownload({
      id: movie.data.id,
      title: movie.data.title,
      imageUrl: movie.data.imageUrl,
      videoUrl: downloadUrl,
    });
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
        <RemotePressable onPress={() => router.back()} style={[styles.btn, { backgroundColor: colors.primary, marginTop: 16 }]}>
          <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Go back</Text>
        </RemotePressable>
      </View>
    );
  }

  const m = movie.data;

  const downloadIcon =
    dlStatus.state === "done" ? "check-circle"
      : dlStatus.state === "downloading" ? "loader"
        : "download";
  const downloadColor =
    dlStatus.state === "done" ? colors.primary
      : colors.foreground;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: insets.bottom + (isTV ? 48 : 32) }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, isTV && { height: Math.round(screenHeight * 0.56) }]}>
          {playing && (episode?.url || playableUri) ? (
            <PlayerView
              key={episode ? `${id}:s${episode.season}:e${episode.episode}` : `${id}:movie`}
              url={episode?.playbackUrl || episode?.url || playableUri!}
              title={episode ? `${m.title} — S${episode.season} E${episode.episode}` : m.title}
              poster={m.imageUrl}
              movieId={id}
              viewerId={userId ?? null}
              episode={episode ? { season: episode.season, episode: episode.episode } : undefined}
              entitled={m.isFree || !!sub.data?.isSubscribed}
              streamed={!episode && dlStatus.state !== "done"}
              downloadProgress={dlStatus.state === "downloading" ? dlStatus.progress : undefined}
              onClose={() => setPlaying(false)}
            />
          ) : (
            <>
              <Image source={m.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient
                colors={["rgba(10,15,10,0.4)", "transparent", colors.background]}
                style={StyleSheet.absoluteFill}
              />
              <RemotePressable
                onPress={() => router.back()}
                style={[styles.backBtn, { top: insets.top + 8 }, isTV && styles.tvBackBtn]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Feather name="arrow-left" size={22} color="#fff" />
              </RemotePressable>
              <View style={styles.playOverlay}>
                <RemotePressable
                  onPress={onPlay}
                  style={[styles.playCircle, { backgroundColor: colors.primary }, isTV && styles.tvPlayCircle]}
                  focusedStyle={{ borderRadius: 44 }}
                  accessibilityRole="button"
                  accessibilityLabel="Play movie"
                  hasTVPreferredFocus={isTV}
                >
                  <Feather name="play" size={28} color={colors.primaryForeground} style={{ marginLeft: 3 }} />
                </RemotePressable>
              </View>
            </>
          )}
        </View>

        <View style={{ paddingHorizontal: isTV ? 48 : 20, marginTop: isTV ? 28 : 16 }}>
          <View style={styles.titleRow}>
            {m.isFree ? (
              <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 10 }}>FREE</Text>
              </View>
            ) : null}
            {dlStatus.state === "done" ? (
              <View style={[styles.badge, { backgroundColor: colors.secondary, marginLeft: 6, flexDirection: "row", alignItems: "center", gap: 4 }]}>
                <Feather name="download" size={10} color={colors.primary} />
                <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 10 }}>OFFLINE</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.title, { color: colors.foreground, fontSize: isTV ? 40 : 26, lineHeight: isTV ? 48 : 30 }]}>{m.title}</Text>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {[m.year, m.genre, m.rating, m.duration].filter(Boolean).join("  ·  ")}
          </Text>
            {sub.data?.isSubscribed && isDownloadEligible(sub.data.plan) && sub.data.downloadLimit === null ? (
            <Text style={[styles.meta, { color: colors.primary, marginTop: 4 }]}>Unlimited downloads</Text>
          ) : sub.data?.isSubscribed
            && sub.data.downloadLimit !== undefined
            && sub.data.downloadLimit !== null
            && sub.data.downloadLimit > 0 ? (
            <Text style={[styles.meta, { color: colors.mutedForeground, marginTop: 4 }]}>
              {sub.data.downloadsRemaining} of {sub.data.downloadLimit} downloads left this pass
            </Text>
          ) : null}
          {m.vj ? <Text style={[styles.meta, { color: colors.primary, marginTop: 4 }]}>VJ {m.vj}</Text> : null}

          <View style={styles.actionRow}>
            <RemotePressable onPress={onPlay} style={[styles.actionBtn, { backgroundColor: colors.primary }]}>
              <Feather name="play" size={18} color={colors.primaryForeground} />
              <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", marginLeft: 8 }}>
                {playing ? "Restart" : "Watch"}
              </Text>
            </RemotePressable>
            {(dlStatus.state === "done" || (sub.data?.isSubscribed && isDownloadEligible(sub.data.plan))) && (
              <RemotePressable
                onPress={onDownload}
                style={[styles.actionBtnSec, { backgroundColor: colors.card, borderColor: colors.border }, isTV && styles.tvDownloadBtn]}
                accessibilityRole="button"
                accessibilityLabel={dlStatus.state === "done" ? "Remove download" : "Download movie"}
              >
                {dlStatus.state === "downloading" ? (
                  <ActivityIndicator color={colors.primary} size="small" />
                ) : (
                  <Feather name={downloadIcon} size={18} color={downloadColor} />
                )}
              </RemotePressable>
            )}
          </View>

          {dlStatus.state === "downloading" ? (
            <View style={{ marginTop: 12 }}>
              <View style={{ height: 4, backgroundColor: colors.card, borderRadius: 2, overflow: "hidden" }}>
                <View
                  style={{
                    height: "100%",
                    width: `${Math.round(dlStatus.progress * 100)}%`,
                    backgroundColor: colors.primary,
                  }}
                />
              </View>
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 6 }}>
                Downloading… {Math.round(dlStatus.progress * 100)}%
              </Text>
            </View>
          ) : null}
          {dlStatus.state === "error" ? (
            <Text style={{ color: colors.destructive, fontFamily: "Inter_500Medium", fontSize: 12, marginTop: 8 }}>
              {dlStatus.message}
            </Text>
          ) : null}

          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Synopsis</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{m.description}</Text>

          <View style={{ marginTop: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Related movies</Text>
            {relatedMovies.isLoading ? (
              <Text style={[styles.body, { color: colors.mutedForeground }]}>Finding related movies…</Text>
            ) : relatedMovies.isError ? (
              <Text style={[styles.body, { color: colors.mutedForeground }]}>Related movies couldn’t be loaded.</Text>
            ) : relatedMovies.data?.length ? (
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingRight: isTV ? 48 : 20, columnGap: isTV ? 20 : 12 }}
              >
                {relatedMovies.data.map((relatedMovie) => (
                  <MovieCard key={relatedMovie.id} movie={relatedMovie} width={isTV ? 190 : 132} />
                ))}
              </ScrollView>
            ) : (
              <Text style={[styles.body, { color: colors.mutedForeground }]}>No related movies found.</Text>
            )}
          </View>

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
                    <RemotePressable key={e.ep} onPress={() => {
                      if (!m.isFree && !sub.data?.isSubscribed) {
                        Alert.alert("Subscription required", "This series requires an active subscription.", [
                          { text: "Cancel", style: "cancel" },
                          { text: "Subscribe", onPress: () => router.push("/subscribe") },
                        ]);
                        return;
                      }
                      setEpisode({
                        season: s.season,
                        episode: e.ep,
                        url: e.url,
                        playbackUrl: (e as { playbackUrl?: string | null }).playbackUrl,
                      });
                      setPlaying(true);
                    }} style={[styles.episodeRow, { backgroundColor: colors.card, borderColor: colors.border }, isTV && styles.tvEpisodeRow]}>
                      <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", width: 26 }}>{e.ep}</Text>
                      <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", flex: 1 }}>{e.title}</Text>
                    </RemotePressable>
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

function resolvePlaybackUrl(url: string): string {
  if (!url.startsWith("/")) return url;
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  if (!domain) return url;
  return `${domain.startsWith("http") ? domain : `https://${domain}`}${url}`;
}

function PlayerView({
  url,
  title,
  poster,
  movieId,
  viewerId,
  episode,
  entitled,
  streamed,
  downloadProgress,
  onClose,
}: {
  url: string;
  title: string;
  poster?: string;
  movieId: number;
  viewerId: string | null;
  episode?: { season: number; episode: number };
  entitled: boolean;
  streamed: boolean;
  downloadProgress?: number;
  onClose: () => void;
}) {
  const colors = useColors();
  useEffect(() => {
    if (Platform.OS !== "android" || !Platform.isTV) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);
  const isHlsSource = /\.m3u8(?:$|[?#])/i.test(url);
  const isBrowserHls = Platform.OS === "web" && isHlsSource;
  // Keep Android's existing URL source unchanged; give iOS an explicit type
  // because signed URLs can make its automatic stream detection unreliable.
  const source = isBrowserHls
    ? null
    : Platform.OS === "ios"
      ? {
          uri: resolvePlaybackUrl(url),
          contentType: isHlsSource ? "hls" as const : "progressive" as const,
        }
      : resolvePlaybackUrl(url);
  const videoViewRef = useRef<React.ComponentRef<typeof VideoView> | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);

  const player = useVideoPlayer(source, (p) => {
    p.bufferOptions = {
      minBufferForPlayback: 2,
      preferredForwardBufferDuration: 10,
      waitsToMinimizeStalling: false,
    };
    p.allowsExternalPlayback = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const activePlaybackUrlRef = useRef(url);
  const startSession = useStartMovieWatchSession();
  const updateSession = useUpdateMovieWatchSession();
  const sessionId = useRef<string | null>(null);
  const heartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const playingRef = useRef(false);
  const castingRef = useRef(false);
  const playbackAttempted = useRef(false);
  const autoplayRetry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeLoadedRef = useRef(false);
  const resumeAppliedRef = useRef(false);
  const mediaReadyRef = useRef(false);
  const savedPositionRef = useRef<number | null>(null);
  const lastPositionSaveAtRef = useRef(0);
  const resumeKey = playbackPositionKey(viewerId, movieId, episode);

  const getCurrentPlaybackPosition = React.useCallback(() => {
    const view = videoViewRef.current as unknown as { nativeRef?: { current?: HTMLVideoElement | null } } | null;
    const browserVideo = isBrowserHls ? view?.nativeRef?.current : null;
    return browserVideo
      ? { seconds: browserVideo.currentTime, duration: browserVideo.duration }
      : { seconds: player.currentTime, duration: player.duration };
  }, [isBrowserHls, player]);

  const persistResumePosition = React.useCallback(() => {
    const { seconds, duration } = getCurrentPlaybackPosition();
    const keepPosition =
      Number.isFinite(seconds)
      && seconds >= RESUME_MIN_SECONDS
      && !(Number.isFinite(duration) && duration > 0 && seconds >= duration - RESUME_FINISHED_GAP_SECONDS);
    savedPositionRef.current = keepPosition ? seconds : null;
    return storePlaybackPosition(resumeKey, seconds, duration);
  }, [getCurrentPlaybackPosition, resumeKey]);

  const handlePlaybackReady = React.useCallback(() => {
    mediaReadyRef.current = true;
    if (!resumeLoadedRef.current) return;
    setIsReady(true);
    setPlaybackError(false);
    if (playbackAttempted.current) return;
    playbackAttempted.current = true;
    resumeAppliedRef.current = true;
    let restoredPosition = false;
    const savedSeconds = savedPositionRef.current;
    const view = videoViewRef.current as unknown as { nativeRef?: { current?: HTMLVideoElement | null } } | null;
    const browserVideo = isBrowserHls ? view?.nativeRef?.current : null;
    const duration = browserVideo?.duration ?? player.duration;
    if (
      savedSeconds !== null
      && (!Number.isFinite(duration) || duration <= 0 || savedSeconds < duration - RESUME_FINISHED_GAP_SECONDS)
    ) {
      if (browserVideo) browserVideo.currentTime = savedSeconds;
      else player.currentTime = savedSeconds;
      restoredPosition = true;
    } else if (savedSeconds !== null) {
      savedPositionRef.current = null;
      void AsyncStorage.removeItem(resumeKey).catch((error) => {
        console.warn("Could not clear completed playback position:", error);
      });
    }
    if (!restoredPosition && /\.m3u8(?:$|[?#])/i.test(activePlaybackUrlRef.current)) {
      if (browserVideo) browserVideo.currentTime = 0;
      else player.currentTime = 0;
    }
    player.play();
    if (Platform.OS === "web") {
      autoplayRetry.current = setTimeout(() => {
        autoplayRetry.current = null;
        if (!player.playing) {
          player.muted = true;
          player.play();
        }
      }, 700);
    }
  }, [isBrowserHls, player, resumeKey]);

  useEffect(() => {
    let cancelled = false;
    mediaReadyRef.current = false;
    resumeLoadedRef.current = false;
    resumeAppliedRef.current = false;
    savedPositionRef.current = null;
    activePlaybackUrlRef.current = url;
    lastPositionSaveAtRef.current = 0;
    playbackAttempted.current = false;
    setIsReady(false);
    setPlaybackError(false);
    if (autoplayRetry.current) clearTimeout(autoplayRetry.current);
    autoplayRetry.current = null;

    void AsyncStorage.getItem(resumeKey)
      .then((raw) => {
        if (!cancelled) savedPositionRef.current = parsePlaybackPosition(raw);
      })
      .catch((error) => {
        if (!cancelled) console.warn("Could not load playback position:", error);
      })
      .finally(() => {
        if (cancelled) return;
        resumeLoadedRef.current = true;
        if (mediaReadyRef.current || player.status === "readyToPlay") handlePlaybackReady();
      });

    return () => {
      cancelled = true;
      if (autoplayRetry.current) clearTimeout(autoplayRetry.current);
      autoplayRetry.current = null;
      if (resumeAppliedRef.current) void persistResumePosition();
    };
  }, [handlePlaybackReady, persistResumePosition, player, resumeKey, url]);

  useEffect(() => {
    if (!isBrowserHls) return;
    let disposed = false;
    let video: HTMLVideoElement | null = null;
    let destroyHls: (() => void) | null = null;
    const onCanPlay = () => handlePlaybackReady();
    const onTimeUpdate = () => {
      if (!resumeAppliedRef.current) return;
      const now = Date.now();
      const { seconds } = getCurrentPlaybackPosition();
      const saved = savedPositionRef.current ?? 0;
      if (
        now - lastPositionSaveAtRef.current < RESUME_SAVE_INTERVAL_MS
        && Math.abs(seconds - saved) < RESUME_SAVE_INTERVAL_MS / 1000
      ) {
        return;
      }
      lastPositionSaveAtRef.current = now;
      void persistResumePosition();
    };
    const onPause = () => {
      if (!resumeAppliedRef.current) return;
      lastPositionSaveAtRef.current = Date.now();
      void persistResumePosition();
    };
    const onEnded = () => {
      savedPositionRef.current = null;
      void AsyncStorage.removeItem(resumeKey).catch((error) => {
        console.warn("Could not clear completed playback position:", error);
      });
    };

    const attachHls = async () => {
      const { default: Hls } = await import("hls.js");
      if (disposed) return;
      const view = videoViewRef.current as unknown as { nativeRef?: { current?: HTMLVideoElement | null } } | null;
      video = view?.nativeRef?.current ?? null;
      if (!video) {
        setPlaybackError(true);
        return;
      }
      video.addEventListener("canplay", onCanPlay);
      video.addEventListener("timeupdate", onTimeUpdate);
      video.addEventListener("pause", onPause);
      video.addEventListener("ended", onEnded);

      const source = resolvePlaybackUrl(url);
      if (Hls.isSupported()) {
        const hls = new Hls({
          maxBufferLength: 10,
          maxMaxBufferLength: 10,
          backBufferLength: 10,
          startPosition: 0,
        });
        hls.on(Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(source));
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            setPlaybackError(true);
            setIsReady(false);
          }
        });
        destroyHls = () => hls.destroy();
        hls.attachMedia(video);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = source;
        video.load();
      } else {
        setPlaybackError(true);
      }
    };

    void attachHls().catch(() => {
      if (!disposed) setPlaybackError(true);
    });
    return () => {
      disposed = true;
      video?.removeEventListener("canplay", onCanPlay);
      video?.removeEventListener("timeupdate", onTimeUpdate);
      video?.removeEventListener("pause", onPause);
      video?.removeEventListener("ended", onEnded);
      destroyHls?.();
    };
  }, [getCurrentPlaybackPosition, handlePlaybackReady, isBrowserHls, persistResumePosition, resumeKey, url]);

  useEffect(() => {
    const subscription = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") {
        handlePlaybackReady();
      } else if (status === "error") {
        setPlaybackError(true);
        setIsReady(false);
      }
    });
    return () => subscription.remove();
  }, [handlePlaybackReady, player]);

  useEffect(() => {
    if (isBrowserHls) return;
    const subscription = player.addListener("timeUpdate", ({ currentTime }) => {
      if (!resumeAppliedRef.current) return;
      const now = Date.now();
      const saved = savedPositionRef.current ?? 0;
      if (
        now - lastPositionSaveAtRef.current < RESUME_SAVE_INTERVAL_MS
        && Math.abs(currentTime - saved) < RESUME_SAVE_INTERVAL_MS / 1000
      ) {
        return;
      }
      lastPositionSaveAtRef.current = now;
      void persistResumePosition();
    });
    return () => subscription.remove();
  }, [isBrowserHls, persistResumePosition, player]);

  useEffect(() => {
    const subscription = player.addListener("playToEnd", () => {
      savedPositionRef.current = null;
      void AsyncStorage.removeItem(resumeKey).catch((error) => {
        console.warn("Could not clear completed playback position:", error);
      });
    });
    return () => subscription.remove();
  }, [player, resumeKey]);

  const sendPlaying = React.useCallback(async (isPlaying: boolean) => {
    if (!entitled || !streamed) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (isPlaying && !sessionId.current) {
      try {
        const started = await startSession.mutateAsync({
          id: movieId,
          data: episode ?? {},
        });
        sessionId.current = started.sessionId;
        if (!playingRef.current) {
          await updateSession.mutateAsync({
            id: movieId,
            sessionId: started.sessionId,
            data: { isPlaying: false },
          });
          return;
        }
      } catch {
        return;
      }
    }
    if (sessionId.current) {
      try {
        await updateSession.mutateAsync({
          id: movieId,
          sessionId: sessionId.current,
          data: { isPlaying },
        });
      } catch {
        // A transient network failure should not interrupt playback.
      }
    }
  }, [entitled, streamed, movieId, episode, startSession, updateSession]);

  const handleCastingChange = React.useCallback((isCasting: boolean) => {
    castingRef.current = isCasting;
    if (isCasting) void sendPlaying(true);
  }, [sendPlaying]);

  useEffect(() => {
    const subscription = player.addListener("playingChange", ({ isPlaying }) => {
      const isActivelyPlaying = isPlaying || castingRef.current;
      playingRef.current = isActivelyPlaying;
      void sendPlaying(isActivelyPlaying);
      if (!isPlaying && resumeAppliedRef.current) {
        lastPositionSaveAtRef.current = Date.now();
        void persistResumePosition();
      }
      if (heartbeat.current) clearInterval(heartbeat.current);
      if (isActivelyPlaying) {
        heartbeat.current = setInterval(() => void sendPlaying(true), 15000);
      }
    });
    return () => {
      subscription.remove();
      if (heartbeat.current) clearInterval(heartbeat.current);
      if (sessionId.current) {
        void updateSession.mutateAsync({
          id: movieId,
          sessionId: sessionId.current,
          data: { isPlaying: false },
        }).catch(() => undefined);
      }
      try { player.pause(); } catch { /* ignore */ }
    };
  }, [player, sendPlaying, movieId, persistResumePosition, updateSession]);
  const downloadPercent = downloadProgress === undefined
    ? null
    : Math.round(Math.max(0, Math.min(1, downloadProgress)) * 100);
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsFullscreen
        allowsPictureInPicture
      />
      <CastingControls
        player={player}
        sourceUrl={resolvePlaybackUrl(url)}
        title={title}
        poster={poster ? resolvePlaybackUrl(poster) : undefined}
        onCastingChange={handleCastingChange}
      />
      {downloadPercent !== null ? (
        <View
          pointerEvents="none"
          accessible
          accessibilityLabel={`Offline download ${downloadPercent}%`}
          style={[
            styles.downloadProgressOverlay,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
            <Feather name="download" size={14} color={colors.primary} />
            <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 12, flex: 1, marginLeft: 8 }}>
              Saving offline
            </Text>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
              {downloadPercent}%
            </Text>
          </View>
          <View style={{ height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: colors.border }}>
            <View style={{ height: "100%", width: `${downloadPercent}%`, backgroundColor: colors.primary }} />
          </View>
        </View>
      ) : null}
      <RemotePressable
        onPress={onClose}
        style={[styles.closeBtn, Platform.isTV && styles.tvCloseBtn]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Close player"
      >
        <Feather name="x" size={22} color="#fff" />
      </RemotePressable>
    </View>
  );
}

const HERO_H = 280;

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: { width: "100%", height: HERO_H, backgroundColor: "#000", position: "relative" },
  backBtn: {
    position: "absolute", left: 12, width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", zIndex: 5,
  },
  tvBackBtn: { left: 28, width: 52, height: 52, borderRadius: 26 },
  closeBtn: {
    position: "absolute", top: 16, right: 16, width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", zIndex: 10,
  },
  tvCloseBtn: { top: 28, right: 28, width: 52, height: 52, borderRadius: 26 },
  bufferingOverlay: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.78)",
    zIndex: 8,
  },
  downloadProgressOverlay: {
    position: "absolute",
    top: Platform.isTV ? 72 : 60,
    left: 16,
    right: 16,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    zIndex: 9,
  },
  playOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  playCircle: { width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center" },
  tvPlayCircle: { width: 96, height: 96, borderRadius: 48 },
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
    width: 52, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1,
  },
  tvDownloadBtn: { width: 76, minHeight: 64 },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold", marginTop: 24, marginBottom: 6 },
  body: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 21 },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 },
  episodeRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 12,
    borderRadius: 8, borderWidth: 1, marginBottom: 6,
  },
  tvEpisodeRow: { minHeight: 64, paddingHorizontal: 20, paddingVertical: 16, marginBottom: 10 },
});
