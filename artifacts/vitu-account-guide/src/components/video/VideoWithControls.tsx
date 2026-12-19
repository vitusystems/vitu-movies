import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Repeat, Volume2, VolumeX } from 'lucide-react';
import VideoTemplate, { SCENE_DURATIONS } from './VideoTemplate';

const DETAILS = [
  { name: 'Sign in', path: 'src/components/video/video_scenes/Scene1.tsx' },
  { name: 'Welcome screen', path: 'src/components/video/video_scenes/Scene2.tsx' },
  { name: 'Continue with Google', path: 'src/components/video/video_scenes/Scene3.tsx' },
  { name: 'Use your email', path: 'src/components/video/video_scenes/Scene4.tsx' },
  { name: 'Continue or sign up', path: 'src/components/video/video_scenes/Scene5.tsx' },
  { name: 'Sign-in reminder', path: 'src/components/video/video_scenes/Scene6.tsx' },
];
const FULL_KEYS = Object.keys(SCENE_DURATIONS);

function stripSuffix(key: string) {
  return key.replace(/_r[12]$/, '');
}

function rotateDurations(startIndex: number) {
  const rotated: Record<string, number> = {};
  for (let i = 0; i < FULL_KEYS.length; i += 1) {
    const key = FULL_KEYS[(startIndex + i) % FULL_KEYS.length];
    rotated[key] = SCENE_DURATIONS[key as keyof typeof SCENE_DURATIONS];
  }
  return rotated;
}

function lockedDurations(index: number) {
  const key = FULL_KEYS[index];
  const duration = SCENE_DURATIONS[key as keyof typeof SCENE_DURATIONS];
  return { [`${key}_r1`]: duration, [`${key}_r2`]: duration };
}

export default function VideoWithControls() {
  const isIframed = typeof window !== 'undefined' && window.self !== window.top;
  const [activeIndex, setActiveIndex] = useState(0);
  const [locked, setLocked] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const [tick, setTick] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [tapPinned, setTapPinned] = useState(false);
  const sensorRef = useRef<HTMLDivElement | null>(null);
  const elapsedBaseRef = useRef(0);

  const durations = useMemo(
    () => locked ? lockedDurations(activeIndex) : rotateDurations(activeIndex),
    [activeIndex, locked],
  );
  const totalDuration = useMemo(() => Object.values(SCENE_DURATIONS).reduce((sum, duration) => sum + duration, 0), []);
  const activeDuration = SCENE_DURATIONS[FULL_KEYS[activeIndex] as keyof typeof SCENE_DURATIONS];
  const activeStartTime = FULL_KEYS.slice(0, activeIndex).reduce(
    (sum, key) => sum + SCENE_DURATIONS[key as keyof typeof SCENE_DURATIONS],
    0,
  );

  const onSceneChange = useCallback((rawKey: string) => {
    const nextIndex = FULL_KEYS.indexOf(stripSuffix(rawKey));
    if (nextIndex >= 0) setActiveIndex(nextIndex);
    setTick((value) => value + 1);
  }, []);
  const jumpTo = useCallback((index: number) => {
    setActiveIndex(index);
    setPaused(false);
    setMountKey((value) => value + 1);
    setTick((value) => value + 1);
  }, []);
  const toggleLock = useCallback(() => {
    setLocked((value) => !value);
    setPaused(false);
    setMountKey((value) => value + 1);
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    setElapsed(0);
    elapsedBaseRef.current = 0;
  }, [tick]);
  useEffect(() => {
    if (paused) return;
    const startedAt = performance.now();
    const timer = window.setInterval(() => setElapsed(elapsedBaseRef.current + performance.now() - startedAt), 60);
    return () => {
      window.clearInterval(timer);
      elapsedBaseRef.current += performance.now() - startedAt;
    };
  }, [tick, paused]);
  useEffect(() => {
    if (!paused || typeof document.getAnimations !== 'function') return;
    const frozen = document.getAnimations().filter((animation) => animation.playState === 'running');
    frozen.forEach((animation) => animation.pause());
    return () => frozen.forEach((animation) => animation.play());
  }, [paused]);
  useEffect(() => {
    if (!(collapsed && tapPinned)) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      if (sensorRef.current && !sensorRef.current.contains(event.target as Node)) setTapPinned(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [collapsed, tapPinned]);

  if (!isIframed) return <VideoTemplate />;

  const visible = !collapsed || hovering || tapPinned;
  const progress = activeDuration ? Math.min(1, elapsed / activeDuration) : 0;
  const totalElapsed = Math.min(totalDuration, activeStartTime + Math.min(elapsed, activeDuration));
  const jumpFromSegment = (index: number) => {
    jumpTo(index);
    const detail = DETAILS[index];
    window.parent.postMessage({
      type: 'REPLIT_VIDEO_SCENE_SELECTED',
      payload: { sceneIndex: index, sceneCount: DETAILS.length, sceneTitle: detail.name, filePath: detail.path, lineNumber: 1 },
    }, '*');
  };

  return (
    <div className="relative h-screen w-full">
      <VideoTemplate
        key={mountKey}
        durations={durations}
        loop
        paused={paused}
        muted={muted}
        onSceneChange={onSceneChange}
      />
      <div
        ref={sensorRef}
        className="absolute bottom-0 left-0 right-0 z-50 flex flex-col justify-end"
        style={{ height: '25%' }}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovering(true); }}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovering(false); }}
        onPointerDown={(event) => { if (event.pointerType !== 'mouse' && collapsed) setTapPinned(true); }}
      >
        <div className="flex-1 w-full" aria-hidden="true" />
        <div
          className={`flex items-center gap-[1.2vmin] px-[2vmin] py-[1vmin] transition-all duration-200 ${visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-full opacity-0'}`}
          style={{ background: 'linear-gradient(0deg,rgba(10,17,13,.9),rgba(10,17,13,.72))', backdropFilter: 'blur(12px)' }}
          aria-hidden={!visible}
        >
          <button className="video-control" onClick={() => setPaused((value) => !value)} title={paused ? 'Play' : 'Pause'} aria-label={paused ? 'Play' : 'Pause'}>
            {paused ? <Play /> : <Pause />}
          </button>
          <button className={`video-control ${locked ? 'video-control-active' : ''}`} onClick={toggleLock} aria-label={locked ? 'Unlock scene loop' : 'Loop current scene'} aria-pressed={locked}>
            <Repeat />
          </button>
          <button className="video-control" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Unmute music' : 'Mute music'}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <div style={{ width: 1, height: '4vmin', background: '#f4f0df33', flexShrink: 0 }} />
          <div style={{ flex: 1, display: 'flex', gap: '.55vmin', minWidth: 0 }}>
            {FULL_KEYS.map((key, index) => (
              <button
                key={key}
                onClick={() => jumpFromSegment(index)}
                aria-label={`Jump to ${DETAILS[index].name}`}
                aria-current={index === activeIndex ? 'true' : undefined}
                style={{ flex: 1, height: '1.35vmin', minHeight: 8, border: 0, padding: 0, borderRadius: 99, background: '#f4f0df44', overflow: 'hidden' }}
              >
                <span style={{ display: 'block', height: '100%', width: `${index < activeIndex ? 100 : index === activeIndex ? progress * 100 : 0}%`, background: '#48df92', borderRadius: 99 }} />
              </button>
            ))}
          </div>
          <span style={{ color: '#f4f0dfb3', fontFamily: 'monospace', fontSize: '2.3vmin', whiteSpace: 'nowrap' }}>{activeIndex + 1}/6</span>
          <span style={{ color: '#f4f0dfb3', fontFamily: 'monospace', fontSize: '2.1vmin', whiteSpace: 'nowrap' }}>{formatTime(totalElapsed)} / {formatTime(totalDuration)}</span>
          <button
            className="video-control"
            onClick={() => { setCollapsed((value) => !value); setHovering(false); setTapPinned(false); }}
            aria-label={collapsed ? 'Show controls' : 'Hide controls'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronUp /> : <ChevronDown />}
          </button>
        </div>
      </div>
      <style>{`.video-control{width:5.4vmin;height:5.4vmin;min-width:30px;min-height:30px;display:flex;align-items:center;justify-content:center;color:#f4f0dfb3;background:transparent;border:0;border-radius:1.1vmin;cursor:pointer;flex-shrink:0}.video-control:hover,.video-control-active{color:#f4f0df;background:#f4f0df22}.video-control svg{width:3.1vmin;height:3.1vmin;min-width:17px;min-height:17px}`}</style>
    </div>
  );
}

function formatTime(durationMs: number) {
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
