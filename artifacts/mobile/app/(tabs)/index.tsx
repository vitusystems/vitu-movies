import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { formatMovieCount, MovieCard } from "@/components/MovieCard";
import { RemotePressable } from "@/components/RemotePressable";
import {
  getGetFeaturedMoviesQueryKey,
  getListMoviesQueryKey,
  useGetFeaturedMovies,
  useListGenres,
  useListMovies,
  type Movie,
} from "@workspace/api-client-react";

const heroPlaceholder = require("@/assets/images/hero-placeholder.png");

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isTV = Platform.isTV;

  const featured = useGetFeaturedMovies({
    query: {
      queryKey: getGetFeaturedMoviesQueryKey(),
      refetchInterval: 15_000,
      refetchIntervalInBackground: false,
      refetchOnMount: "always",
    },
  });
  const genres = useListGenres();
  const movies = useListMovies(undefined, {
    query: {
      queryKey: getListMoviesQueryKey(),
      refetchInterval: 15_000,
      refetchIntervalInBackground: false,
      refetchOnMount: "always",
    },
  });

  const [refreshing, setRefreshing] = useState(false);

  const moviesByGenre = useMemo(() => {
    const map: Record<string, Movie[]> = {};
    const list = movies.data?.movies ?? [];
    for (const m of list) {
      if (!map[m.genre]) map[m.genre] = [];
      map[m.genre]!.push(m);
    }
    return map;
  }, [movies.data]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([featured.refetch(), genres.refetch(), movies.refetch()]);
    setRefreshing(false);
  };

  const isLoading = featured.isLoading || movies.isLoading;
  const isError = featured.isError || movies.isError;

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: 24 }]}>
        <Feather name="wifi-off" size={36} color={colors.mutedForeground} />
        <Text style={{ color: colors.foreground, marginTop: 12, fontFamily: "Inter_600SemiBold" }}>
          Couldn&apos;t load movies
        </Text>
        <Text style={{ color: colors.mutedForeground, marginTop: 4, textAlign: "center", fontFamily: "Inter_400Regular" }}>
          Check your connection and try again.
        </Text>
        <RemotePressable
          onPress={onRefresh}
          style={[styles.btn, { backgroundColor: colors.primary, marginTop: 16 }]}
        >
          <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Retry</Text>
        </RemotePressable>
      </View>
    );
  }

  const featuredList = featured.data ?? [];
  const genreList = (genres.data ?? []).filter((g) => moviesByGenre[g]?.length);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + (isTV ? 40 : 100) }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={[styles.headerRow, isTV && styles.headerRowTV]}>
        <Text style={[styles.brand, { color: colors.primary, fontSize: isTV ? 32 : 24 }]}>VITU</Text>
        <RemotePressable
          onPress={() => router.push("/search")}
          style={[styles.iconBtn, { backgroundColor: colors.card }]}
          accessibilityRole="button"
          accessibilityLabel="Search movies"
        >
          <Feather name="search" size={18} color={colors.foreground} />
        </RemotePressable>
      </View>

      {/* Featured Hero */}
      {featuredList.length > 0 ? (
        <FeaturedHero movies={featuredList} screenWidth={screenWidth} screenHeight={screenHeight} isTV={isTV} />
      ) : null}

      {/* Genre rails */}
      <View style={[styles.browseHeader, isTV && styles.browseHeaderTV]}>
        <View>
          <Text style={[styles.browseTitle, { color: colors.foreground, fontSize: isTV ? 32 : 23 }]}>Browse Library</Text>
          <Text style={[styles.browseSubtitle, { color: colors.mutedForeground }]}>
            Stories worth staying up for
          </Text>
        </View>
        <RemotePressable
          onPress={() => router.push("/search")}
          style={[styles.browseSearch, { backgroundColor: colors.card, borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="Search movies"
        >
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11 }}>
            Search
          </Text>
        </RemotePressable>
      </View>

      {genreList.map((g) => (
        <View key={g} style={{ marginTop: isTV ? 36 : 28 }}>
          <View style={[styles.railHeader, isTV && styles.railHeaderTV]}>
            <Text style={[styles.railTitle, { color: colors.foreground, fontSize: isTV ? 24 : 17 }]}>{g}</Text>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: isTV ? 16 : 12 }}>
              {moviesByGenre[g]!.length}
            </Text>
          </View>
          <FlatList
            horizontal
            data={moviesByGenre[g]!}
            keyExtractor={(m) => String(m.id)}
            renderItem={({ item }) => <MovieCard movie={item} width={isTV ? 190 : 130} />}
            ItemSeparatorComponent={() => <View style={{ width: isTV ? 22 : 12 }} />}
            contentContainerStyle={{ paddingHorizontal: isTV ? 40 : 16 }}
            showsHorizontalScrollIndicator={false}
          />
        </View>
      ))}

      {genreList.length === 0 ? (
        <View style={[styles.center, { padding: 32 }]}>
          <Feather name="film" size={36} color={colors.mutedForeground} />
          <Text style={{ color: colors.mutedForeground, marginTop: 12, fontFamily: "Inter_500Medium" }}>
            No movies yet. Check back soon.
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function FeaturedHero({
  movies,
  screenWidth,
  screenHeight,
  isTV,
}: {
  movies: Movie[];
  screenWidth: number;
  screenHeight: number;
  isTV: boolean;
}) {
  const colors = useColors();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const heroH = isTV ? Math.round(screenHeight * 0.68) : Math.round(screenWidth * 1.1);

  return (
    <View style={{ marginTop: isTV ? 12 : 12, height: heroH }}>
      <FlatList
        horizontal
        pagingEnabled
        data={movies}
        keyExtractor={(m) => String(m.id)}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
          setIndex(i);
        }}
          renderItem={({ item, index: movieIndex }) => (
          <RemotePressable
            onPress={() => router.push(`/movie/${item.id}?autoplay=1`)}
            hasTVPreferredFocus={isTV && movieIndex === 0}
            style={({ pressed }) => [
              { width: screenWidth, height: heroH, opacity: pressed ? 0.96 : 1 },
              isTV ? { paddingHorizontal: 32 } : null,
            ]}
          >
            <Image
              source={item.imageUrl}
              placeholder={heroPlaceholder}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={300}
            />
            <LinearGradient
              colors={["transparent", "rgba(10,15,10,0.5)", colors.background]}
              style={[StyleSheet.absoluteFill]}
            />
            <View style={[styles.heroFooter, isTV && styles.heroFooterTV]}>
              {item.isFree ? (
                <View style={[styles.heroBadge, { backgroundColor: colors.primary }]}>
                  <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 10 }}>
                    FREE
                  </Text>
                </View>
              ) : null}
              <View style={styles.heroMeta}>
                {[item.year, item.rating, item.duration].filter(Boolean).map((value, i) => (
                  <View key={`${value}-${i}`} style={[styles.heroMetaPill, { backgroundColor: "rgba(74,222,128,0.18)" }]}>
                    <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold", fontSize: 10 }}>
                      {value}
                    </Text>
                  </View>
                ))}
                {item.vj ? (
                  <View style={[styles.heroMetaPill, { backgroundColor: "rgba(255,255,255,0.16)" }]}>
                    <Text style={{ color: "#fff", fontFamily: "Inter_500Medium", fontSize: 10 }}>VJ: {item.vj}</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={2} style={[styles.heroTitle, { color: "#fff", fontSize: isTV ? 42 : 26, lineHeight: isTV ? 48 : 30 }]}>
                {item.title}
              </Text>
              <Text numberOfLines={2} style={[styles.heroDesc, { color: "#d4d4d4", fontSize: isTV ? 17 : 13, lineHeight: isTV ? 24 : 18 }]}>
                {item.description}
              </Text>
              <View style={styles.heroActions}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    borderRadius: 10,
                    backgroundColor: colors.primary,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }} accessible accessibilityLabel={`${formatMovieCount(item.viewCount)} views`}>
                    <Feather name="eye" size={15} color={colors.primaryForeground} />
                    <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
                      {formatMovieCount(item.viewCount)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }} accessible accessibilityLabel={`${formatMovieCount(item.likeCount)} likes`}>
                    <Feather name="heart" size={15} color={colors.primaryForeground} />
                    <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
                      {formatMovieCount(item.likeCount)}
                    </Text>
                  </View>
                </View>
                {!item.isFree ? (
                  <RemotePressable
                    onPress={() => router.push("/subscribe")}
                    style={[styles.playBtn, { backgroundColor: "rgba(255,255,255,0.15)" }]}
                  >
                    <Feather name="credit-card" size={16} color="#fff" />
                    <Text style={{ color: "#fff", fontFamily: "Inter_600SemiBold", marginLeft: 6 }}>
                      Subscribe
                    </Text>
                  </RemotePressable>
                ) : null}
              </View>
            </View>
          </RemotePressable>
        )}
      />
      <View style={styles.dots}>
        {movies.map((_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              { backgroundColor: i === index ? colors.primary : "rgba(255,255,255,0.3)" },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerRowTV: { paddingHorizontal: 40, paddingVertical: 20 },
  brand: { fontSize: 24, fontFamily: "Inter_700Bold", letterSpacing: 2 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
  },
  heroFooter: {
    position: "absolute",
    left: 0, right: 0, bottom: 0,
    padding: 20,
    paddingBottom: 28,
  },
  heroFooterTV: { paddingHorizontal: 56, paddingBottom: 44 },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  heroMetaPill: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 4 },
  heroBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    marginBottom: 8,
  },
  heroTitle: { fontSize: 26, fontFamily: "Inter_700Bold", lineHeight: 30 },
  heroDesc: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 6, lineHeight: 18 },
  heroActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  dots: {
    position: "absolute",
    bottom: 12,
    left: 0, right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  railHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  railHeaderTV: { paddingHorizontal: 40, marginBottom: 18 },
  railTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  browseHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginTop: 28,
    marginBottom: 4,
  },
  browseHeaderTV: { paddingHorizontal: 40, marginTop: 36, marginBottom: 8 },
  browseTitle: { fontSize: 23, fontFamily: "Inter_700Bold", letterSpacing: -0.4 },
  browseSubtitle: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 3 },
  browseSearch: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 },
});
