import { useState, useEffect } from "react";
import { X } from "lucide-react";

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
}

const DISMISSED_KEY = "vitu_dismissed_announcements";

function getDismissed(): number[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function addDismissed(id: number) {
  const existing = getDismissed();
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...new Set([...existing, id])]));
}

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<number[]>([]);

  useEffect(() => {
    setDismissed(getDismissed());
    const basePath = (import.meta.env.BASE_URL ?? "").replace(/\/$/, "");
    fetch(`${basePath}/api/announcements/active`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setAnnouncements(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const visible = announcements.filter((a) => !dismissed.includes(a.id));
  if (visible.length === 0) return null;

  return (
    <div className="w-full flex flex-col">
      {visible.map((a) => (
        <div
          key={a.id}
          style={{ backgroundColor: a.bannerColor }}
          className="relative w-full px-4 py-3 flex items-start gap-3"
        >
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            {a.heading && (
              <span
                style={{
                  color: a.headingColor,
                  fontSize: `${a.headingSize}px`,
                  fontFamily: a.fontFamily,
                  fontWeight: a.headingWeight,
                }}
                className="shrink-0"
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
                className="inline-flex items-center shrink-0 px-3 py-1 rounded-md text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                {a.buttonText}
              </a>
            )}
          </div>
          <button
            onClick={() => {
              addDismissed(a.id);
              setDismissed((prev) => [...prev, a.id]);
            }}
            className="shrink-0 p-0.5 rounded hover:opacity-70 transition-opacity mt-0.5"
            style={{ color: a.textColor }}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
