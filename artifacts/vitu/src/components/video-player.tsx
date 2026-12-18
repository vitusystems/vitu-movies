import { useState, useRef, useEffect, useCallback } from "react";
import Hls from "hls.js";
import { useAuth } from "@clerk/react";
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, SkipForward, SkipBack, Download, RotateCcw, RotateCw, Cast } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { toast } from "@/hooks/use-toast";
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
interface RemotePlaybackController extends EventTarget {
  state: "connecting" | "connected" | "disconnected";
  prompt: () => Promise<void>;
}
type CastableVideoElement = HTMLVideoElement & {
  remote?: RemotePlaybackController;
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
};

interface WebCastSession {
  loadMedia: (request: unknown) => Promise<unknown>;
  getMediaSession?: () => { getEstimatedTime?: () => number } | null;
}

interface WebCastContext {
  setOptions: (options: { receiverApplicationId: string; autoJoinPolicy: string }) => void;
  requestSession: () => Promise<void>;
  getCurrentSession: () => WebCastSession | null;
  addEventListener: (type: string, listener: (event: { sessionState?: string }) => void) => void;
  removeEventListener: (type: string, listener: (event: { sessionState?: string }) => void) => void;
}

interface GoogleCastRuntime {
  cast?: {
    framework?: {
      CastContext: { getInstance: () => WebCastContext };
      CastContextEventType?: { SESSION_STATE_CHANGED?: string };
      SessionState?: { SESSION_STARTED?: string; SESSION_RESUMED?: string; SESSION_ENDED?: string };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy?: { ORIGIN_SCOPED?: string };
      media?: {
        DEFAULT_MEDIA_RECEIVER_APP_ID?: string;
        StreamType?: { BUFFERED?: string };
        MetadataType?: { MOVIE?: number };
        MediaInfo: new (contentId: string, contentType: string) => {
          contentId: string;
          contentType: string;
          streamType: string;
          metadata: unknown;
        };
        LoadRequest: new (mediaInfo: unknown) => {
          currentTime: number;
          autoplay: boolean;
          mediaInfo: unknown;
        };
        GenericMediaMetadata: new () => { metadataType?: number; title: string; images?: unknown[] };
        Image?: new (url: string) => unknown;
      };
    };
  };
  __onGCastApiAvailable?: (available: boolean) => void;
}

let googleCastSdkPromise: Promise<boolean> | null = null;

function loadGoogleCastSdk(): Promise<boolean> {
  const runtime = window as unknown as GoogleCastRuntime;
  if (runtime.cast?.framework && runtime.chrome?.cast?.media) return Promise.resolve(true);
  if (googleCastSdkPromise) return googleCastSdkPromise;

  googleCastSdkPromise = new Promise((resolve) => {
    let settled = false;
    const settle = (available: boolean) => {
      if (settled) return;
      settled = true;
      resolve(available);
    };

    const previousCallback = runtime.__onGCastApiAvailable;
    runtime.__onGCastApiAvailable = (available) => {
      previousCallback?.(available);
      settle(available && !!runtime.cast?.framework && !!runtime.chrome?.cast?.media);
    };

    const scriptId = "vitu-google-cast-sdk";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      script.onerror = () => settle(false);
      document.head.appendChild(script);
    } else {
      script.addEventListener("error", () => settle(false), { once: true });
    }

    window.setTimeout(() => settle(!!runtime.cast?.framework && !!runtime.chrome?.cast?.media), 15_000);
  });
  return googleCastSdkPromise;
}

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
  const playbackSrcRef = useRef(src);
  const [progress, setProgress] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isTouching, setIsTouching] = useState(false);
  const [canCast, setCanCast] = useState(false);
  const [isCasting, setIsCasting] = useState(false);
  const [castSdkReady, setCastSdkReady] = useState(false);
  const castContextRef = useRef<WebCastContext | null>(null);
  const castPositionRef = useRef(0);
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
    const oldVideo = videoRef.current;
    if (
      playbackSrcRef.current !== src
      && oldVideo
      && resumeKey
      && resumeAppliedRef.current
    ) {
      savePosition(resumeKey, oldVideo.currentTime, oldVideo.duration);
    }
    setPlaybackSrc(src);
    playbackSrcRef.current = src;
    playbackAttemptedRef.current = false;
    resumeAppliedRef.current = false;
    lastSavedPositionRef.current = 0;
    setPlaybackError(false);
    setIsPreparingPlayback(!!src);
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
    let restoredPosition = false;
    if (resumeKey) {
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
        restoredPosition = true;
      } else if (savedSeconds !== null) {
        clearSavedPosition(resumeKey);
      }
    }
    if (!restoredPosition && /\.m3u8(?:$|[?#])/i.test(playbackSrcRef.current)) {
      video.currentTime = 0;
      setCurrentTime(0);
      setProgress(0);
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
    const failPlayback = () => {
      setPlaybackError(true);
      setIsPreparingPlayback(false);
    };
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const handleVideoError = () => {
      console.warn("Movie playback could not start", { code: video.error?.code });
      failPlayback();
      if (retries < 2) {
        retries++;
        retryTimer = setTimeout(() => {
          playbackAttemptedRef.current = false;
          video.load();
        }, 5000 * retries);
      }
    };
    video.addEventListener("error", handleVideoError);
    const isHls = /\.m3u8(?:$|[?#])/i.test(playbackSrc);
    const source = playbackSrc.startsWith("/") ? `${window.location.origin}${basePath}${playbackSrc}` : playbackSrc;
    let hls: Hls | null = null;
    const nativeHlsSupported =
      !!video.canPlayType("application/vnd.apple.mpegurl") ||
      !!video.canPlayType("application/x-mpegURL");
    if (isHls && Hls.isSupported()) {
      hls = new Hls({
        maxBufferLength: 10,
        maxMaxBufferLength: 10,
        backBufferLength: 10,
        startPosition: 0,
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else if (isHls && nativeHlsSupported) {
      video.src = source;
      video.load();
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
      if (retryTimer) clearTimeout(retryTimer);
      video.removeEventListener("error", handleVideoError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [playbackSrc, src]);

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
      if (playbackError || videoRef.current.error) {
        playbackAttemptedRef.current = false;
        setPlaybackError(false);
        videoRef.current.load();
      }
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

  const openCastPicker = async () => {
    const video = videoRef.current as CastableVideoElement | null;
    if (!video) return;

    const runtime = window as unknown as GoogleCastRuntime;
    const castMedia = runtime.chrome?.cast?.media;
    const castContext = castContextRef.current;
    if (castSdkReady && castMedia && castContext) {
      try {
        // requestSession must be called directly from the click gesture so Chrome
        // can open its native device picker.
        const sessionRequest = castContext.requestSession();
        await sessionRequest;
        const session = castContext.getCurrentSession();
        if (!session) throw new Error("No playback device was selected.");

        const contentUrl = video.currentSrc || video.src || playbackSrc;
        const isHls = /\.m3u8(?:$|[?#])/i.test(contentUrl);
        const mediaInfo = new castMedia.MediaInfo(
          contentUrl,
          isHls ? "application/vnd.apple.mpegurl" : "video/mp4",
        );
        mediaInfo.streamType = castMedia.StreamType?.BUFFERED ?? "BUFFERED";

        const metadata = new castMedia.GenericMediaMetadata();
        metadata.metadataType = castMedia.MetadataType?.MOVIE;
        metadata.title = downloadTitle || "Vitu movie";
        if (poster) {
          metadata.images = [castMedia.Image ? new castMedia.Image(poster) : { url: poster }];
        }
        mediaInfo.metadata = metadata;

        const loadRequest = new castMedia.LoadRequest(mediaInfo);
        loadRequest.currentTime = Math.max(0, video.currentTime);
        loadRequest.autoplay = true;
        await session.loadMedia(loadRequest);
        castPositionRef.current = video.currentTime;
        video.pause();
        setIsCasting(true);
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "";
        if (errorName !== "AbortError" && errorName !== "cancel") {
          toast({
            title: "Could not start casting",
            description: "Make sure your TV or Chromecast is on the same Wi-Fi network, then try again.",
            variant: "destructive",
          });
        }
      }
      return;
    }

    if (typeof video.remote?.prompt === "function") {
      try {
        await video.remote.prompt();
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "AbortError") {
          toast({
            title: "Could not open the device picker",
            description: "Check that this browser supports casting and that a device is available on your network.",
            variant: "destructive",
          });
        }
      }
      return;
    }
    if (typeof video.webkitShowPlaybackTargetPicker === "function") {
      video.webkitShowPlaybackTargetPicker();
      return;
    }
    if (!castSdkReady) {
      toast({
        title: "Casting is still loading",
        description: "Wait a moment and try again. Chromecast works in Chrome and supported Chromium browsers.",
      });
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
    const video = videoRef.current as CastableVideoElement | null;
    if (!video) return;
    const remote = video.remote;
    const runtime = window as unknown as GoogleCastRuntime;
    const userAgent = navigator.userAgent;
    const canUseGoogleCastSdk = /(?:Chrome|Chromium|Edg)\//i.test(userAgent)
      && !/(?:CriOS|FxiOS|EdgiOS)\//i.test(userAgent);
    const canUseRemotePlayback = typeof remote?.prompt === "function";
    const canUseAirPlay = typeof video.webkitShowPlaybackTargetPicker === "function";
    const updateCastingState = () => {
      setIsCasting(remote?.state === "connected" || video.webkitCurrentPlaybackTargetIsWireless === true);
    };
    setCanCast(canUseGoogleCastSdk || canUseRemotePlayback || canUseAirPlay);
    updateCastingState();
    remote?.addEventListener("connecting", updateCastingState);
    remote?.addEventListener("connect", updateCastingState);
    remote?.addEventListener("disconnect", updateCastingState);
    video.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", updateCastingState);

    let disposed = false;
    let context: WebCastContext | null = null;
    let onCastSessionState: ((event: { sessionState?: string }) => void) | null = null;
    if (canUseGoogleCastSdk) {
      void loadGoogleCastSdk().then((available) => {
        if (disposed || !available) return;
        const framework = runtime.cast?.framework;
        const castApi = runtime.chrome?.cast;
        if (!framework || !castApi?.media) return;

        context = framework.CastContext.getInstance();
        context.setOptions({
          receiverApplicationId: castApi.media.DEFAULT_MEDIA_RECEIVER_APP_ID ?? "CC1AD845",
          autoJoinPolicy: castApi.AutoJoinPolicy?.ORIGIN_SCOPED ?? "origin_scoped",
        });
        castContextRef.current = context;
        setCastSdkReady(true);
        setCanCast(true);

        const eventType = framework.CastContextEventType?.SESSION_STATE_CHANGED ?? "SESSION_STATE_CHANGED";
        const states = framework.SessionState;
        onCastSessionState = (event) => {
          const state = event.sessionState;
          if (
            state === states?.SESSION_STARTED
            || state === states?.SESSION_RESUMED
            || state === "SESSION_STARTED"
            || state === "SESSION_RESUMED"
          ) {
            setIsCasting(true);
          } else if (state === states?.SESSION_ENDED || state === "SESSION_ENDED") {
            setIsCasting(false);
            const activeVideo = videoRef.current;
            const resumeAt = castPositionRef.current;
            if (activeVideo && resumeAt > 0) {
              activeVideo.currentTime = Math.min(resumeAt, Number.isFinite(activeVideo.duration) ? activeVideo.duration : resumeAt);
              void activeVideo.play().catch(() => undefined);
            }
            castPositionRef.current = 0;
          }
        };
        context.addEventListener(eventType, onCastSessionState);
      }).catch(() => {
        if (!disposed) setCastSdkReady(false);
      });
    } else {
      setCastSdkReady(false);
    }

    return () => {
      disposed = true;
      if (context && onCastSessionState) {
        const eventType = runtime.cast?.framework?.CastContextEventType?.SESSION_STATE_CHANGED ?? "SESSION_STATE_CHANGED";
        context.removeEventListener(eventType, onCastSessionState);
      }
      if (castContextRef.current === context) castContextRef.current = null;
      remote?.removeEventListener("connecting", updateCastingState);
      remote?.removeEventListener("connect", updateCastingState);
      remote?.removeEventListener("disconnect", updateCastingState);
      video.removeEventListener("webkitcurrentplaybacktargetiswirelesschanged", updateCastingState);
    };
  }, [playbackSrc]);

  useEffect(() => {
    if (!isCasting) return;
    const timer = window.setInterval(() => {
      const estimatedTime = castContextRef.current
        ?.getCurrentSession()
        ?.getMediaSession?.()
        ?.getEstimatedTime?.();
      if (typeof estimatedTime === "number" && Number.isFinite(estimatedTime) && estimatedTime >= 0) {
        castPositionRef.current = estimatedTime;
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCasting]);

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
        poster={poster}
        tabIndex={0}
        aria-label={`${downloadTitle || "Movie"} video player. Press OK to play or pause; use left and right to seek.`}
        data-testid="video-player-element"
        className="w-full h-full object-contain"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onLoadedData={handlePlaybackReady}
        onCanPlay={handlePlaybackReady}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          persistCurrentPosition();
          setIsPlaying(false);
        }}
        onEnded={handleEnded}
        onClick={togglePlay}
        onContextMenu={(e) => e.preventDefault()}
        controls={false}
        controlsList="nodownload"
        disablePictureInPicture
        playsInline
        webkit-playsinline="true"
        preload="metadata"
      />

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
            {canCast && (
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); void openCastPicker(); }}
                aria-label={isCasting ? "Choose another playback device" : "Cast movie to a device"}
                title={isCasting ? "Choose playback device" : "Cast"}
                data-testid="button-video-cast"
                className={cn(
                  "text-white transition-colors outline-none",
                  isCasting ? "text-primary" : "text-white/70 hover:text-primary",
                )}
              >
                <Cast size={19} />
              </button>
            )}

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
