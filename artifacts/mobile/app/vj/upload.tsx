import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useQueryClient } from "@tanstack/react-query";

import { VjScaffold } from "@/components/VjScaffold";
import { useColors } from "@/hooks/useColors";
import { getVjToken, vjFetch, vjJson } from "@/lib/vj-fetch";
import { getGetFeaturedMoviesQueryKey, getListMoviesQueryKey } from "@workspace/api-client-react";

const baseUrl = process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "";

interface PresignResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
}

interface TranscodeResponse {
  sourceId: string;
  status: "pending" | "processing" | "ready" | "failed";
  playbackUrl?: string | null;
  error?: string;
}

interface FilePick {
  uri: string;
  name: string;
  mime: string;
}

interface UploadState {
  picked: FilePick | null;
  uploading: boolean;
  progress: number;
  publicUrl: string | null;
  processing: boolean;
  processingFailed: boolean;
}
interface Episode { ep: number; title: string; url: string; }
interface Season { season: number; episodes: Episode[]; }
interface EpisodeTranscodeState {
  key: string;
  url: string;
  status: "processing" | "failed";
}

const initial: UploadState = {
  picked: null,
  uploading: false,
  progress: 0,
  publicUrl: null,
  processing: false,
  processingFailed: false,
};

async function waitForTranscode(key: string): Promise<void> {
  const started = Date.now();
  const queued = await vjJson<TranscodeResponse>("/api/uploads/transcode", {
    method: "POST",
    body: JSON.stringify({ key }),
  });
  if (queued.status === "failed") throw new Error(queued.error || "Video processing failed");
  if (queued.status === "ready") return;
  while (Date.now() - started < 60 * 60 * 1000) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const statusResponse = await vjFetch(
      `/api/uploads/transcode/${encodeURIComponent(queued.sourceId)}`,
    );
    if (statusResponse.status === 404) {
      const restarted = await vjJson<TranscodeResponse>("/api/uploads/transcode", {
        method: "POST",
        body: JSON.stringify({ key }),
      });
      if (restarted.status === "ready") return;
      if (restarted.status === "failed") {
        throw new Error(restarted.error || "Video processing failed");
      }
      continue;
    }
    const status = await statusResponse.json() as TranscodeResponse;
    if (!statusResponse.ok) throw new Error(status.error || "Video processing status failed");
    if (status.status === "ready") return;
    if (status.status === "failed") throw new Error(status.error || "Video processing failed");
  }
  throw new Error("Video processing timed out. Please try again.");
}

export default function VjUploadScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [poster, setPoster] = useState<UploadState>(initial);
  const [video, setVideo] = useState<UploadState>(initial);

  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [duration, setDuration] = useState("120 min");
  const [rating, setRating] = useState("PG");
  const [actors, setActors] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [isFree, setIsFree] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isSeries, setIsSeries] = useState(false);
  const [isClearCopy, setIsClearCopy] = useState(false);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [episodeTranscodes, setEpisodeTranscodes] = useState<Record<string, EpisodeTranscodeState>>({});
  const [uploadingEpisodeKey, setUploadingEpisodeKey] = useState<string | null>(null);
  const [episodeUploadProgress, setEpisodeUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const defaultEpisode = (ep: number): Episode => ({ ep, title: "", url: "" });
  const defaultSeason = (season: number): Season => ({ season, episodes: [defaultEpisode(1)] });

  const pickAndUpload = async (kind: "image" | "video") => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Please grant access to your media library.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: kind === "image" ? ["images"] : ["videos"],
      quality: 0.9,
    });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0]!;
    const uri = asset.uri;
    const fname = asset.fileName ?? `upload.${kind === "image" ? "jpg" : "mp4"}`;
    const mime = asset.mimeType ?? (kind === "image" ? "image/jpeg" : "video/mp4");

    const setter = kind === "image" ? setPoster : setVideo;
    setter({
      picked: { uri, name: fname, mime },
      uploading: true,
      progress: 0,
      publicUrl: null,
      processing: false,
      processingFailed: false,
    });

    try {
      const token = await getVjToken();
      if (!token) { router.replace("/vj/login"); return; }

      const presign = await vjJson<PresignResponse>("/api/uploads/presign", {
        method: "POST",
        body: JSON.stringify({ filename: fname, contentType: mime, kind }),
      });

      const upload = FileSystem.createUploadTask(
        presign.uploadUrl,
        uri,
        {
          httpMethod: "PUT",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { "Content-Type": mime },
        },
        (p) => {
          const ratio = p.totalBytesExpectedToSend > 0
            ? p.totalBytesSent / p.totalBytesExpectedToSend
            : 0;
          setter((s) => ({ ...s, progress: ratio }));
        },
      );
      const res = await upload.uploadAsync();
      if (!res || res.status < 200 || res.status >= 300) {
        throw new Error(`Upload failed (${res?.status ?? "?"})`);
      }
      setter({
        picked: { uri, name: fname, mime },
        uploading: false,
        progress: 1,
        publicUrl: presign.publicUrl,
        processing: kind === "video",
        processingFailed: false,
      });
      if (kind === "image") {
        setPosterUrl(presign.publicUrl);
      } else {
        setVideoUrl(presign.publicUrl);
        void waitForTranscode(presign.key)
          .then(() => setter((current) => current.publicUrl === presign.publicUrl
            ? { ...current, processing: false }
            : current))
          .catch((error) => {
            console.warn("Video uploaded, but background streaming preparation failed", error);
            setter((current) => current.publicUrl === presign.publicUrl
              ? { ...current, processing: false, processingFailed: true }
              : current);
          });
      }
    } catch (err) {
      setter(initial);
      Alert.alert(`${kind === "image" ? "Poster" : "Video"} upload failed`, err instanceof Error ? err.message : "Unknown error");
    }
  };

  const pickEpisodeAndUpload = async (seasonNumber: number, ep: number) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Please grant access to your media library.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], quality: 0.9 });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0]!;
    const uri = asset.uri;
    const filename = asset.fileName ?? `episode-${seasonNumber}-${ep}.mp4`;
    const contentType = asset.mimeType ?? "video/mp4";
    const episodeKey = `${seasonNumber}:${ep}`;

    setUploadingEpisodeKey(episodeKey);
    setEpisodeUploadProgress(0);
    try {
      const token = await getVjToken();
      if (!token) {
        router.replace("/vj/login");
        return;
      }
      const presign = await vjJson<PresignResponse>("/api/uploads/presign", {
        method: "POST",
        body: JSON.stringify({ filename, contentType, kind: "video" }),
      });
      const upload = FileSystem.createUploadTask(
        presign.uploadUrl,
        uri,
        {
          httpMethod: "PUT",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { "Content-Type": contentType },
        },
        (progress) => {
          setEpisodeUploadProgress(progress.totalBytesExpectedToSend > 0
            ? progress.totalBytesSent / progress.totalBytesExpectedToSend
            : 0);
        },
      );
      const response = await upload.uploadAsync();
      if (!response || response.status < 200 || response.status >= 300) {
        throw new Error(`Upload failed (${response?.status ?? "?"})`);
      }
      setSeasons((current) => current.map((season) => season.season === seasonNumber
        ? {
          ...season,
          episodes: season.episodes.map((episode) => episode.ep === ep
            ? { ...episode, url: presign.publicUrl }
            : episode),
        }
        : season));
      setEpisodeTranscodes((current) => ({
        ...current,
        [episodeKey]: { key: presign.key, url: presign.publicUrl, status: "processing" },
      }));
      void waitForTranscode(presign.key)
        .then(() => setEpisodeTranscodes((current) => {
          if (current[episodeKey]?.key !== presign.key) return current;
          const next = { ...current };
          delete next[episodeKey];
          return next;
        }))
        .catch((error) => {
          console.warn(`Episode ${episodeKey} uploaded, but background streaming preparation failed`, error);
          setEpisodeTranscodes((current) => current[episodeKey]?.key === presign.key
            ? { ...current, [episodeKey]: { key: presign.key, url: presign.publicUrl, status: "failed" } }
            : current);
        });
    } catch (err) {
      Alert.alert("Episode upload failed", err instanceof Error ? err.message : "Unknown error");
    } finally {
      setUploadingEpisodeKey(null);
      setEpisodeUploadProgress(0);
    }
  };

  const blockingEpisode = isSeries
    ? seasons.flatMap((season) => season.episodes.map((episode) => {
      const state = episodeTranscodes[`${season.season}:${episode.ep}`];
      return state?.url === episode.url ? state : undefined;
    })).find(Boolean)
    : undefined;
  const blockingMainVideo = !isSeries && (video.uploading || video.processing || video.processingFailed);

  const submit = async () => {
    if (blockingMainVideo || blockingEpisode || (isSeries && uploadingEpisodeKey)) {
      const failed = video.processingFailed || blockingEpisode?.status === "failed";
      Alert.alert(
        failed ? "Video preparation failed" : "Videos are still preparing",
        failed
          ? "Re-upload the affected video before publishing."
          : "Wait until every video is streaming-ready before publishing.",
      );
      return;
    }
    const finalPosterUrl = posterUrl || poster.publicUrl;
    if (!finalPosterUrl) { Alert.alert("Missing poster", "Enter or upload a poster image first."); return; }
    if (!title.trim() || !genre.trim() || !description.trim()) {
      Alert.alert("Missing info", "Title, genre, and description are required.");
      return;
    }
    if (isSeries && (!seasons.length || seasons.some((season) =>
      !season.episodes.length || season.episodes.some((episode) => !episode.title.trim() || !episode.url.trim()),
    ))) {
      Alert.alert("Incomplete series", "Enter a title and video URL for every episode.");
      return;
    }
    const finalVideoUrl = isSeries
      ? seasons[0]?.episodes[0]?.url.trim() ?? ""
      : videoUrl.trim() || video.publicUrl || "";
    if (!finalVideoUrl) { Alert.alert("Missing video", "Enter or upload a video file first."); return; }
    setSubmitting(true);
    try {
      await vjJson("/api/sub-admins/me/movies", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          genre: genre.trim(),
          description: description.trim(),
          year: parseInt(year, 10) || new Date().getFullYear(),
          duration: duration.trim() || "120 min",
          rating: rating.trim() || "PG",
          actors: actors.trim(),
          imageUrl: finalPosterUrl,
          videoUrl: finalVideoUrl,
          isFree,
          isFeatured,
          isSeries,
          isClearCopy,
          seasons: isSeries ? seasons : null,
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
      ]);
      Alert.alert("Published!", "Your movie is now live.");
      router.replace("/vj/movies");
    } catch (err) {
      Alert.alert("Publish failed", err instanceof Error ? err.message : "Unknown error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <VjScaffold title="Upload Movie" back>
      <KeyboardAwareScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={20}
      >
        {/* Media uploaders */}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <UploaderTile
            label="Poster"
            kind="image"
            state={poster}
            onPick={() => pickAndUpload("image")}
            colors={colors}
          />
          {!isSeries && (
            <UploaderTile
              label={isClearCopy ? "Clear-copy video" : "Video"}
              kind="video"
              state={video}
              onPick={() => pickAndUpload("video")}
              colors={colors}
            />
          )}
        </View>

        {/* Form */}
        <View style={{ marginTop: 24, gap: 14 }}>
          <Field label="Poster image URL (or use picker)" value={posterUrl} onChangeText={setPosterUrl} autoCapitalize="none" keyboardType="url" colors={colors} />
          {!isSeries && (
            <Field
              label={isClearCopy ? "Clear-copy video URL" : "Video URL"}
              value={videoUrl}
                onChangeText={(value) => {
                  setVideoUrl(value);
                  setVideo((current) => ({ ...current, processing: false, processingFailed: false }));
                }}
              autoCapitalize="none"
              keyboardType="url"
              colors={colors}
            />
          )}
          <Field label="Title" value={title} onChangeText={setTitle} colors={colors} />
          <Field label="Genre" value={genre} onChangeText={setGenre} colors={colors} />
          <Field label="Description" value={description} onChangeText={setDescription} multiline numberOfLines={3} colors={colors} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Year" value={year} onChangeText={setYear} keyboardType="number-pad" colors={colors} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Rating" value={rating} onChangeText={setRating} colors={colors} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Duration" value={duration} onChangeText={setDuration} colors={colors} />
            </View>
          </View>
          <Field label="Cast" value={actors} onChangeText={setActors} colors={colors} />

          <View style={[styles.switchRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>Free movie</Text>
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
                Anyone signed in can watch
              </Text>
            </View>
            <Switch value={isFree} onValueChange={setIsFree} thumbColor={colors.primary} />
          </View>
          <ToggleRow label="Featured (Hero)" value={isFeatured} onValueChange={setIsFeatured} colors={colors} />
          <ToggleRow label="Clear copy (no VJ credit)" value={isClearCopy} onValueChange={setIsClearCopy} colors={colors} />
          <ToggleRow label="Is Series" value={isSeries} onValueChange={(value) => {
            setIsSeries(value);
            if (value && seasons.length === 0) setSeasons([defaultSeason(1)]);
          }} colors={colors} />
          {isSeries ? (
            <SeasonEditor
              seasons={seasons}
              setSeasons={setSeasons}
              colors={colors}
              onUploadEpisode={pickEpisodeAndUpload}
              uploadingEpisodeKey={uploadingEpisodeKey}
              uploadProgress={episodeUploadProgress}
            />
          ) : null}
        </View>

          {isSeries && blockingEpisode ? (
            <Text style={{ color: blockingEpisode.status === "failed" ? colors.destructive : colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 16 }}>
              {blockingEpisode.status === "failed"
                ? "An episode failed streaming preparation. Upload it again before publishing."
                : "Preparing episode streams. Publishing will be enabled when every episode is ready."}
            </Text>
          ) : null}
          <Pressable
          onPress={submit}
            disabled={submitting || poster.uploading || (!isSeries && (video.uploading || video.processing || video.processingFailed)) || !!uploadingEpisodeKey || !!blockingEpisode}
          style={({ pressed }) => [
            styles.publishBtn,
              { backgroundColor: colors.primary, marginTop: 24, opacity: pressed || submitting || poster.uploading || (!isSeries && (video.uploading || video.processing || video.processingFailed)) || uploadingEpisodeKey || blockingEpisode ? 0.7 : 1 },
          ]}
        >
          {submitting
            ? <ActivityIndicator color={colors.primaryForeground} />
              : <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 15 }}>
                {blockingMainVideo && video.processingFailed ? "Re-upload video" : blockingEpisode?.status === "failed" ? "Re-upload episode" : blockingEpisode ? "Preparing videos…" : "Publish movie"}
              </Text>}
        </Pressable>
      </KeyboardAwareScrollView>
    </VjScaffold>
  );
}

function UploaderTile({
  label, kind, state, onPick, colors,
}: {
  label: string;
  kind: "image" | "video";
  state: UploadState;
  onPick: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const done = !!state.publicUrl;
  return (
    <Pressable
      onPress={onPick}
      disabled={state.uploading}
      style={[styles.tile, { backgroundColor: colors.card, borderColor: done ? colors.primary : colors.border }]}
    >
      {kind === "image" && state.picked?.uri ? (
        <Image source={state.picked.uri} style={styles.tileImage} contentFit="cover" />
      ) : (
        <Feather
          name={kind === "image" ? "image" : "video"}
          size={32}
          color={done ? colors.primary : colors.mutedForeground}
        />
      )}
      <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 13, marginTop: 8 }}>
        {label}
      </Text>
      <Text style={{ color: done ? colors.primary : colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
        {state.uploading
          ? state.progress >= 1 ? "Finishing upload…" : `Uploading ${Math.round(state.progress * 100)}%`
          : state.processing
            ? "Uploaded · preparing chunks…"
            : state.processingFailed
              ? "Uploaded ✓ · streaming prep failed"
          : done ? "Uploaded ✓" : "Tap to choose"}
      </Text>
      {state.uploading ? (
        <View style={{ marginTop: 8, height: 3, width: "80%", backgroundColor: colors.secondary, borderRadius: 2, overflow: "hidden" }}>
          <View style={{ height: "100%", width: `${Math.round(state.progress * 100)}%`, backgroundColor: colors.primary }} />
        </View>
      ) : null}
    </Pressable>
  );
}

function ToggleRow({ label, value, onValueChange, colors }: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={[styles.switchRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={{ flex: 1, color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} thumbColor={colors.primary} />
    </View>
  );
}

function SeasonEditor({ seasons, setSeasons, colors, onUploadEpisode, uploadingEpisodeKey, uploadProgress }: {
  seasons: Season[];
  setSeasons: React.Dispatch<React.SetStateAction<Season[]>>;
  colors: ReturnType<typeof useColors>;
  onUploadEpisode: (seasonNumber: number, ep: number) => void;
  uploadingEpisodeKey: string | null;
  uploadProgress: number;
}) {
  const addSeason = () => setSeasons((current) => [...current, { season: current.length + 1, episodes: [{ ep: 1, title: "", url: "" }] }]);
  const removeSeason = (seasonNumber: number) => setSeasons((current) =>
    current.filter((season) => season.season !== seasonNumber).map((season, index) => ({ ...season, season: index + 1 })),
  );
  const addEpisode = (seasonNumber: number) => setSeasons((current) => current.map((season) =>
    season.season === seasonNumber ? { ...season, episodes: [...season.episodes, { ep: season.episodes.length + 1, title: "", url: "" }] } : season,
  ));
  const removeEpisode = (seasonNumber: number, ep: number) => setSeasons((current) => current.map((season) =>
    season.season === seasonNumber
      ? { ...season, episodes: season.episodes.filter((episode) => episode.ep !== ep).map((episode, index) => ({ ...episode, ep: index + 1 })) }
      : season,
  ));
  const updateEpisode = (seasonNumber: number, ep: number, field: keyof Episode, value: string) =>
    setSeasons((current) => current.map((season) => season.season === seasonNumber
      ? { ...season, episodes: season.episodes.map((episode) => episode.ep === ep ? { ...episode, [field]: value } : episode) }
      : season));
  return (
    <View style={{ gap: 10, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>Seasons and episodes</Text>
        <Pressable onPress={addSeason} disabled={!!uploadingEpisodeKey}><Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>Add season</Text></Pressable>
      </View>
      {seasons.map((season) => (
        <View key={season.season} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_600SemiBold" }}>Season {season.season}</Text>
            <Pressable onPress={() => removeSeason(season.season)} disabled={!!uploadingEpisodeKey}><Text style={{ color: colors.destructive, fontFamily: "Inter_500Medium" }}>Remove season</Text></Pressable>
          </View>
          {season.episodes.map((episode) => (
            <View key={episode.ep} style={{ gap: 6 }}>
              <Field label={`Episode ${episode.ep} title`} value={episode.title} onChangeText={(value) => updateEpisode(season.season, episode.ep, "title", value)} editable={!uploadingEpisodeKey} colors={colors} />
              <Field label="Episode video URL" value={episode.url} onChangeText={(value) => updateEpisode(season.season, episode.ep, "url", value)} editable={!uploadingEpisodeKey} autoCapitalize="none" keyboardType="url" colors={colors} />
              {uploadingEpisodeKey === `${season.season}:${episode.ep}` ? (
                <Text style={{ color: colors.primary, fontFamily: "Inter_500Medium", fontSize: 12 }}>
                   {uploadProgress >= 1 ? "Processing video…" : `Uploading ${Math.round(uploadProgress * 100)}%`}
                </Text>
              ) : (
                <Pressable onPress={() => onUploadEpisode(season.season, episode.ep)} disabled={!!uploadingEpisodeKey}>
                  <Text style={{ color: colors.primary, fontFamily: "Inter_500Medium", fontSize: 12 }}>Choose and upload episode video</Text>
                </Pressable>
              )}
              {season.episodes.length > 1 ? <Pressable onPress={() => removeEpisode(season.season, episode.ep)} disabled={!!uploadingEpisodeKey}><Text style={{ color: colors.destructive, fontFamily: "Inter_400Regular", fontSize: 12 }}>Remove episode</Text></Pressable> : null}
            </View>
          ))}
          <Pressable onPress={() => addEpisode(season.season)} disabled={!!uploadingEpisodeKey}><Text style={{ color: colors.primary, fontFamily: "Inter_500Medium" }}>Add episode</Text></Pressable>
        </View>
      ))}
    </View>
  );
}

function Field({
  label, colors, ...input
}: {
  label: string;
  colors: ReturnType<typeof useColors>;
} & React.ComponentProps<typeof TextInput>) {
  return (
    <View>
      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11, marginBottom: 4 }}>
        {label}
      </Text>
      <TextInput
        {...input}
        placeholderTextColor={colors.mutedForeground}
        style={[
          styles.input,
          {
            backgroundColor: colors.card,
            color: colors.foreground,
            borderColor: colors.border,
            minHeight: input.multiline ? 80 : undefined,
            textAlignVertical: input.multiline ? "top" : undefined,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    overflow: "hidden",
  },
  tileImage: { ...StyleSheet.absoluteFillObject, opacity: 0.5 },
  input: {
    borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 12,
    fontFamily: "Inter_500Medium", fontSize: 14,
  },
  switchRow: {
    flexDirection: "row", alignItems: "center",
    padding: 14, borderRadius: 10, borderWidth: 1,
  },
  publishBtn: { paddingVertical: 16, borderRadius: 10, alignItems: "center" },
});

// silence unused import (ScrollView/View imported elsewhere is needed for some platforms)
void ScrollView; void View;
