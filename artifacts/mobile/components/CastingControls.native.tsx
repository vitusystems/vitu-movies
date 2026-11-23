import { VideoAirPlayButton } from "expo-video";
import React, { useEffect, useState } from "react";
import { NativeModules, Platform, StyleSheet, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import type { CastingControlsProps } from "./CastingControls";

type GoogleCastControlsProps = CastingControlsProps & {
  tintColor: string;
};

export default function CastingControls(props: CastingControlsProps) {
  const colors = useColors();
  const [GoogleCastControls, setGoogleCastControls] =
    useState<React.ComponentType<GoogleCastControlsProps> | null>(null);

  useEffect(() => {
    if (Platform.isTV || !NativeModules.RNGCCastContext) return;
    let disposed = false;
    void import("./GoogleCastControls.native")
      .then((module) => {
        if (!disposed) setGoogleCastControls(() => module.default);
      })
      .catch((error: unknown) => {
        console.warn("Google Cast controls are unavailable:", error);
      });
    return () => {
      disposed = true;
    };
  }, []);

  if (Platform.isTV || !/^https?:\/\//i.test(props.sourceUrl)) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" style={styles.controls}>
        {Platform.OS === "ios" ? (
          <VideoAirPlayButton
            tint={colors.foreground}
            activeTint={colors.primary}
            accessibilityLabel="Play using AirPlay"
            testID="button-video-airplay"
            style={[styles.routeButton, { backgroundColor: colors.card }]}
          />
        ) : null}
        {GoogleCastControls ? (
          <GoogleCastControls {...props} tintColor={colors.foreground} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: {
    position: "absolute",
    top: 16,
    right: 64,
    zIndex: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  routeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
