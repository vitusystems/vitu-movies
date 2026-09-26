import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";

import { useColors } from "@/hooks/useColors";
import type { VjAnalytics } from "@/lib/vj-fetch";

const CHART_WIDTH = 320;
const CHART_HEIGHT = 140;
const CHART_LEFT = 14;
const CHART_RIGHT = 306;
const CHART_TOP = 16;
const CHART_BOTTOM = 116;

export function VjAnalyticsCharts({ analytics }: { analytics: VjAnalytics }) {
  const colors = useColors();
  const maxViews = Math.max(1, ...analytics.dailyViews.map((point) => point.views));
  const viewPoints = analytics.dailyViews.map((point, index) => {
    const x = CHART_LEFT + (index / Math.max(1, analytics.dailyViews.length - 1)) * (CHART_RIGHT - CHART_LEFT);
    const y = CHART_BOTTOM - (point.views / maxViews) * (CHART_BOTTOM - CHART_TOP);
    return `${x},${y}`;
  }).join(" ");
  const highestMovieViews = Math.max(1, ...analytics.topMovies.map((movie) => movie.views));
  const highestMonthlyUploads = Math.max(1, ...analytics.uploadsByMonth.map((month) => month.movies));

  return (
    <View>
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>PERFORMANCE</Text>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Daily views · last 30 days</Text>
        <Svg width="100%" height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none">
          {[CHART_TOP, (CHART_TOP + CHART_BOTTOM) / 2, CHART_BOTTOM].map((y) => (
            <Line key={y} x1={CHART_LEFT} y1={y} x2={CHART_RIGHT} y2={y} stroke={colors.border} strokeWidth={1} />
          ))}
          <Polyline
            points={viewPoints}
            fill="none"
            stroke={colors.primary}
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {analytics.dailyViews.length > 0 ? (
            <Circle
              cx={CHART_RIGHT}
              cy={CHART_BOTTOM - ((analytics.dailyViews[analytics.dailyViews.length - 1]?.views ?? 0) / maxViews) * (CHART_BOTTOM - CHART_TOP)}
              r={4}
              fill={colors.primary}
            />
          ) : null}
        </Svg>
        <View style={styles.dateLabels}>
          <Text style={[styles.chartLabel, { color: colors.mutedForeground }]}>{compactDate(analytics.dailyViews[0]?.date)}</Text>
          <Text style={[styles.chartLabel, { color: colors.mutedForeground }]}>{compactDate(analytics.dailyViews[Math.floor(analytics.dailyViews.length / 2)]?.date)}</Text>
          <Text style={[styles.chartLabel, { color: colors.mutedForeground }]}>{compactDate(analytics.dailyViews[analytics.dailyViews.length - 1]?.date)}</Text>
        </View>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Daily history starts with this release. Older views remain included in lifetime totals.
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 12 }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Top movies by views</Text>
        {analytics.topMovies.length ? analytics.topMovies.slice(0, 6).map((movie) => (
          <View key={movie.id} style={styles.movieRow}>
            <View style={styles.movieMeta}>
              <Text numberOfLines={1} style={[styles.movieTitle, { color: colors.foreground }]}>{movie.title}</Text>
              <Text style={[styles.chartLabel, { color: colors.mutedForeground }]}>{movie.views.toLocaleString()} views</Text>
            </View>
            <View style={[styles.barTrack, { backgroundColor: colors.secondary }]}>
              <View style={[styles.movieBar, { backgroundColor: colors.primary, width: `${(movie.views / highestMovieViews) * 100}%` }]} />
            </View>
          </View>
        )) : (
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Upload a movie to start tracking performance.</Text>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 12 }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Monthly uploads · last 12 months</Text>
        <View style={styles.monthBars}>
          {analytics.uploadsByMonth.map((month, index) => (
            <View key={month.month} style={styles.monthColumn}>
              <Text style={[styles.chartLabel, { color: colors.mutedForeground }]}>{month.movies || ""}</Text>
              <View style={[styles.monthBarTrack, { backgroundColor: colors.secondary }]}>
                <View style={[styles.monthBar, { backgroundColor: colors.primary, height: `${(month.movies / highestMonthlyUploads) * 100}%` }]} />
              </View>
              <Text style={[styles.monthLabel, { color: colors.mutedForeground }]}>
                {index % 3 === 0 || index === analytics.uploadsByMonth.length - 1 ? month.month.slice(5) : ""}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function compactDate(value?: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-UG", { month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00.000Z`));
}

const styles = StyleSheet.create({
  sectionHeader: { fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 1, marginTop: 28, marginBottom: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14 },
  title: { fontFamily: "Inter_600SemiBold", fontSize: 14, marginBottom: 8 },
  dateLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: -2 },
  chartLabel: { fontFamily: "Inter_400Regular", fontSize: 10 },
  note: { fontFamily: "Inter_400Regular", fontSize: 10, lineHeight: 15, marginTop: 8 },
  movieRow: { marginTop: 9 },
  movieMeta: { flexDirection: "row", justifyContent: "space-between", gap: 10, marginBottom: 5 },
  movieTitle: { fontFamily: "Inter_500Medium", fontSize: 12, flex: 1 },
  barTrack: { height: 7, borderRadius: 5, overflow: "hidden" },
  movieBar: { height: "100%", borderRadius: 5 },
  emptyText: { fontFamily: "Inter_400Regular", fontSize: 12, paddingVertical: 28, textAlign: "center" },
  monthBars: { height: 118, flexDirection: "row", alignItems: "flex-end", gap: 5, paddingTop: 8 },
  monthColumn: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end" },
  monthBarTrack: { width: "70%", flex: 1, justifyContent: "flex-end", overflow: "hidden", borderRadius: 4 },
  monthBar: { width: "100%", borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  monthLabel: { fontFamily: "Inter_400Regular", fontSize: 9, marginTop: 4 },
});