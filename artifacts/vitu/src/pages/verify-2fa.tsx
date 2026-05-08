import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useUser, useAuth } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Mail, ShieldCheck, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

// Client-side cache of server-side verification state. Keyed by Clerk session id
// (NOT user id) so a fresh sign-in (new session) always re-verifies. The server
// is the source of truth; this is just a UX optimization.
function key(sessionId: string) { return `vitu_2fa_ok_${sessionId}`; }
export function markTwoFactorVerified(sessionId: string) {
  try { sessionStorage.setItem(key(sessionId), "1"); } catch {}
}
export function isTwoFactorVerifiedLocal(sessionId: string | null | undefined): boolean {
  if (!sessionId) return false;
  try { return sessionStorage.getItem(key(sessionId)) === "1"; } catch { return false; }
}
export function clearTwoFactorVerified(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  try { sessionStorage.removeItem(key(sessionId)); } catch {}
}

export default function Verify2FA() {
  const { user, isLoaded } = useUser();
  const { getToken, sessionId } = useAuth();
  const [, setLocation] = useLocation();
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const requestedRef = useRef(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!isLoaded || !user || !sessionId) return;
    // Check server-side state first; if already verified for this Clerk session, skip.
    (async () => {
      try {
        const token = await getToken();
        const r = await fetch(`${basePath}/api/two-factor/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json().catch(() => ({}));
        if (d?.verified) {
          markTwoFactorVerified(sessionId);
          setLocation("/");
          return;
        }
      } catch {}
      if (requestedRef.current) return;
      requestedRef.current = true;
      void requestCode();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, user, sessionId]);

  async function requestCode() {
    setSending(true);
    try {
      const token = await getToken();
      const res = await fetch(`${basePath}/api/two-factor/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send code");
      setSentTo(data.sentTo ?? null);
      toast({ title: "Code sent", description: `Check ${data.sentTo ?? "your email"}` });
    } catch (err: any) {
      toast({ title: "Failed to send code", description: err.message, variant: "destructive" });
    } finally { setSending(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setVerifying(true);
    try {
      const token = await getToken();
      const res = await fetch(`${basePath}/api/two-factor/verify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid code");
      if (sessionId) markTwoFactorVerified(sessionId);
      toast({ title: "Verified" });
      setLocation("/");
    } catch (err: any) {
      toast({ title: "Verification failed", description: err.message, variant: "destructive" });
    } finally { setVerifying(false); }
  }

  if (!isLoaded || !user) return null;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-primary/10 blur-[100px] rounded-full pointer-events-none" />
      <div className="mb-6 flex flex-col items-center gap-3">
        <div className="w-16 h-16 rounded-2xl bg-primary/20 border border-primary/30 flex items-center justify-center shadow-[0_0_30px_rgba(74,222,128,0.15)]">
          <ShieldCheck size={32} className="text-primary" />
        </div>
      </div>
      <Card className="w-full max-w-md border-border/50 bg-card shadow-2xl">
        <CardHeader className="text-center space-y-1">
          <CardTitle className="text-2xl font-bold">Verify it's you</CardTitle>
          <CardDescription className="flex items-center justify-center gap-1 text-sm">
            <Mail size={14} /> We emailed a 6-digit code to {sentTo ?? "your email"}.
          </CardDescription>
        </CardHeader>
        <form onSubmit={verify}>
          <CardContent className="space-y-4">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              inputMode="numeric"
              maxLength={6}
              className="text-center text-2xl tracking-[0.6em] font-mono h-14"
              autoFocus
              required
            />
            <Button type="submit" className="w-full" disabled={verifying || code.length !== 6}>
              {verifying ? "Verifying..." : "Verify & Continue"}
            </Button>
            <Button type="button" variant="ghost" className="w-full text-muted-foreground gap-2" disabled={sending} onClick={requestCode}>
              <RefreshCw size={14} /> {sending ? "Sending..." : "Resend code"}
            </Button>
            <p className="text-xs text-muted-foreground text-center">Code expires in 10 minutes. Required every time you sign in.</p>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
