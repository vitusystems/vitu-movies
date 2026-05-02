import { useState, useRef, useEffect } from "react";
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, SkipForward } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

interface Episode {
  ep: number;
  title: string;
  url: string;
}

interface Season {
  season: number;
  episodes: Episode[];
}

interface VideoPlayerProps {
  src: string;
  poster?: string;
  onEnded?: () => void;
  seasons?: Season[];
  currentSeason?: number;
  currentEpisode?: number;
  onEpisodeChange?: (season: number, episode: number, url: string) => void;
}

export function VideoPlayer({ src, poster, onEnded, seasons, currentSeason, currentEpisode, onEpisodeChange }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // When src changes (episode switch), reset and autoplay
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [src]);

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      setProgress((videoRef.current.currentTime / videoRef.current.duration) * 100);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleSeek = (value: number[]) => {
    if (videoRef.current && duration) {
      const newTime = (value[0] / 100) * duration;
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      setProgress(value[0]);
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleVolumeChange = (value: number[]) => {
    const newVolume = value[0] / 100;
    if (videoRef.current) {
      videoRef.current.volume = newVolume;
      setVolume(newVolume);
      setIsMuted(newVolume === 0);
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  };

  const handleMouseLeave = () => {
    if (isPlaying) setShowControls(false);
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setShowControls(true);
    if (seasons && currentSeason !== undefined && currentEpisode !== undefined && onEpisodeChange) {
      autoplayNext();
    } else {
      onEnded?.();
    }
  };

  const autoplayNext = () => {
    if (!seasons || currentSeason === undefined || currentEpisode === undefined || !onEpisodeChange) return;
    const season = seasons.find((s) => s.season === currentSeason);
    if (!season) return;
    const epIndex = season.episodes.findIndex((e) => e.ep === currentEpisode);
    if (epIndex !== -1 && epIndex < season.episodes.length - 1) {
      const next = season.episodes[epIndex + 1];
      onEpisodeChange(currentSeason, next.ep, next.url);
    } else {
      const nextSeason = seasons.find((s) => s.season === currentSeason + 1);
      if (nextSeason && nextSeason.episodes.length > 0) {
        const first = nextSeason.episodes[0];
        onEpisodeChange(nextSeason.season, first.ep, first.url);
      } else {
        onEnded?.();
      }
    }
  };

  const hasNext = (() => {
    if (!seasons || currentSeason === undefined || currentEpisode === undefined) return false;
    const season = seasons.find((s) => s.season === currentSeason);
    if (!season) return false;
    const epIndex = season.episodes.findIndex((e) => e.ep === currentEpisode);
    if (epIndex !== -1 && epIndex < season.episodes.length - 1) return true;
    return !!seasons.find((s) => s.season === currentSeason + 1);
  })();

  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return "00:00";
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video bg-black rounded-lg overflow-hidden group flex items-center justify-center"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        className="w-full h-full object-contain"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onClick={togglePlay}
        onContextMenu={(e) => e.preventDefault()}
        controlsList="nodownload"
        disablePictureInPicture
        playsInline
      />

      {/* Center Play Button Overlay */}
      {!isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
          <div className="w-20 h-20 rounded-full bg-primary/90 flex items-center justify-center text-primary-foreground shadow-[0_0_30px_rgba(74,222,128,0.5)]">
            <Play size={40} className="ml-2" />
          </div>
        </div>
      )}

      {/* Controls Overlay */}
      <div
        className={cn(
          "absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/90 to-transparent transition-opacity duration-300 flex flex-col gap-4",
          showControls ? "opacity-100" : "opacity-0"
        )}
      >
        <div className="w-full flex items-center gap-4">
          <span className="text-xs text-white font-mono min-w-12">{formatTime(currentTime)}</span>
          <Slider
            value={[progress]}
            max={100}
            step={0.1}
            onValueChange={handleSeek}
            className="flex-1 cursor-pointer [&>span:first-child]:bg-white/30 [&_[role=slider]]:bg-primary [&_[role=slider]]:border-primary [&>span>span]:bg-primary"
          />
          <span className="text-xs text-white font-mono min-w-12">{formatTime(duration)}</span>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button onClick={togglePlay} className="text-white hover:text-primary transition-colors outline-none">
              {isPlaying ? <Pause size={24} /> : <Play size={24} />}
            </button>

            {hasNext && onEpisodeChange && (
              <button onClick={autoplayNext} className="text-white hover:text-primary transition-colors outline-none" title="Next Episode">
                <SkipForward size={22} />
              </button>
            )}

            <div className="flex items-center gap-2 group/volume">
              <button onClick={toggleMute} className="text-white hover:text-primary transition-colors outline-none">
                {isMuted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              </button>
              <div className="w-0 overflow-hidden group-hover/volume:w-24 transition-all duration-300">
                <Slider
                  value={[isMuted ? 0 : volume * 100]}
                  max={100}
                  onValueChange={handleVolumeChange}
                  className="w-20 cursor-pointer [&>span:first-child]:bg-white/30 [&_[role=slider]]:bg-white [&_[role=slider]]:border-white [&>span>span]:bg-white"
                />
              </div>
            </div>
          </div>

          <div>
            <button onClick={toggleFullscreen} className="text-white hover:text-primary transition-colors outline-none">
              {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
