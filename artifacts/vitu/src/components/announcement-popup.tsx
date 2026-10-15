import { useAuth } from "@clerk/react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

type PopupAnnouncement = {
  id: number;
  heading?: string | null;
  body: string;
  imageUrl?: string | null;
  buttonText?: string | null;
  buttonLink?: string | null;
  linkText?: string | null;
  linkUrl?: string | null;
  buttonColor: string;
  buttonTextColor: string;
  displayMode?: "banner" | "popup";
  pollOptions?: string[] | null;
  pollResults?: number[];
  viewerPollOption?: number | null;
};

const DISMISSED_KEY = "vitu_dismissed_popup_announcements";
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function getDismissed(): Set<number> {
  try {
    const value = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id)) : []);
  } catch {
    return new Set();
  }
}

export function AnnouncementPopup() {
  const { getToken, isSignedIn } = useAuth();
  const [location] = useLocation();
  const [announcements, setAnnouncements] = useState<PopupAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(() => getDismissed());
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [voting, setVoting] = useState(false);

  useEffect(() => {
    if (location.startsWith("/admin") || location.startsWith("/vj")) return;
    let mounted = true;
    const load = async () => {
      try {
        const token = await getToken();
        const response = await fetch(`${basePath}/api/announcements/active`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!response.ok) return;
        const rows = await response.json();
        if (mounted && Array.isArray(rows)) setAnnouncements(rows.filter((a) => a.displayMode === "popup"));
      } catch {
        // Keep the app usable when announcements are unavailable.
      }
    };
    void load();
    const interval = window.setInterval(load, 60_000);
    return () => { mounted = false; window.clearInterval(interval); };
  }, [getToken, isSignedIn, location]);

  const active = useMemo(
    () => announcements.find((announcement) => !dismissed.has(announcement.id)) ?? null,
    [announcements, dismissed],
  );

  useEffect(() => {
    setSelectedOption(active?.viewerPollOption ?? null);
    setError("");
  }, [active?.id, active?.viewerPollOption]);

  const dismiss = () => {
    if (!active) return;
    const next = new Set(dismissed).add(active.id);
    setDismissed(next);
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])); } catch {}
  };

  const vote = async () => {
    if (!active || selectedOption === null || voting) return;
    if (!isSignedIn) {
      setError("Sign in to vote in this poll.");
      return;
    }
    setVoting(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`${basePath}/api/announcements/${active.id}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ optionIndex: selectedOption }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Your vote could not be saved.");
      setAnnouncements((items) => items.map((item) => item.id === active.id
        ? { ...item, pollResults: result.pollResults, viewerPollOption: result.viewerPollOption }
        : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your vote could not be saved.");
    } finally {
      setVoting(false);
    }
  };

  const options = active?.pollOptions ?? [];
  const results = active?.pollResults ?? options.map(() => 0);
  const totalVotes = results.reduce((sum, count) => sum + count, 0);

  return (
    <Dialog open={Boolean(active)} onOpenChange={(open) => { if (!open) dismiss(); }}>
      {active && (
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1.25rem)] max-w-xl overflow-y-auto border-border/60 bg-card p-0 sm:rounded-2xl">
          {active.imageUrl && <img src={active.imageUrl} alt="" className="max-h-64 w-full object-cover" />}
          <div className="space-y-5 p-5 sm:p-7">
            <DialogHeader>
              <DialogTitle className="text-xl sm:text-2xl">{active.heading || "Announcement"}</DialogTitle>
              {active.body && <DialogDescription className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{active.body}</DialogDescription>}
            </DialogHeader>

            {options.length >= 2 && (
              <section className="space-y-3" aria-label="Announcement poll">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Poll</h3>
                  <span className="text-xs text-muted-foreground">{totalVotes} vote{totalVotes === 1 ? "" : "s"}</span>
                </div>
                {options.map((option, index) => {
                  const percent = totalVotes ? Math.round((results[index] ?? 0) * 100 / totalVotes) : 0;
                  const voted = active.viewerPollOption !== null && active.viewerPollOption !== undefined;
                  return (
                    <label key={`${index}-${option}`} className="block cursor-pointer space-y-1.5 rounded-lg border border-border/60 p-3 hover:border-primary/50">
                      <span className="flex items-center gap-2 text-sm">
                        <input type="radio" name={`poll-${active.id}`} checked={selectedOption === index} onChange={() => setSelectedOption(index)} />
                        <span className="flex-1">{option}</span>
                        {voted && <span className="text-xs tabular-nums text-muted-foreground">{percent}%</span>}
                      </span>
                      {voted && <Progress value={percent} className="h-1.5" />}
                    </label>
                  );
                })}
                {active.viewerPollOption === null || active.viewerPollOption === undefined
                  ? <Button onClick={() => void vote()} disabled={selectedOption === null || voting} className="w-full">{voting ? "Submitting…" : "Vote"}</Button>
                  : <Button onClick={() => void vote()} disabled={selectedOption === active.viewerPollOption || voting} className="w-full">{voting ? "Updating…" : "Update vote"}</Button>}
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                    {!isSignedIn && <> <a href={`${basePath}/sign-in`} className="underline underline-offset-2">Sign in</a></>}
                  </p>
                )}
              </section>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={dismiss}>Close</Button>
              {active.linkText && active.linkUrl && (
                <a href={active.linkUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium text-primary underline underline-offset-4">
                  {active.linkText}
                </a>
              )}
              {active.buttonText && active.buttonLink && (
                <a href={active.buttonLink} target="_blank" rel="noopener noreferrer"
                  style={{ backgroundColor: active.buttonColor, color: active.buttonTextColor }}
                  className="inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium">
                  {active.buttonText}
                </a>
              )}
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
