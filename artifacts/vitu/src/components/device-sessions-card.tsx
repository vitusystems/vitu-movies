import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface DeviceSession {
  sessionId: string;
  userAgent: string | null;
  state: "active" | "blocked" | "revoked";
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

interface DeviceSessionsResponse {
  devices: DeviceSession[];
  maxDevices: number | null;
  activeCount: number;
  currentState: DeviceSession["state"];
}

function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const mobile = /android|iphone|ipad|mobile/i.test(userAgent);
  const browser = /edg\//i.test(userAgent) ? "Edge"
    : /firefox\//i.test(userAgent) ? "Firefox"
      : /chrome\//i.test(userAgent) ? "Chrome"
        : /safari\//i.test(userAgent) ? "Safari"
          : "Browser";
  return `${mobile ? "Mobile" : "Computer"} · ${browser}`;
}

export function DeviceSessionsCard() {
  const { getToken } = useAuth();
  const [data, setData] = useState<DeviceSessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Sign in again to manage your devices.");
      const response = await fetch(`${basePath}/api/users/me/devices`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Could not load signed-in devices.");
      setData(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load signed-in devices.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const activateCurrent = async () => {
    setBusy(true);
    try {
      const token = await getToken();
      const response = await fetch(`${basePath}/api/users/me/devices/current/activate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}` },
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "This device could not be activated.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "This device could not be activated.");
    } finally {
      setBusy(false);
    }
  };

  const removeDevice = async (device: DeviceSession) => {
    if (!window.confirm(`Remove access for ${deviceLabel(device.userAgent)}?`)) return;
    setBusy(true);
    try {
      const token = await getToken();
      const response = await fetch(
        `${basePath}/api/users/me/devices/${encodeURIComponent(device.sessionId)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token ?? ""}` } },
      );
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "Could not remove this device.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this device.");
    } finally {
      setBusy(false);
    }
  };

  const allowance = data?.maxDevices === null
    ? "Unlimited devices"
    : `${data?.activeCount ?? 0} of ${data?.maxDevices ?? "—"} devices in use`;

  return (
    <Card className="border-border/50 bg-card">
      <CardHeader>
        <CardTitle>Signed-in devices</CardTitle>
        <CardDescription>{allowance}. Remove an old device to free a slot.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {data?.currentState === "blocked" && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
            This device is over your plan's limit. Remove another device, then activate this one.
            <Button className="mt-3" size="sm" onClick={activateCurrent} disabled={busy}>
              Activate this device
            </Button>
          </div>
        )}
        {data?.currentState === "revoked" && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
            Access for this device was removed. Sign out and sign in again to create a new session.
          </p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading devices…</p>
        ) : data?.devices.length ? (
          <ul className="divide-y divide-border">
            {data.devices.map((device) => (
              <li key={device.sessionId} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {device.isCurrent ? "This device" : deviceLabel(device.userAgent)}
                    {device.isCurrent && <span className="ml-2 text-xs text-primary">(current)</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {deviceLabel(device.userAgent)} · Last active {new Date(device.lastSeenAt).toLocaleString()}
                  </p>
                  {device.state !== "active" && (
                    <p className="text-xs capitalize text-amber-600">{device.state}</p>
                  )}
                </div>
                {data.currentState !== "revoked" && !device.isCurrent && device.state !== "revoked" && (
                  <Button size="sm" variant="outline" onClick={() => void removeDevice(device)} disabled={busy}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : !loading ? (
          <p className="text-sm text-muted-foreground">No signed-in devices found.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}