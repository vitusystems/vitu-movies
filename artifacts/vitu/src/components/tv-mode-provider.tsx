import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "wouter";

const TV_MODE_STORAGE_KEY = "vitu-tv-mode";
const TV_DEVICE_USER_AGENT =
  /\bsmart[-\s]?tv\b|\btizen\b|\bweb0s\b|\bwebos\b|\bnetcast\b|\bhbbtv\b|\bandroid\s*tv\b|\bgoogle\s*tv\b|\bgoogletv\b|\bapple\s*tv\b|\bappletv\b|\broku\b|\bbravia\b|\bviera\b|\btv safari\b|\binettvbrowser\b|\baft[a-z0-9]*\b/i;
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[role="button"]:not([aria-disabled="true"])',
  '[role="menuitem"]:not([aria-disabled="true"])',
  '[role="option"]:not([aria-disabled="true"])',
  '[role="tab"]:not([aria-disabled="true"])',
  '[role="slider"]:not([aria-disabled="true"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

interface TvModeContextValue {
  isTvMode: boolean;
  isTvDetected: boolean;
  toggleTvMode: () => void;
}

const TvModeContext = createContext<TvModeContextValue | null>(null);

function getUserAgentFormFactors(): string[] {
  if (typeof navigator === "undefined") return [];
  const userAgentData = (
    navigator as Navigator & { userAgentData?: { formFactors?: string[] } }
  ).userAgentData;
  return userAgentData?.formFactors ?? [];
}

export function detectTvDevice(
  userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent,
  formFactors: readonly string[] = getUserAgentFormFactors(),
): boolean {
  return (
    formFactors.some((factor) => factor.toLowerCase() === "tv") ||
    TV_DEVICE_USER_AGENT.test(userAgent)
  );
}

function readTvModeOverride(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(TV_MODE_STORAGE_KEY);
    if (value === "on") return true;
    if (value === "off") return false;
  } catch {
    // TV mode remains available for the current session when storage is blocked.
  }
  return null;
}

function normalizedRemoteKey(event: KeyboardEvent): string {
  const keyByCode: Record<number, string> = {
    13: "Enter",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    179: "MediaPlayPause",
    412: "MediaRewind",
    415: "MediaPlay",
    417: "MediaFastForward",
    461: "BrowserBack",
    10009: "BrowserBack",
  };
  return keyByCode[event.keyCode] ?? event.key;
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      !!target.closest(
        'input, textarea, select, [role="slider"], [contenteditable="true"]',
      ))
  );
}

function isVisibleFocusable(element: HTMLElement): boolean {
  if (
    element.matches(":disabled") ||
    element.getAttribute("aria-disabled") === "true" ||
    element.closest('[aria-hidden="true"], [inert]')
  ) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;

  let ancestor: HTMLElement | null = element;
  while (ancestor && ancestor !== document.body) {
    const style = window.getComputedStyle(ancestor);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.pointerEvents === "none" ||
      Number.parseFloat(style.opacity) <= 0.05
    ) {
      return false;
    }
    ancestor = ancestor.parentElement;
  }

  return true;
}

function getVisibleFocusableElements(activeElement: HTMLElement | null): HTMLElement[] {
  const activeLayer = activeElement?.closest<HTMLElement>(
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
  );
  const scope: ParentNode = activeLayer ?? document;
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isVisibleFocusable,
  );
}

function focusElement(element: HTMLElement): void {
  element.focus({ preventScroll: true });
  element.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
}

function focusFirstMainElement(elements: HTMLElement[]): boolean {
  const first = elements.find((element) => element.closest("main")) ?? elements[0];
  if (!first) return false;
  focusElement(first);
  return true;
}

function findDirectionalTarget(
  current: HTMLElement,
  elements: HTMLElement[],
  direction: "left" | "right" | "up" | "down",
): HTMLElement | undefined {
  const origin = current.getBoundingClientRect();
  const originX = origin.left + origin.width / 2;
  const originY = origin.top + origin.height / 2;

  return elements
    .filter((candidate) => candidate !== current)
    .map((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const deltaX = x - originX;
      const deltaY = y - originY;
      const primaryDistance =
        direction === "right"
          ? deltaX
          : direction === "left"
            ? -deltaX
            : direction === "down"
              ? deltaY
              : -deltaY;
      if (primaryDistance <= 1) return null;

      const crossDistance =
        direction === "left" || direction === "right"
          ? Math.abs(deltaY)
          : Math.abs(deltaX);
      return {
        candidate,
        score: primaryDistance + crossDistance * 2.25,
      };
    })
    .filter((item): item is { candidate: HTMLElement; score: number } => item !== null)
    .sort((a, b) => a.score - b.score)[0]?.candidate;
}

export function TvModeProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const [isTvDetected] = useState(() => detectTvDevice());
  const [modeOverride, setModeOverride] = useState<boolean | null>(readTvModeOverride);
  const routeStackRef = useRef<string[]>([]);
  const popStateRef = useRef(false);
  const isTvMode = modeOverride ?? isTvDetected;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tvMode = String(isTvMode);
    return () => {
      delete root.dataset.tvMode;
    };
  }, [isTvMode]);

  useEffect(() => {
    const handlePopState = () => {
      popStateRef.current = true;
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const routeStack = routeStackRef.current;
    if (popStateRef.current) {
      popStateRef.current = false;
      const previousVisit = routeStack.lastIndexOf(location);
      if (previousVisit >= 0) routeStack.splice(previousVisit + 1);
      else routeStack.push(location);
      return;
    }
    if (routeStack[routeStack.length - 1] !== location) {
      routeStack.push(location);
      if (routeStack.length > 40) routeStack.shift();
    }
  }, [location]);

  useEffect(() => {
    if (!isTvMode) return;

    const handleRemoteKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const key = normalizedRemoteKey(event);
      const target = event.target;

      // The focused video element handles playback shortcuts itself.
      if (
        target instanceof HTMLVideoElement &&
        [
          "Enter",
          " ",
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "MediaPlay",
          "MediaPause",
          "MediaPlayPause",
          "MediaFastForward",
          "MediaRewind",
        ].includes(key)
      ) {
        return;
      }

      if (isTextEditingTarget(target)) return;

      const isBackKey =
        key === "Escape" ||
        key === "Backspace" ||
        key === "BrowserBack" ||
        key === "GoBack" ||
        key === "Back";
      if (isBackKey) {
        const openLayer = document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]',
        );
        if (openLayer && key === "Escape") return;

        event.preventDefault();
        const routeStack = routeStackRef.current;
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else if (routeStack.length > 1) {
          routeStack.pop();
          setLocation(routeStack[routeStack.length - 1], { replace: true });
        } else if (location !== "/") {
          routeStack[0] = "/";
          setLocation("/", { replace: true });
        }
        return;
      }

      const directionByKey: Record<string, "left" | "right" | "up" | "down"> = {
        ArrowLeft: "left",
        ArrowRight: "right",
        ArrowUp: "up",
        ArrowDown: "down",
      };
      const direction = directionByKey[key];
      if (!direction) return;

      const activeElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const elements = getVisibleFocusableElements(activeElement);
      if (!activeElement || activeElement === document.body || !elements.includes(activeElement)) {
        if (focusFirstMainElement(elements)) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }

      const next = findDirectionalTarget(activeElement, elements, direction);
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      focusElement(next);
    };

    window.addEventListener("keydown", handleRemoteKey, true);
    return () => window.removeEventListener("keydown", handleRemoteKey, true);
  }, [isTvMode, location, setLocation]);

  const toggleTvMode = () => {
    const nextMode = !isTvMode;
    setModeOverride(nextMode);
    try {
      window.localStorage.setItem(TV_MODE_STORAGE_KEY, nextMode ? "on" : "off");
    } catch {
      // TV mode remains enabled for the current session when storage is blocked.
    }
  };

  return (
    <TvModeContext.Provider value={{ isTvMode, isTvDetected, toggleTvMode }}>
      {children}
    </TvModeContext.Provider>
  );
}

export function useTvMode(): TvModeContextValue {
  const context = useContext(TvModeContext);
  if (!context) throw new Error("useTvMode must be used inside TvModeProvider");
  return context;
}