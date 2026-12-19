import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, LogOut, QrCode, RefreshCw, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const ADMIN_TOKEN_KEY = "vitu_admin_token";

type PairingStatus = {
  state: "disconnected" | "connecting" | "qr" | "connected";
  accountPhone: string | null;
  qrDataUrl: string | null;
  error: string | null;
};

export function WhatsAppPairingCard() {
  const [status, setStatus] = useState<PairingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      const response = await fetch(`${basePath}/api/admin/whatsapp/status`, {
        cache: "no-store",
        headers: { "x-admin-token": token || "" },
      });
      if (!response.ok) throw new Error("Could not read WhatsApp connection status.");
      const nextStatus = await response.json() as PairingStatus;
      setStatus(nextStatus);
      setError(nextStatus.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read WhatsApp connection status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    const interval = window.setInterval(() => void loadStatus(), 3_000);
    return () => window.clearInterval(interval);
  }, [loadStatus]);

  const startPairing = async () => {
    setStarting(true);
    setError(null);
    try {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      const response = await fetch(`${basePath}/api/admin/whatsapp/connect`, {
        method: "POST",
        cache: "no-store",
        headers: { "x-admin-token": token || "" },
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not start WhatsApp pairing.");
      setStatus(body as PairingStatus);
      setError((body as PairingStatus).error);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start WhatsApp pairing.");
    } finally {
      setStarting(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Disconnect the linked Vitu phone? Automatic WhatsApp announcements will stop until it is paired again.")) {
      return;
    }
    setDisconnecting(true);
    setError(null);
    try {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      const response = await fetch(`${basePath}/api/admin/whatsapp/disconnect`, {
        method: "POST",
        cache: "no-store",
        headers: { "x-admin-token": token || "" },
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not disconnect the WhatsApp phone.");
      setStatus(body as PairingStatus);
      setError((body as PairingStatus).error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect the WhatsApp phone.");
    } finally {
      setDisconnecting(false);
    }
  };

  const connected = status?.state === "connected";
  const waitingForQr = status?.state === "connecting" || status?.state === "qr";
  const reconnecting = status?.state === "connecting" && Boolean(status.error);

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
            {connected ? <CheckCircle2 size={18} /> : <QrCode size={18} />}
          </div>
          <div>
            <h2 className="font-semibold">Vitu WhatsApp sender</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Scan once to link the Vitu Systems account. The encrypted session is saved and restored after server restarts; Vitu also retries temporary disconnects automatically. A new QR is only needed if WhatsApp logs out or revokes the linked device.
            </p>
            <p className="mt-2 text-sm font-medium" role="status" aria-live="polite">
              {loading
                ? "Checking connection…"
                : connected
                  ? `Connected${status.accountPhone ? ` as ${status.accountPhone}` : ""}`
                  : status?.state === "qr"
                    ? "Scan the QR code with the Vitu Systems phone"
                    : status?.state === "connecting"
                    ? reconnecting ? "Reconnecting automatically…" : "Starting WhatsApp connection…"
                      : "Not connected"}
            </p>
          </div>
        </div>
        {!connected && (
          <Button
            onClick={() => void (status?.state === "qr" ? loadStatus() : startPairing())}
            disabled={starting || status?.state === "connecting"}
          >
            {starting || waitingForQr ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
            {status?.state === "qr" ? "Refresh status" : reconnecting ? "Reconnecting…" : waitingForQr ? "Waiting for QR" : "Show pairing QR"}
          </Button>
        )}
        {connected && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void loadStatus()} disabled={loading || disconnecting}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh status
            </Button>
            <Button variant="destructive" onClick={() => void disconnect()} disabled={disconnecting}>
              {disconnecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        )}
      </div>

      {status?.qrDataUrl && status.state === "qr" && (
        <div className="mt-5 flex flex-col items-center gap-3 rounded-xl border border-border bg-white p-4 sm:flex-row sm:items-center">
          <img src={status.qrDataUrl} alt="WhatsApp device pairing QR code" className="h-64 w-64 rounded-lg" />
          <div className="max-w-md space-y-2 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">On the Vitu Systems phone:</p>
            <ol className="list-inside list-decimal space-y-1">
              <li>Open WhatsApp.</li>
              <li>Open Linked devices, then choose Link a device.</li>
              <li>Scan this QR code before it expires.</li>
            </ol>
            <p>The page checks for a successful connection every three seconds.</p>
          </div>
        </div>
      )}

      {error && !connected && (
        <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>
      )}
    </Card>
  );
}
