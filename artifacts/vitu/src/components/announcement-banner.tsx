import { useEffect, useState, type CSSProperties } from "react";
import { X, ArrowUpRight } from "lucide-react";
import "./announcement-banner.css";

interface Announcement {
  id: number;
  heading?: string | null;
  body: string;
  bannerColor: string;
  textColor: string;
  headingColor: string;
  fontSize: string;
  headingSize: string;
  fontFamily: string;
  fontWeight: string;
  headingWeight: string;
  buttonText?: string | null;
  buttonLink?: string | null;
  buttonColor: string;
  buttonTextColor: string;
  imageUrl?: string | null;
  animation?: "none" | "fade" | "slide" | "glow";
  animationDurationMs?: number;
  contentAlignment?: "left" | "center" | "right";
  displayMode?: "banner" | "popup";
}

const DISMISSED_KEY = "vitu_dismissed_announcements";

function getDismissed(): number[] {
  try {
    const value = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is number => typeof id === "number") : [];
  } catch {
    return [];
  }
}

function addDismissed(id: number) {
  const existing = getDismissed();
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...new Set([...existing, id])]));
}

function motionStyle(duration?: number) {
  return { "--announcement-duration": `${Math.min(2000, Math.max(200, duration ?? 680))}ms` } as CSSProperties;
}

function contentAlignmentStyle(alignment: NonNullable<Announcement["contentAlignment"]>): CSSProperties {
  return {
    textAlign: alignment,
    alignItems: alignment === "left" ? "flex-start" : alignment === "center" ? "center" : "flex-end",
  };
}

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [exiting, setExiting] = useState<number[]>([]);

  useEffect(() => {
    setDismissed(getDismissed());
    const basePath = (import.meta.env.BASE_URL ?? "").replace(/\/$/, "");
    let mounted = true;
    const load = () => {
      fetch(`${basePath}/api/announcements/active`)
        .then((r) => r.ok ? r.json() : [])
        .then((data) => { if (mounted) setAnnouncements(Array.isArray(data) ? data : []); })
        .catch(() => {});
    };
    load();
    const interval = window.setInterval(load, 30_000);
    return () => { mounted = false; window.clearInterval(interval); };
  }, []);

  const visible = announcements.filter((a) => (a.displayMode ?? "banner") === "banner" && !dismissed.includes(a.id));
  if (visible.length === 0) return null;

  const dismiss = (id: number) => {
    addDismissed(id);
    setExiting((prev) => [...prev, id]);
    window.setTimeout(() => {
      setDismissed((prev) => [...prev, id]);
      setExiting((prev) => prev.filter((item) => item !== id));
    }, 190);
  };

  return (
    <div className="w-full flex flex-col" data-testid="announcement-stack">
      {visible.map((a) => {
        const animation = a.animation ?? "none";
        const contentAlignment = a.contentAlignment ?? "left";
        return (
          <div
            key={a.id}
            data-testid={`announcement-banner-${a.id}`}
            data-announcement-animation={animation}
            style={{ backgroundColor: a.bannerColor, ...motionStyle(a.animationDurationMs) }}
            className={`vitu-announcement-motion relative w-full overflow-hidden px-3 py-[10px] sm:px-5 ${exiting.includes(a.id) ? "vitu-announcement-dismiss" : ""}`}
          >
            <div className="mx-auto flex max-w-[1440px] items-stretch gap-3 sm:gap-4">
              {a.imageUrl && (
                <div className="relative min-h-14 w-[clamp(7rem,38vw,16rem)] shrink-0 self-stretch overflow-hidden rounded-md border border-white/10 bg-black/10">
                  <img
                    src={a.imageUrl}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                    data-testid={`img-announcement-${a.id}`}
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-col gap-1.5" style={contentAlignmentStyle(contentAlignment)}>
                  {a.heading && (
                    <span
                      style={{
                        color: a.headingColor,
                        fontSize: `${a.headingSize}px`,
                        fontFamily: a.fontFamily,
                        fontWeight: a.headingWeight,
                      }}
                      className="block w-full leading-tight"
                      data-testid={`text-announcement-heading-${a.id}`}
                    >
                      {a.heading}
                    </span>
                  )}
                  {a.body && (
                    <span
                      style={{
                        color: a.textColor,
                        fontSize: `${a.fontSize}px`,
                        fontFamily: a.fontFamily,
                        fontWeight: a.fontWeight,
                      }}
                      className="block w-full min-w-0 leading-relaxed"
                      data-testid={`text-announcement-body-${a.id}`}
                    >
                      {a.body}
                    </span>
                  )}
                  {a.buttonText && a.buttonLink && (
                    <a
                      href={a.buttonLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        backgroundColor: a.buttonColor,
                        color: a.buttonTextColor,
                        fontFamily: a.fontFamily,
                      }}
                      className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
                      data-testid={`link-announcement-${a.id}`}
                    >
                      {a.buttonText}
                      <ArrowUpRight size={12} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
              <button
                onClick={() => dismiss(a.id)}
                className="mt-0.5 shrink-0 rounded-md p-1.5 transition-opacity hover:opacity-70"
                style={{ color: a.textColor }}
                aria-label="Dismiss announcement"
                data-testid={`button-dismiss-announcement-${a.id}`}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}