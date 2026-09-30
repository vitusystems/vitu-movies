import { useState, useRef, useEffect, useCallback, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Hls from "hls.js";
import { useAuth } from "@clerk/react";
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, SkipForward, SkipBack, Download, RotateCcw, RotateCw } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const WATCH_HEARTBEAT_MS = 15_000;

interface Episode { ep: number; title: string; url: string; playbackUrl?: string | null; }
interface Season { season: number; episodes: Episode[]; }

interface VideoPlayerProps {
  src: string;
  fallbackSrc?: string;
  poster?: string;
  onEnded?: () => void;
  seasons?: Season[];
  currentSeason?: number;
  currentEpisode?: number;
  onEpisodeChange?: (season: number, episode: number, url: string) => void;
  downloadable?: boolean;
  downloadTitle?: string;
  onDownload?: () => void | Promise<void>;
  downloadPending?: boolean;
  watchMovieId?: number;
  watchSeason?: number;
  watchEpisode?: number;
}

export function VideoPlayer({
  src, fallbackSrc, poster, onEnded, seasons, currentSeason, currentEpisode, onEpisodeChange,
  downloadable, downloadTitle, onDownload, downloadPending, watchMovieId, watchSeason, watchEpisode,
}: VideoPlayerProps) {
  const { getToken, isSignedIn } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const playPauseButtonRef = useRef<HTMLButtonElement>(null);
  const watchUpdateQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPreparingPlayback, setIsPreparingPlayback] = useState(true);
  const [playbackSrc, setPlaybackSrc] = useState(src);
  const [startupSecondsRemaining, setStartupSecondsRemaining] = useState(30);
  const [progress, setProgress] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isTouching, setIsTouching] = useState(false);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const playbackAttemptedRef = useRef(false);
  const fallbackUsedRef = useRef(false);

  useEffect(() => {
    setPlaybackSrc(src);
    fallbackUsedRef.current = false;
  }, [src]);

  const sendWatchState = useCallback((sessionId: string, playing: boolean) => {
    const request = async () => {
      const token = await getToken();
      if (!token || !watchMovieId) return;
      const response = await fetch(
        `${basePath}/api/movies/${watchMovieId}/watch-sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isPlaying: playing }),
        },
      );
      if (!response.ok) throw new Error(`Watch session update failed (${response.status})`);
    };
    watchUpdateQueueRef.current = watchUpdateQueueRef.current
      .catch(() => {})
      .then(request);
    return watchUpdateQueueRef.current;
  }, [getToken, watchMovieId]);

  useEffect(() => {
    if (!watchMovieId || !isSignedIn || !isPlaying) return;

    let disposed = false;
    let sessionId: string | null = null;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    const startSession = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const response = await fetch(`${basePath}/api/movies/${watchMovieId}/watch-sessions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            watchSeason !== undefined && watchEpisode !== undefined
              ? { season: watchSeason, episode: watchEpisode }
              : {},
          ),
        });
        if (!response.ok) return;
        const result: { sessionId: string } = await response.json();
        if (disposed) {
          await sendWatchState(result.sessionId, false);
          return;
        }
        sessionId = result.sessionId;
        heartbeat = setInterval(() => {
          if (sessionId) void sendWatchState(sessionId, true).catch(() => {});
        }, WATCH_HEARTBEAT_MS);
      } catch {
        // Playback remains available if analytics tracking is temporarily unavailable.
      }
    };

    void startSession();
    return () => {
      disposed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (sessionId) void sendWatchState(sessionId, false).catch(() => {});
    };
  }, [getToken, isPlaying, isSignedIn, sendWatchState, watchEpisode, watchMovieId, watchSeason]);

  useEffect(() => {
    const video = videoRef.current;
    setStartupSecondsRemaining(30);
    if (!video || !src) {
      setIsPreparingPlayback(false);
      return;
    }
    setIsPreparingPlayback(true);
    playbackAttemptedRef.current = false;
    let disposed = false;
    const timer = window.setInterval(() => {
      setStartupSecondsRemaining((remaining) => {
        if (remaining <= 1) {
          window.clearInterval(timer);
          if (!playbackAttemptedRef.current) {
            playbackAttemptedRef.current = true;
            void video.play().catch(async () => {
              if (disposed) return;
              video.muted = true;
              setIsMuted(true);
              try { await video.play(); } catch { if (!disposed) setIsPlaying(false); }
            });
          }
          if (!disposed) setIsPreparingPlayback(false);
          return 0;
        }
        return remaining - 1;
      });
    }, 1000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playbackSrc) return;
    let disposed = false;
    const handleVideoError = () => {
      useFallback();
    };
    video.addEventListener("error", handleVideoError);
    const isHls = /\.m3u8(?:$|[?#])/i.test(playbackSrc);
    const source = playbackSrc.startsWith("/") ? `${window.location.origin}${basePath}${playbackSrc}` : playbackSrc;
    let hls: Hls | null = null;
    function useFallback() {
      if (disposed || fallbackUsedRef.current || !fallbackSrc || playbackSrc === fallbackSrc) return;
      fallbackUsedRef.current = true;
      setPlaybackSrc(fallbackSrc);
    }
    const nativeHlsSupported =
      !!video.canPlayType("application/vnd.apple.mpegurl") ||
      !!video.canPlayType("application/x-mpegURL");
    if (isHls && nativeHlsSupported) {
      video.src = source;
      video.load();
    } else if (isHls && Hls.isSupported()) {
      hls = new Hls({
        maxBufferLength: 10,
        maxMaxBufferLength: 10,
        backBufferLength: 10,
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else {
      video.src = source;
      video.load();
    }

    if (hls) {
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) useFallback();
      });
    }

    return () => {
      disposed = true;
      video.removeEventListener("error", handleVideoError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [fallbackSrc, playbackSrc]);

  const scheduleHideControls = useCallback(() => {
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (controlsRef.current?.contains(document.activeElement)) return;
      setShowControls(false);
    }, 3000);
  }, []);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
    } else {
      void videoRef.current.play().catch(() => setIsPlaying(false));
    }
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    setCurrentTime(videoRef.current.currentTime);
    setProgress((videoRef.current.currentTime / videoRef.current.duration) * 100 || 0);

    const buf = videoRef.current.buffered;
    if (buf.length > 0) {
      setBuffered((buf.end(buf.length - 1) / videoRef.current.duration) * 100 || 0);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) setDuration(videoRef.current.duration);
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
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (value: number[]) => {
    const newVolume = value[0] / 100;
    if (videoRef.current) {
      videoRef.current.volume = newVolume;
      setVolume(newVolume);
      setIsMuted(newVolume === 0);
    }
  };

  const handleVideoKeyDown = (event: ReactKeyboardEvent<HTMLVideoElement>) => {
    if (
      event.defaultPrevented ||
      document.documentElement.dataset.tvMode !== "true"
    ) {
      return;
    }

    const legacyKeyByCode: Record<number, string> = {
      13: "Enter",
      32: " ",
      37: "ArrowLeft",
      38: "ArrowUp",
      39: "ArrowRight",
      40: "ArrowDown",
      24: "AudioVolumeUp",
      25: "AudioVolumeDown",
      179: "MediaPlayPause",
      412: "MediaRewind",
      415: "MediaPlay",
      417: "MediaFastForward",
    };
    const key = legacyKeyByCode[event.keyCode] ?? event.key;
    if (key === "Enter" || key === " " || key === "MediaPlayPause" || key === "PlayPause") {
      event.preventDefault();
      togglePlay();
    } else if (key === "MediaPlay") {
      event.preventDefault();
      void videoRef.current?.play().catch(() => setIsPlaying(false));
    } else if (key === "MediaPause") {
      event.preventDefault();
      videoRef.current?.pause();
    } else if (key === "ArrowLeft" || key === "MediaRewind") {
      event.preventDefault();
      skipBack();
    } else if (key === "ArrowRight" || key === "MediaFastForward") {
      event.preventDefault();
      skipForward();
    } else if (key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      setShowControls(true);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      window.requestAnimationFrame(() => playPauseButtonRef.current?.focus());
    } else {
      return;
    }

    setShowControls(true);
    scheduleHideControls();
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        if ("orientation" in screen && (screen.orientation as any).lock) {
          (screen.orientation as any).lock("landscape").catch(() => {});
        }
      } else {
        await document.exitFullscreen();
        if ("orientation" in screen && (screen.orientation as any).unlock) {
          (screen.orientation as any).unlock();
        }
      }
    } catch {}
  };

  const skipBack = () => {
    if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
  };

  const skipForward = () => {
    if (videoRef.current) videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 10);
  };

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    const handleRemoteMediaKey = (event: KeyboardEvent) => {
      if (document.documentElement.dataset.tvMode !== "true") return;

      const legacyKeyByCode: Record<number, string> = {
        179: "MediaPlayPause",
        412: "MediaRewind",
        413: "MediaStop",
        415: "MediaPlay",
        417: "MediaFastForward",
        24: "AudioVolumeUp",
        25: "AudioVolumeDown",
      };
      const key = legacyKeyByCode[event.keyCode] ?? event.key;
      if (
        ![
          "MediaPlay",
          "MediaPause",
          "MediaPlayPause",
          "PlayPause",
          "MediaFastForward",
          "MediaRewind",
          "MediaStop",
          "AudioVolumeUp",
          "AudioVolumeDown",
        ].includes(key)
      ) {
        return;
      }

      const video = videoRef.current;
      if (!video) return;
      event.preventDefault();

      if (key === "MediaPlay" && video.paused) {
        void video.play().catch(() => setIsPlaying(false));
      } else if (key === "MediaPause" && !video.paused) {
        video.pause();
      } else if ((key === "MediaPlayPause" || key === "PlayPause") && video.paused) {
        void video.play().catch(() => setIsPlaying(false));
      } else if ((key === "MediaPlayPause" || key === "PlayPause") && !video.paused) {
        video.pause();
      } else if (key === "MediaFastForward") {
        video.currentTime = Math.min(duration, video.currentTime + 10);
      } else if (key === "MediaRewind") {
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (key === "MediaStop") {
        video.pause();
        video.currentTime = 0;
      } else {
        const delta = key === "AudioVolumeUp" ? 0.05 : -0.05;
        const nextVolume = Math.min(1, Math.max(0, video.volume + delta));
        video.volume = nextVolume;
        video.muted = nextVolume === 0;
        setVolume(nextVolume);
        setIsMuted(nextVolume === 0);
      }

      setShowControls(true);
      scheduleHideControls();
    };

    window.addEventListener("keydown", handleRemoteMediaKey, true);
    return () => window.removeEventListener("keydown", handleRemoteMediaKey, true);
  }, [duration, scheduleHideControls]);

  const handleMouseMove = () => {
    setShowControls(true);
    if (isPlaying) scheduleHideControls();
  };

  const handleMouseLeave = () => {
    if (isPlaying && !isTouching) setShowControls(false);
  };

  const handleTouchStart = () => {
    setIsTouching(true);
    setShowControls(true);
    if (isPlaying) scheduleHideControls();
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
      onEpisodeChange(currentSeason, next.ep, next.playbackUrl ?? next.url);
    } else {
      const nextSeason = seasons.find((s) => s.season === currentSeason + 1);
      if (nextSeason?.episodes.length) {
        const first = nextSeason.episodes[0];
        onEpisodeChange(nextSeason.season, first.ep, first.playbackUrl ?? first.url);
      } else {
        onEnded?.();
      }
    }
  };

  const isSeriesMode = !!(seasons && currentSeason !== undefined && currentEpisode !== undefined && onEpisodeChange);

  const hasNext = (() => {
    if (!isSeriesMode || !seasons || currentSeason === undefined || currentEpisode === undefined) return false;
    const season = seasons.find((s) => s.season === currentSeason);
    if (!season) return false;
    const epIndex = season.episodes.findIndex((e) => e.ep === currentEpisode);
    if (epIndex !== -1 && epIndex < season.episodes.length - 1) return true;
    return !!seasons.find((s) => s.season === currentSeason + 1);
  })();

  const hasPrev = (() => {
    if (!isSeriesMode || !seasons || currentSeason === undefined || currentEpisode === undefined) return false;
    const season = seasons.find((s) => s.season === currentSeason);
    if (!season) return false;
    const epIndex = season.episodes.findIndex((e) => e.ep === currentEpisode);
    if (epIndex > 0) return true;
    const prevSeason = seasons.find((s) => s.season === currentSeason - 1);
    return !!(prevSeason && prevSeason.episodes.length > 0);
  })();

  const playPrev = () => {
    if (!isSeriesMode || !seasons || currentSeason === undefined || currentEpisode === undefined || !onEpisodeChange) return;
    const season = seasons.find((s) => s.season === currentSeason);
    if (!season) return;
    const epIndex = season.episodes.findIndex((e) => e.ep === currentEpisode);
    if (epIndex > 0) {
      const prev = season.episodes[epIndex - 1];
      onEpisodeChange(currentSeason, prev.ep, prev.playbackUrl ?? prev.url);
      return;
    }
    const prevSeason = seasons.find((s) => s.season === currentSeason - 1);
    if (prevSeason?.episodes.length) {
      const last = prevSeason.episodes[prevSeason.episodes.length - 1];
      onEpisodeChange(prevSeason.season, last.ep, last.playbackUrl ?? last.url);
    }
  };

  const formatTime = (t: number) => {
    if (isNaN(t)) return "00:00";
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video bg-black rounded-lg overflow-hidden group flex items-center justify-center"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        tabIndex={0}
        aria-label={`${downloadTitle || "Movie"} video player. Press OK to play or pause; use left and right to seek.`}
        data-testid="video-player-element"
        className="w-full h-full object-contain"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        onClick={togglePlay}
        onKeyDown={handleVideoKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        controlsList="nodownload"
        disablePictureInPicture
        playsInline
        preload="auto"
      />

      {src && isPreparingPlayback && (
        <div
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/75 text-white"
          role="progressbar"
          aria-label="Buffering video"
          aria-valuemin={0}
           aria-valuemax={30}
           aria-valuenow={30 - startupSecondsRemaining}
          data-testid="video-buffering"
        >
          <div className="relative h-20 w-20">
            <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90 text-primary">
              <circle
                cx="40"
                cy="40"
                r="32"
                fill="none"
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="5"
              />
              <circle
                cx="40"
                cy="40"
                r="32"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={201.06}
                 strokeDashoffset={201.06 * (startupSecondsRemaining / 30)}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold">
               {startupSecondsRemaining}s
            </span>
          </div>
          <span className="text-sm font-medium">Preparing your movie</span>
          <span className="text-xs text-white/70">
             Starting playback in {startupSecondsRemaining} seconds
          </span>
        </div>
      )}

      {/* Center Play/Pause Overlay */}
      {!isPlaying && !isPreparingPlayback && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
          <div className="w-20 h-20 rounded-full bg-primary/90 flex items-center justify-center text-primary-foreground shadow-[0_0_30px_rgba(74,222,128,0.5)]">
            <Play size={40} className="ml-2" />
          </div>
        </div>
      )}

      {/* Skip buttons (tap zones) */}
      <div className="absolute inset-0 flex pointer-events-none">
        <button
          className="flex-1 flex items-center justify-center pointer-events-auto opacity-0"
          onDoubleClick={skipBack}
          onClick={togglePlay}
          aria-label="Skip back 10s"
        />
        <button
          className="flex-1 flex items-center justify-center pointer-events-auto opacity-0"
          onDoubleClick={skipForward}
          onClick={togglePlay}
          aria-label="Skip forward 10s"
        />
      </div>

      {/* Controls */}
      <div
        ref={controlsRef}
        className={cn(
          "tv-video-controls absolute bottom-0 left-0 right-0 px-4 pb-4 pt-10 bg-gradient-to-t from-black/95 via-black/60 to-transparent transition-opacity duration-300 flex flex-col gap-3",
          showControls ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        aria-hidden={!showControls}
        onFocusCapture={() => {
          if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
          setShowControls(true);
        }}
        onBlurCapture={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            scheduleHideControls();
          }
        }}
      >
        {/* Progress bar */}
        <div className="relative w-full h-1.5 bg-white/20 rounded-full cursor-pointer group/bar">
          {/* Buffered */}
          <div
            className="absolute left-0 top-0 h-full bg-white/30 rounded-full transition-all"
            style={{ width: `${buffered}%` }}
          />
          <Slider
            value={[progress]}
            max={100}
            step={0.1}
            onValueChange={handleSeek}
            className="absolute inset-0 w-full [&>span:first-child]:bg-transparent [&_[role=slider]]:bg-primary [&_[role=slider]]:border-primary [&_[role=slider]]:w-3 [&_[role=slider]]:h-3 [&>span>span]:bg-primary [&>span>span]:h-1.5"
          />
        </div>

        {/* Buttons row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Play/Pause */}
            <button
              ref={playPauseButtonRef}
              onClick={togglePlay}
              className="text-white hover:text-primary transition-colors outline-none"
              aria-label={isPlaying ? "Pause playback" : "Start playback"}
              data-testid="button-video-play-pause"
            >
              {isPlaying ? <Pause size={22} /> : <Play size={22} />}
            </button>

            {/* Skip ±10s */}
            <button onClick={skipBack} className="text-white/70 hover:text-white transition-colors outline-none hidden sm:block" title="-10s">
              <RotateCcw size={18} />
            </button>
            <button onClick={skipForward} className="text-white/70 hover:text-white transition-colors outline-none hidden sm:block" title="+10s">
              <RotateCw size={18} />
            </button>

            {/* Series-only: Previous / Next episode */}
            {isSeriesMode && (
              <>
                <button
                  onClick={playPrev}
                  disabled={!hasPrev}
                  className="text-white hover:text-primary transition-colors outline-none disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Previous Episode"
                  aria-label="Previous episode"
                >
                  <SkipBack size={20} />
                </button>
                <button
                  onClick={autoplayNext}
                  disabled={!hasNext}
                  className="text-white hover:text-primary transition-colors outline-none disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Next Episode"
                  aria-label="Next episode"
                >
                  <SkipForward size={20} />
                </button>
              </>
            )}

            {/* Volume */}
            <div className="flex items-center gap-2 group/volume">
              <button onClick={toggleMute} className="text-white hover:text-primary transition-colors outline-none">
                {isMuted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              </button>
              <div className="w-0 overflow-hidden group-hover/volume:w-20 transition-all duration-300">
                <Slider
                  value={[isMuted ? 0 : volume * 100]}
                  max={100}
                  onValueChange={handleVolumeChange}
                  className="w-20 cursor-pointer [&>span:first-child]:bg-white/30 [&_[role=slider]]:bg-white [&_[role=slider]]:border-white [&>span>span]:bg-white"
                />
              </div>
            </div>

            {/* Time */}
            <span className="text-xs text-white/80 font-mono hidden sm:block">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Download */}
            {downloadable && src && (
              <button
                type="button"
                disabled={downloadPending}
                aria-label={downloadPending ? "Preparing download" : `Download ${downloadTitle || "movie"}`}
                className="text-white/70 hover:text-primary transition-colors outline-none"
                title={downloadPending ? "Preparing download" : "Download"}
                onClick={(e) => { e.stopPropagation(); void onDownload?.(); }}
              >
                <Download size={18} />
              </button>
            )}

            {/* Fullscreen */}
            <button onClick={toggleFullscreen} className="text-white hover:text-primary transition-colors outline-none">
              {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
