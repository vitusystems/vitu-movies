import Feather from "@expo/vector-icons/Feather";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { MovieCard } from "@/components/MovieCard";
import { useColors } from "@/hooks/useColors";
import { useListMovies, type Movie } from "@workspace/api-client-react";

type CollectionKind = "translated" | "clear-copies";
const PAGE_SIZE = 20;
const SCREEN_WIDTH = Dimensions.get("window").width;
const CARD_WIDTH = Math.floor((SCREEN_WIDTH - 44) / 2);

export function MovieCollectionScreen({ kind }: { kind: CollectionKind }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isClearCopy = kind === "clear-copies";
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useListMovies({
    isClearCopy,
    search: search || undefined,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const movies = query.data?.movies ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const title = isClearCopy ? "Clear copies" : "Translated";
  const subtitle = isClearCopy
    ? "Movies without VJ translation."
    : "Movies with VJ translation.";
  const topInset = Platform.OS === "web" ? Math.max(insets.top, 67) : insets.top;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const changePage = (nextPage: number) => {
    setPage(nextPage);
  };

  const renderMovie = ({ item }: { item: Movie }) => (
    <MovieCard movie={item} width={CARD_WIDTH} />
  );

  const renderEmpty = () => {
    if (query.isLoading) {
      return <ActivityIndicator color={colors.primary} style={styles.empty} />;
    }
    if (query.isError) {
      return (
        <View style={styles.empty}>
          <Feather name="wifi-off" size={30} color={colors.mutedForeground} />
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Couldn’t load these movies.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void query.refetch()}
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>
              Try again
            </Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.empty}>
        <Feather name={isClearCopy ? "film" : "globe"} size={30} color={colors.mutedForeground} />
        <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
          {search
            ? `No ${title.toLowerCase()} movies match “${search}”.`
            : `No ${title.toLowerCase()} movies yet.`}
        </Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={0}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <FlatList
        key={`movie-collection-${kind}`}
        style={{ flex: 1, backgroundColor: colors.background }}
        data={movies}
        renderItem={renderMovie}
        keyExtractor={(movie) => String(movie.id)}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={{
          paddingTop: topInset + 16,
          paddingBottom: 24,
          flexGrow: movies.length === 0 ? 1 : undefined,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>
            <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Feather name="search" size={17} color={colors.mutedForeground} />
              <TextInput
                value={searchInput}
                onChangeText={(value) => {
                  setSearchInput(value);
                  setPage(1);
                }}
                placeholder={`Search ${title.toLowerCase()} movies`}
                placeholderTextColor={colors.mutedForeground}
                accessibilityLabel={`Search ${title.toLowerCase()} movies`}
                testID="input-movie-collection-search"
                style={[styles.searchInput, { color: colors.foreground }]}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {searchInput ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  testID="button-clear-movie-search"
                  onPress={() => {
                    setSearchInput("");
                    setPage(1);
                  }}
                  hitSlop={8}
                >
                  <Feather name="x" size={17} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
            {query.data ? (
              <Text style={[styles.count, { color: colors.mutedForeground }]}>
                {total.toLocaleString()} movies
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          totalPages > 1 ? (
            <View style={styles.pagination}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous page"
                disabled={page <= 1 || query.isFetching}
                onPress={() => changePage(page - 1)}
                style={({ pressed }) => [styles.pageButton, { opacity: page <= 1 ? 0.4 : pressed ? 0.7 : 1 }]}
              >
                <Feather name="chevron-left" size={18} color={colors.foreground} />
                <Text style={[styles.pageButtonText, { color: colors.foreground }]}>Previous</Text>
              </Pressable>
              <Text style={[styles.pageCount, { color: colors.mutedForeground }]}>
                Page {page} of {totalPages}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next page"
                disabled={page >= totalPages || query.isFetching}
                onPress={() => changePage(page + 1)}
                style={({ pressed }) => [styles.pageButton, { opacity: page >= totalPages ? 0.4 : pressed ? 0.7 : 1 }]}
              >
                <Text style={[styles.pageButtonText, { color: colors.foreground }]}>Next</Text>
                <Feather name="chevron-right" size={18} color={colors.foreground} />
              </Pressable>
            </View>
          ) : null
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 20 },
  title: { fontFamily: "Inter_700Bold", fontSize: 26 },
  subtitle: { marginTop: 5, fontFamily: "Inter_400Regular", fontSize: 13 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 46,
    marginTop: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  searchInput: { flex: 1, paddingVertical: 0, fontFamily: "Inter_400Regular", fontSize: 13 },
  count: { marginTop: 9, fontFamily: "Inter_500Medium", fontSize: 11 },
  row: { justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 18 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingVertical: 64 },
  emptyText: { marginTop: 12, textAlign: "center", fontFamily: "Inter_500Medium", fontSize: 14 },
  retryButton: { marginTop: 16, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  pageButton: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 8 },
  pageButtonText: { fontFamily: "Inter_500Medium", fontSize: 12 },
  pageCount: { fontFamily: "Inter_500Medium", fontSize: 11 },
});