import Feather from "@expo/vector-icons/Feather";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { MovieCard } from "@/components/MovieCard";
import { RemotePressable } from "@/components/RemotePressable";
import { useListGenres, useListMovies } from "@workspace/api-client-react";

export default function SearchScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isTV = Platform.isTV;
  const columns = isTV ? 5 : 3;
  const horizontalPadding = isTV ? 40 : 16;
  const columnGap = isTV ? 20 : 12;
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<string | null>(null);

  const genres = useListGenres();
  const movies = useListMovies({
    ...(query ? { search: query } : {}),
    ...(genre ? { genre } : {}),
  });

  const list = movies.data?.movies ?? [];
  const cardWidth = useMemo(
    () => Math.floor((screenWidth - horizontalPadding * 2 - columnGap * (columns - 1)) / columns),
    [screenWidth, horizontalPadding, columnGap, columns],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: isTV ? 40 : 16, paddingTop: isTV ? 20 : 8, paddingBottom: 4 }}>
        <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Feather name="search" size={18} color={colors.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search movies, genres, actors..."
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground }]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            autoFocus={isTV}
            accessibilityLabel="Search movies"
          />
          {query ? (
            <RemotePressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
              <Feather name="x" size={18} color={colors.mutedForeground} />
            </RemotePressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: isTV ? 40 : 16, paddingVertical: isTV ? 20 : 12, gap: isTV ? 14 : 8 }}
      >
        <Chip label="All" active={genre === null} onPress={() => setGenre(null)} />
        {(genres.data ?? []).map((g) => (
          <Chip key={g} label={g} active={genre === g} onPress={() => setGenre(g)} />
        ))}
      </ScrollView>

      {movies.isLoading ? (
        <View style={[styles.center]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : list.length === 0 ? (
        <View style={[styles.center, { padding: 32 }]}>
          <Feather name="search" size={36} color={colors.mutedForeground} />
          <Text style={{ color: colors.mutedForeground, marginTop: 12, fontFamily: "Inter_500Medium" }}>
            No matches{query ? ` for "${query}"` : ""}
          </Text>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(m) => String(m.id)}
          columnWrapperStyle={{ gap: columnGap, paddingHorizontal: horizontalPadding }}
          ItemSeparatorComponent={() => <View style={{ height: isTV ? 24 : 16 }} />}
          contentContainerStyle={{ paddingBottom: insets.bottom + (isTV ? 40 : 100), paddingTop: 4 }}
          renderItem={({ item }) => <MovieCard movie={item} width={cardWidth} />}
          numColumns={columns}
          keyboardShouldPersistTaps="handled"
        />
      )}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <RemotePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Filter by ${label}`}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.card,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text
        style={{
          color: active ? colors.primaryForeground : colors.foreground,
          fontFamily: "Inter_500Medium",
        fontSize: Platform.isTV ? 17 : 13,
        }}
      >
        {label}
      </Text>
    </RemotePressable>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  input: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 15, padding: 0 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
