import type { VideoPlayer } from "expo-video";

export interface CastingControlsProps {
  player: VideoPlayer;
  sourceUrl: string;
  title: string;
  poster?: string;
  onCastingChange?: (isCasting: boolean) => void;
}

export default function CastingControls(_props: CastingControlsProps) {
  return null;
}
