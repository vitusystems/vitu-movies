import {
  CastButton,
  MediaStreamType,
  useRemoteMediaClient,
  useStreamPosition,
} from "react-native-google-cast";
import React, { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet } from "react-native";

import type { CastingControlsProps } from "./CastingControls";

interface Props extends CastingControlsProps {
  tintColor: string;
}

export default function GoogleCastControls({
  player,
  sourceUrl,
  title,
  poster,
  onCastingChange,
  tintColor,
}: Props) {
  const client = useRemoteMediaClient();
  const streamPosition = useStreamPosition(1000);
  const [castRequest, setCastRequest] = useState(0);
  const pendingCastRef = useRef(false);
  const pendingCastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentClientRef = useRef(client);
  const startedThisCastRef = useRef(false);
  const lastCastPositionRef = useRef(0);
  currentClientRef.current = client;

  useEffect(() => {
    if (client && streamPosition !== null) {
      lastCastPositionRef.current = streamPosition;
    }
  }, [client, streamPosition]);

  useEffect(() => {
    if (client && pendingCastRef.current) {
      pendingCastRef.current = false;
      if (pendingCastTimeoutRef.current) clearTimeout(pendingCastTimeoutRef.current);
      pendingCastTimeoutRef.current = null;
      if (startedThisCastRef.current) return;

      const startTime = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      lastCastPositionRef.current = startTime;
      const isHls = /\.m3u8(?:$|[?#])/i.test(sourceUrl);
      void client.loadMedia({
        startTime,
        autoplay: true,
        mediaInfo: {
          contentId: sourceUrl,
          contentUrl: sourceUrl,
          contentType: isHls ? "application/vnd.apple.mpegurl" : "video/mp4",
          streamType: MediaStreamType.BUFFERED,
          metadata: {
            type: "movie",
            title,
            ...(poster ? { images: [{ url: poster }] } : {}),
          },
        },
      }).then(() => {
        if (currentClientRef.current !== client) return;
        startedThisCastRef.current = true;
        onCastingChange?.(true);
        player.pause();
      }).catch((error: unknown) => {
        Alert.alert(
          "Could not start casting",
          error instanceof Error ? error.message : "Check that the selected device is available and try again.",
        );
      });
      return;
    }

    if (!client && startedThisCastRef.current) {
      startedThisCastRef.current = false;
      if (lastCastPositionRef.current > 0) {
        player.currentTime = lastCastPositionRef.current;
      }
      onCastingChange?.(false);
      player.play();
    }
  }, [castRequest, client, onCastingChange, player, poster, sourceUrl, title]);

  useEffect(() => () => {
    if (pendingCastTimeoutRef.current) clearTimeout(pendingCastTimeoutRef.current);
  }, []);

  const prepareCastRequest = () => {
    pendingCastRef.current = true;
    if (pendingCastTimeoutRef.current) clearTimeout(pendingCastTimeoutRef.current);
    pendingCastTimeoutRef.current = setTimeout(() => {
      pendingCastRef.current = false;
      pendingCastTimeoutRef.current = null;
    }, 90_000);
    setCastRequest((current) => current + 1);
  };

  return (
    <CastButton
      onTouchStart={prepareCastRequest}
      accessibilityLabel="Cast movie to a Chromecast device"
      testID="button-video-chromecast"
      tintColor={tintColor}
      style={styles.castButton}
    />
  );
}

const styles = StyleSheet.create({
  castButton: {
    width: 40,
    height: 40,
  },
});
