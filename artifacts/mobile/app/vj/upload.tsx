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

import { VjScaffold } from "@/components/VjScaffold";
import { useColors } from "@/hooks/useColors";
import { getVjToken, vjJson } from "@/lib/vj-fetch";

const baseUrl = process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "";

interface PresignResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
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
}

const initial: UploadState = { picked: null, uploading: false, progress: 0, publicUrl: null };

export default function VjUploadScreen() {
  const colors = useColors();
  const router = useRouter();

  const [poster, setPoster] = useState<UploadState>(initial);
  const [video, setVideo] = useState<UploadState>(initial);

  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [duration, setDuration] = useState("120 min");
  const [rating, setRating] = useState("PG");
  const [actors, setActors] = useState("");
  const [vj, setVj] = useState("");
  const [isFree, setIsFree] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
    setter({ picked: { uri, name: fname, mime }, uploading: true, progress: 0, publicUrl: null });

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
      setter({ picked: { uri, name: fname, mime }, uploading: false, progress: 1, publicUrl: presign.publicUrl });
    } catch (err) {
      setter(initial);
      Alert.alert(`${kind === "image" ? "Poster" : "Video"} upload failed`, err instanceof Error ? err.message : "Unknown error");
    }
  };

  const submit = async () => {
    if (!poster.publicUrl) { Alert.alert("Missing poster", "Please upload a poster image first."); return; }
    if (!video.publicUrl) { Alert.alert("Missing video", "Please upload a video file first."); return; }
    if (!title.trim() || !genre.trim() || !description.trim()) {
      Alert.alert("Missing info", "Title, genre, and description are required.");
      return;
    }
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
          vj: vj.trim(),
          imageUrl: poster.publicUrl,
          videoUrl: video.publicUrl,
          isFree,
        }),
      });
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
          <UploaderTile
            label="Video"
            kind="video"
            state={video}
            onPick={() => pickAndUpload("video")}
            colors={colors}
          />
        </View>

        {/* Form */}
        <View style={{ marginTop: 24, gap: 14 }}>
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
          <Field label="VJ" value={vj} onChangeText={setVj} colors={colors} />

          <View style={[styles.switchRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>Free movie</Text>
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
                Anyone signed in can watch
              </Text>
            </View>
            <Switch value={isFree} onValueChange={setIsFree} thumbColor={colors.primary} />
          </View>
        </View>

        <Pressable
          onPress={submit}
          disabled={submitting}
          style={({ pressed }) => [
            styles.publishBtn,
            { backgroundColor: colors.primary, marginTop: 24, opacity: pressed || submitting ? 0.7 : 1 },
          ]}
        >
          {submitting
            ? <ActivityIndicator color={colors.primaryForeground} />
            : <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 15 }}>Publish movie</Text>}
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
        {state.uploading ? `Uploading ${Math.round(state.progress * 100)}%` : done ? "Uploaded ✓" : "Tap to choose"}
      </Text>
      {state.uploading ? (
        <View style={{ marginTop: 8, height: 3, width: "80%", backgroundColor: colors.secondary, borderRadius: 2, overflow: "hidden" }}>
          <View style={{ height: "100%", width: `${Math.round(state.progress * 100)}%`, backgroundColor: colors.primary }} />
        </View>
      ) : null}
    </Pressable>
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
