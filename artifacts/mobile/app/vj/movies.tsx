import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { VjScaffold } from "@/components/VjScaffold";
import { useColors } from "@/hooks/useColors";
import { getVjToken, vjJson, type VjMovie } from "@/lib/vj-fetch";

const fmtUgx = (n: number) => `UGX ${n.toLocaleString()}`;

export default function VjMoviesScreen() {
  const colors = useColors();
  const router = useRouter();
  const [items, setItems] = useState<VjMovie[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const tok = await getVjToken();
    if (!tok) { router.replace("/vj/login"); return; }
    try {
      const data = await vjJson<{ movies: VjMovie[] }>("/api/sub-admins/me/movies");
      setItems(data.movies ?? []);
    } catch { /* ignore */ }
    setLoading(false);
  }, [router]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <VjScaffold title="My Movies" back rightLabel="Upload" onRight={() => router.push("/vj/upload")}>
      {loading ? (
        <View style={[styles.center]}><ActivityIndicator color={colors.primary} /></View>
      ) : items.length === 0 ? (
        <View style={[styles.center, { padding: 32 }]}>
          <Feather name="film" size={42} color={colors.mutedForeground} />
          <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", marginTop: 12, fontSize: 15 }}>
            No uploads yet
          </Text>
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", marginTop: 6, textAlign: "center" }}>
            Upload your first movie to start earning.
          </Text>
          <Pressable
            onPress={() => router.push("/vj/upload")}
            style={[styles.btn, { backgroundColor: colors.primary, marginTop: 16 }]}
          >
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold" }}>Upload movie</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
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
                <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                  <Text numberOfLines={1} style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14, flexShrink: 1 }}>
                    {item.title}
                  </Text>
                  {item.isFree ? (
                    <View style={[styles.tag, { backgroundColor: colors.primary }]}>
                      <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 9 }}>FREE</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4 }}>
                  {item.genre} · {item.year}
                </Text>
                <View style={{ flexDirection: "row", marginTop: 8, gap: 16 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Feather name="eye" size={11} color={colors.mutedForeground} />
                    <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11 }}>
                      {item.views.toLocaleString()}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Feather name="dollar-sign" size={11} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 11 }}>
                      {fmtUgx(item.earnings)}
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </VjScaffold>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", padding: 10, borderRadius: 12, borderWidth: 1 },
  thumb: { width: 64, height: 90, borderRadius: 6, backgroundColor: "#000" },
  tag: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 3, marginLeft: 6 },
  btn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 10 },
});
