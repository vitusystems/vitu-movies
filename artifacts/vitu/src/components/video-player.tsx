import { useState, useRef, useEffect, useCallback } from "react";
import Hls from "hls.js";
import { useAuth } from "@clerk/react";
import { usePrepareMoviePlayback } from "@workspace/api-client-react";
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, SkipForward, SkipBack, Download, RotateCcw, RotateCw, LoaderCircle } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const WATCH_HEARTBEAT_MS = 15_000;
const RESUME_MIN_SECONDS = 5;
const RESUME_FINISHED_GAP_SECONDS = 30;
const RESUME_SAVE_INTERVAL_SECONDS = 5;

function readSavedPosition(key: string): number | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "null") as { seconds?: unknown } | null;
    return typeof parsed?.seconds === "number" && Number.isFinite(parsed.seconds) && parsed.seconds > 0
      ? parsed.seconds
      : null;
  } catch {
    return null;
  }
}

function savePosition(key: string, seconds: number, duration: number): void {
  try {
    if (
      !Number.isFinite(seconds)
      || seconds < RESUME_MIN_SECONDS
      || (Number.isFinite(duration) && duration > 0 && seconds >= duration - RESUME_FINISHED_GAP_SECONDS)
    ) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify({ seconds }));
  } catch {
    // Resume data is optional; storage failures must not interrupt playback.
  }
}

function clearSavedPosition(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Resume data is optional; storage failures must not interrupt playback.
  }
}

interface Episode { ep: number; title: string; url: string; playbackUrl?: string | null; }
interface Season { season: number; episodes: Episode[]; }

interface VideoPlayerProps {
  src: string;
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
  src, poster, onEnded, seasons, currentSeason, currentEpisode, onEpisodeChange,
  downloadable, downloadTitle, onDownload, downloadPending, watchMovieId, watchSeason, watchEpisode,
}: VideoPlayerProps) {
  const { getToken, isSignedIn, userId } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const watchUpdateQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPreparingPlayback, setIsPreparingPlayback] = useState(true);
  const [playbackError, setPlaybackError] = useState(false);
  const [playbackSrc, setPlaybackSrc] = useState(src);
  const [compatibleStreamProgress, setCompatibleStreamProgress] = useState<number | null>(null);
  const prepareMoviePlayback = usePrepareMoviePlayback();
  const fallbackTriedRef = useRef(false);
  const fallbackPositionRef = useRef<number | null>(null);
  const compatibleFallbackTriedRef = useRef(false);
  const compatibleFallbackPreparingRef = useRef(false);
  const compatibleFallbackRequestRef = useRef(0);
  const hlsSourceId = src.match(/\/api\/media\/hls\/([a-f0-9]{64})\/index\.m3u8(?:$|[?#])/i)?.[1];
  const originalFallbackSrc = hlsSourceId ? `/api/media/source/${hlsSourceId}` : null;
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
  const resumeAppliedRef = useRef(false);
  const lastSavedPositionRef = useRef(0);
  const mediaKey = watchSeason !== undefined && watchEpisode !== undefined
    ? `s${watchSeason}-e${watchEpisode}`
    : "movie";
  const resumeKey = watchMovieId && userId
    ? `vitu.playback-position.v1:${userId}:${watchMovieId}:${mediaKey}`
    : null;

  useEffect(() => {
    setPlaybackSrc(src);
    fallbackTriedRef.current = false;
    fallbackPositionRef.current = null;
    compatibleFallbackTriedRef.current = false;
    compatibleFallbackPreparingRef.current = false;
    setCompatibleStreamProgress(null);
    playbackAttemptedRef.current = false;
    resumeAppliedRef.current = false;
    lastSavedPositionRef.current = 0;
    setPlaybackError(false);
    setIsPreparingPlayback(!!src);
    return () => {
      compatibleFallbackRequestRef.current += 1;
      compatibleFallbackPreparingRef.current = false;
    };
  }, [resumeKey, src]);

  const persistCurrentPosition = useCallback(() => {
    const video = videoRef.current;
    if (!video || !resumeKey || !resumeAppliedRef.current) return;
    savePosition(resumeKey, video.currentTime, video.duration);
    lastSavedPositionRef.current = video.currentTime;
  }, [resumeKey]);

  useEffect(() => {
    const persistOnPageHide = () => persistCurrentPosition();
    window.addEventListener("pagehide", persistOnPageHide);
    return () => {
      persistCurrentPosition();
      window.removeEventListener("pagehide", persistOnPageHide);
    };
  }, [persistCurrentPosition]);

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

  const handlePlaybackReady = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setIsPreparingPlayback(false);
    setPlaybackError(false);
    if (playbackAttemptedRef.current) return;
    playbackAttemptedRef.current = true;
    resumeAppliedRef.current = true;
    if (fallbackPositionRef.current !== null) {
      const fallbackPosition = fallbackPositionRef.current;
      const target = Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(fallbackPosition, video.duration - 1)
        : fallbackPosition;
      video.currentTime = Math.max(0, target);
      setCurrentTime(Math.max(0, target));
      fallbackPositionRef.current = null;
    } else if (resumeKey) {
      const savedSeconds = readSavedPosition(resumeKey);
      if (
        savedSeconds !== null
        && (!Number.isFinite(video.duration) || video.duration <= 0 || savedSeconds < video.duration - RESUME_FINISHED_GAP_SECONDS)
      ) {
        video.currentTime = savedSeconds;
        setCurrentTime(savedSeconds);
        if (Number.isFinite(video.duration) && video.duration > 0) {
          setProgress((savedSeconds / video.duration) * 100);
        }
        lastSavedPositionRef.current = savedSeconds;
      } else if (savedSeconds !== null) {
        clearSavedPosition(resumeKey);
      }
    }
    void video.play().catch(async () => {
      if (!video.isConnected) return;
      video.muted = true;
      setIsMuted(true);
      try {
        await video.play();
      } catch {
        if (video.isConnected) setIsPlaying(false);
      }
    });
  }, [resumeKey]);

  useEffect(() => {
    const video = videoRef.current;
    playbackAttemptedRef.current = false;
    setPlaybackError(false);
    setIsPreparingPlayback(!!src);
    if (!video || !src) {
      setIsPreparingPlayback(false);
      return;
    }
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      handlePlaybackReady();
    }
  }, [handlePlaybackReady, src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playbackSrc) return;
    const sourceMatch = src.match(/\/api\/media\/movie\/(\d+)\/([a-f0-9]{64})(?:$|[?#])/i);
    const failPlayback = () => {
      if (originalFallbackSrc && playbackSrc !== originalFallbackSrc && !fallbackTriedRef.current) {
        fallbackTriedRef.current = true;
        fallbackPositionRef.current = video.currentTime > 0 ? video.currentTime : null;
        playbackAttemptedRef.current = false;
        resumeAppliedRef.current = false;
        setPlaybackSrc(originalFallbackSrc);
        setPlaybackError(false);
        setIsPreparingPlayback(true);
        return;
      }
      if (fallbackTriedRef.current && playbackSrc !== originalFallbackSrc) return;
      if (sourceMatch && playbackSrc === src && !compatibleFallbackTriedRef.current) {
        compatibleFallbackTriedRef.current = true;
        compatibleFallbackPreparingRef.current = true;
        const requestId = ++compatibleFallbackRequestRef.current;
        fallbackPositionRef.current = video.currentTime > 0 ? video.currentTime : null;
        playbackAttemptedRef.current = false;
        resumeAppliedRef.current = false;
        setPlaybackError(false);
        setIsPreparingPlayback(true);
        setCompatibleStreamProgress(0);
        void (async () => {
          try {
            const deadline = Date.now() + 30 * 60 * 1000;
            while (Date.now() < deadline) {
              if (compatibleFallbackRequestRef.current !== requestId) return;
              const job = await prepareMoviePlayback.mutateAsync({
                movieId: Number(sourceMatch[1]),
                sourceId: sourceMatch[2],
              });
              if (compatibleFallbackRequestRef.current !== requestId) return;
              setCompatibleStreamProgress(job.progress);
              if (job.status === "ready" && job.playbackUrl) {
                compatibleFallbackPreparingRef.current = false;
                setCompatibleStreamProgress(null);
                setPlaybackSrc(job.playbackUrl);
                return;
              }
              if (job.status === "failed") {
                throw new Error(job.error || "Compatible playback could not be prepared");
              }
              await new Promise((resolve) => setTimeout(resolve, 4000));
            }
            throw new Error("Compatible playback preparation timed out");
          } catch {
            if (compatibleFallbackRequestRef.current !== requestId) return;
            compatibleFallbackPreparingRef.current = false;
            setCompatibleStreamProgress(null);
            setPlaybackError(true);
            setIsPreparingPlayback(false);
          }
        })();
        return;
      }
      if (compatibleFallbackPreparingRef.current && playbackSrc === src) return;
      setPlaybackError(true);
      setIsPreparingPlayback(false);
    };
    const handleVideoError = () => failPlayback();
    video.addEventListener("error", handleVideoError);
    const isHls = /\.m3u8(?:$|[?#])/i.test(playbackSrc);
    const source = playbackSrc.startsWith("/") ? `${window.location.origin}${basePath}${playbackSrc}` : playbackSrc;
    let hls: Hls | null = null;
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
        if (data.fatal) {
          failPlayback();
        }
      });
    }

    return () => {
      video.removeEventListener("error", handleVideoError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [originalFallbackSrc, playbackSrc, prepareMoviePlayback.mutateAsync, src]);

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
    const current = videoRef.current.currentTime;
    const duration = videoRef.current.duration;
    setCurrentTime(current);
    setProgress((current / duration) * 100 || 0);

    if (
      resumeKey
      && resumeAppliedRef.current
      && Math.abs(current - lastSavedPositionRef.current) >= RESUME_SAVE_INTERVAL_SECONDS
    ) {
      savePosition(resumeKey, current, duration);
      lastSavedPositionRef.current = current;
    }

    const buf = videoRef.current.buffered;
    if (buf.length > 0) {
      setBuffered((buf.end(buf.length - 1) / duration) * 100 || 0);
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
    if (resumeKey) clearSavedPosition(resumeKey);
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
        onCanPlay={handlePlaybackReady}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          persistCurrentPosition();
          setIsPlaying(false);
        }}
        onEnded={handleEnded}
        onClick={togglePlay}
        onContextMenu={(e) => e.preventDefault()}
        controlsList="nodownload"
        disablePictureInPicture
        playsInline
        preload="metadata"
      />

      {src && isPreparingPlayback && !playbackError && (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/75 text-white"
          role="status"
          aria-live="polite"
          data-testid="video-buffering"
        >
          <LoaderCircle size={56} className="animate-spin text-primary" aria-hidden="true" />
          <span className="text-sm font-medium">Preparing your movie</span>
          <span className="text-xs text-white/70">
            {compatibleStreamProgress === null
              ? "Playback will start as soon as the stream is ready."
              : `Preparing a compatible stream · ${compatibleStreamProgress}%`}
          </span>
        </div>
      )}
      {src && playbackError && (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/75 px-6 text-center text-sm text-white"
          role="alert"
          data-testid="video-playback-error"
        >
          This movie could not be loaded. Please try again later.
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
          "absolute bottom-0 left-0 right-0 px-4 pb-4 pt-10 bg-gradient-to-t from-black/95 via-black/60 to-transparent transition-opacity duration-300 flex flex-col gap-3",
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
