import { useState, useEffect, useRef } from "react";
import { useUser, useAuth, Show } from "@clerk/react";
import { Redirect } from "wouter";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Crown, Camera, Save, Mail, Loader2, Phone, Bell, BellOff, CheckCircle2, Gift, Copy, Share2, Check, Download, ReceiptText, Clock3, RefreshCw, RotateCcw, ShieldAlert } from "lucide-react";
import { motion } from "framer-motion";
import { deferPushPromptForAWeek, subscribeToPush, unsubscribeFromPush } from "@/components/install-banner";
import { DeviceSessionsCard } from "@/components/device-sessions-card";
import { DeviceDownloadsCard } from "@/components/device-downloads-card";
import { DownloadHistoryCard } from "@/components/download-history-card";
import { DeveloperApiProfileCard } from "@/components/developer-api-profile-card";
import { downloadPaymentReceipt, type PaymentReceiptData } from "@/lib/payment-receipt";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function Profile() {
  return (
    <>
      <Show when="signed-out">
        <Redirect to="/sign-in" />
      </Show>
      <Show when="signed-in">
        <ProfileContent />
      </Show>
    </>
  );
}

interface ServerUser {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  isSubscribed: boolean;
  subscriptionPlan: string | null;
  subscriptionExpiresAt: string | null;
  moderationStatus: "active" | "warned" | "suspended" | "banned";
  moderationReason: string | null;
  moderationUpdatedAt: string | null;
  canEnforceModeration: boolean;
}

const PLAN_LABELS: Record<string, string> = {
  "4hours": "4 Hours Pass",
  "1day": "1 Day Pass",
  "3days": "3 Days Pass",
  "1week": "1 Week Pass",
  "3weeks": "3 Weeks Pass",
  "1month": "1 Month Pass",
  "1year": "1 Year Pass",
  lifetime: "Lifetime Access",
};

function formatRemaining(expiresAt: string | null, plan: string | null, now: number = Date.now()): string {
  if (plan === "lifetime") return "Never expires";
  if (!expiresAt) return "—";
  const exp = new Date(expiresAt).getTime();
  const ms = exp - now;
  if (ms <= 0) return "Expired";
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));
  const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  const secs = Math.floor((ms % (1000 * 60)) / 1000);
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${mins}m remaining`;
  if (mins > 0) return `${mins}m ${secs}s remaining`;
  return `${secs}s remaining`;
}

function isPaidPayment(status: string): boolean {
  return status === "paid" || status === "approved";
}

function isFailedPayment(status: string): boolean {
  return status === "failed" || status === "rejected" || status === "cancelled" || status === "expired";
}

function paymentStatusLabel(status: string): string {
  if (isPaidPayment(status)) return "Paid";
  if (status === "pending") return "Awaiting confirmation";
  if (status === "expired") return "Expired";
  if (status === "cancelled") return "Cancelled";
  return "Failed";
}

function formatPaymentCountdown(expiresAt: string | null | undefined, now: number): string | null {
  if (!expiresAt) return null;
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  const totalSeconds = Math.ceil(remaining / 1000);
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function ProfileContent() {
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [serverUser, setServerUser] = useState<ServerUser | null>(null);
  const [payments, setPayments] = useState<PaymentReceiptData[]>([]);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentTab, setPaymentTab] = useState("paid");
  const [paymentRefreshing, setPaymentRefreshing] = useState(false);
  const [paymentNow, setPaymentNow] = useState(Date.now());
  const [pushPermission, setPushPermission] = useState<NotificationPermission>("default");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [referral, setReferral] = useState<{
    code: string;
    referralCount: number;
    threshold: number;
    rewardPlan: string;
    welcomePlan: string;
    rewardGranted: boolean;
    remaining: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const paymentRefreshRef = useRef<(forceProviderRefresh?: boolean) => Promise<void>>(async () => {});
  const paymentStatusesRef = useRef<Map<number, string> | null>(null);

  // Load profile data from server (single source of truth for first/last/phone)
  useEffect(() => {
    if (!isLoaded || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await fetch(`${basePath}/api/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data: ServerUser = await res.json();
        if (cancelled) return;
        setServerUser(data);

        // Split server-stored full name into first/last
        const fullName = (data.name ?? "").trim();
        const parts = fullName.split(/\s+/);
        const fName = (user.firstName ?? "").trim() || parts[0] || "";
        const lName = (user.lastName ?? "").trim() || (parts.length > 1 ? parts.slice(1).join(" ") : "");
        setFirstName(fName);
        setLastName(lName);
        setPhone(data.phone ?? "");
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [isLoaded, user, getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      setPayments([]);
      paymentStatusesRef.current = null;
      return;
    }
    let cancelled = false;
    const loadPayments = async (showRefreshState = false, forceProviderRefresh = false) => {
      if (showRefreshState) setPaymentRefreshing(true);
      try {
        const token = await getToken();
        if (!token) return;
        const res = await fetch(`${basePath}/api/payments/mine${forceProviderRefresh ? "?refresh=true" : ""}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const rows: PaymentReceiptData[] = await res.json();
        if (cancelled) return;
        const previousStatuses = paymentStatusesRef.current;
        if (previousStatuses) {
          for (const payment of rows) {
            const oldStatus = previousStatuses.get(payment.id);
            if (oldStatus && oldStatus !== payment.status) {
              const paid = isPaidPayment(payment.status);
              toast({
                title: paid ? "Payment confirmed" : `Payment ${paymentStatusLabel(payment.status).toLowerCase()}`,
                description: payment.statusReason ?? (paid ? "Your subscription is active." : "Open payment history for details."),
                variant: paid ? undefined : "destructive",
              });
            }
          }
        }
        paymentStatusesRef.current = new Map(rows.map((payment) => [payment.id, payment.status]));
        setPayments(rows);
      } catch {
        // Keep the profile available if payment history is temporarily offline.
      } finally {
        if (showRefreshState && !cancelled) setPaymentRefreshing(false);
      }
    };
    setPayments([]);
    paymentStatusesRef.current = null;
    paymentRefreshRef.current = (forceProviderRefresh = false) => loadPayments(true, forceProviderRefresh);
    void loadPayments();
    const interval = window.setInterval(() => void loadPayments(true), 10_000);
    return () => {
      cancelled = true;
      paymentRefreshRef.current = async () => {};
      window.clearInterval(interval);
    };
  }, [isLoaded, user, getToken, toast]);

  useEffect(() => {
    if (!paymentDialogOpen) return;
    const interval = window.setInterval(() => setPaymentNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [paymentDialogOpen]);

  useEffect(() => {
    if (!isLoaded || !user) return;
    let cancelled = false;
    const refreshSubscription = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await fetch(`${basePath}/api/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data: ServerUser = await res.json();
        if (!cancelled) setServerUser(data);
      } catch {
        // The initial profile remains usable if this refresh fails.
      }
    };
    const interval = window.setInterval(() => void refreshSubscription(), 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isLoaded, user, getToken]);

  useEffect(() => {
    if (!("Notification" in window)) return;
    setPushPermission(Notification.permission);

    // Reflect the *real* push subscription state, not just permission. A user
    // can have permission "granted" but no active subscription (e.g. cleared
    // site data, switched browser profiles, or reset on a different device).
    let cancelled = false;
    (async () => {
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!cancelled) setPushSubscribed(!!sub && Notification.permission === "granted");
      } catch {
        /* ignore */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Load referral info
  useEffect(() => {
    if (!isLoaded || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await fetch(`${basePath}/api/users/me/referral`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setReferral(data);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [isLoaded, user, getToken]);

  const referralLink = referral
    ? `${window.location.origin}${import.meta.env.BASE_URL}?ref=${referral.code}`
    : "";

  const paidPayments = payments.filter((payment) => isPaidPayment(payment.status));
  const awaitingPayments = payments.filter((payment) => payment.status === "pending");
  const failedPayments = payments.filter((payment) => isFailedPayment(payment.status));

  const renderPaymentRow = (payment: PaymentReceiptData) => {
    const paid = isPaidPayment(payment.status);
    const pending = payment.status === "pending";
    const statusClass = paid
      ? "bg-primary/15 text-primary border-none"
      : pending
        ? "bg-amber-500/15 text-amber-400 border-none"
        : "bg-destructive/15 text-destructive border-none";
    const deadline = payment.expiresAt
      ?? new Date(new Date(payment.createdAt).getTime() + 2 * 60_000).toISOString();
    const countdown = pending ? formatPaymentCountdown(deadline, paymentNow) : null;

    return (
      <div key={payment.id} className="rounded-xl border border-border/50 bg-background/35 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{payment.planLabel}</p>
              <Badge className={statusClass}>{paymentStatusLabel(payment.status)}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              UGX {payment.priceUgx.toLocaleString("en-UG")} · {new Date(payment.createdAt).toLocaleString("en-UG", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
            <p className="break-all font-mono text-xs text-muted-foreground">
              Ref: {payment.transactionRef}
            </p>
            <p className="text-sm text-muted-foreground">
              {payment.statusReason ?? (pending
                ? "Waiting for Nylon Pay to confirm. Approve the mobile-money prompt on your phone."
                : paid
                  ? "Payment confirmed and subscription active."
                  : "Nylon Pay could not confirm this payment. You can start a new payment.")}
            </p>
            {pending && countdown && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Clock3 size={13} />
                {countdown === "00:00"
                  ? "Vitu is expiring this request"
                  : `Vitu expires this request in ${countdown} if unconfirmed`}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {paid ? (
              <Button
                size="sm"
                variant="outline"
                className="gap-2"
                onClick={() => downloadPaymentReceipt({
                  ...payment,
                  subscriptionExpiresAt: serverUser?.subscriptionExpiresAt,
                  subscriptionPlan: serverUser?.subscriptionPlan,
                })}
              >
                <Download size={14} />
                Download receipt
              </Button>
            ) : pending || payment.status === "expired" ? (
              <Button
                size="sm"
                variant="outline"
                className="gap-2"
                disabled={paymentRefreshing}
                onClick={() => void paymentRefreshRef.current(true)}
              >
                <RefreshCw size={14} className={paymentRefreshing ? "animate-spin" : ""} />
                {pending ? "Check status" : "Check with Nylon Pay"}
              </Button>
            ) : (
              <a href="/subscribe">
                <Button size="sm" variant="outline" className="gap-2">
                  <RotateCcw size={14} />
                  Try again
                </Button>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  };

  const handleCopyReferral = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      toast({ title: "Referral link copied!" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Could not copy link", variant: "destructive" });
    }
  };

  const handleShareReferral = async () => {
    if (!referralLink || !referral) return;
    const shareData = {
      title: "Join Vitu Movies",
      text: `Join me on Vitu Movies and watch the best of African cinema! Sign up with my link and get a free 4-hour pass on the house.`,
      url: referralLink,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {}
    } else {
      handleCopyReferral();
    }
  };

  const handleAvatarClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (
      !file ||
      !user ||
      serverUser?.moderationStatus === "suspended" ||
      serverUser?.moderationStatus === "banned"
    ) return;
    setIsUploadingAvatar(true);
    try {
      await user.setProfileImage({ file });
      toast({ title: "Profile picture updated" });
    } catch (err: any) {
      const msg = err?.errors?.[0]?.message ?? err?.message ?? "Upload failed";
      toast({ title: msg, variant: "destructive" });
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveProfile = async () => {
    if (
      !user ||
      serverUser?.moderationStatus === "suspended" ||
      serverUser?.moderationStatus === "banned"
    ) return;
    setIsSaving(true);
    try {
      // Save first/last/phone to OUR backend (Clerk's first/last update can fail
      // if those fields are disabled in the Clerk dashboard).
      const token = await getToken();
      if (!token) throw new Error("Not authenticated");

      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim() || "Vitu User";
      const res = await fetch(`${basePath}/api/users/me`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: fullName,
          phone: phone.trim() || null,
        }),
      });
      if (!res.ok) throw new Error("Failed to save profile");
      const updated: ServerUser = await res.json();
      setServerUser(updated);

      // Also try Clerk update (best-effort, ignore if disabled in dashboard)
      try {
        await user.update({
          firstName: firstName.trim() || undefined,
          lastName: lastName.trim() || undefined,
        });
      } catch {
        // Silently ignore — name is already saved on our backend
      }

      toast({ title: "Profile updated successfully" });
    } catch (err: any) {
      toast({
        title: err?.message ?? "Failed to update profile",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePush = async (next: boolean) => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (next) {
        const result = await subscribeToPush();
        if (result.ok) {
          setPushPermission("granted");
          setPushSubscribed(true);
          toast({ title: "Notifications enabled — you'll be alerted when new movies drop" });
        } else {
          // Re-sync from the browser in case permission was denied
          if ("Notification" in window) setPushPermission(Notification.permission);
          setPushSubscribed(false);
          toast({ title: result.reason ?? "Could not enable notifications", variant: "destructive" });
        }
      } else {
        const removed = await unsubscribeFromPush();
        if (!removed) throw new Error("Could not disable notifications. Please try again.");
        setPushSubscribed(false);
        deferPushPromptForAWeek();
        toast({ title: "Notifications disabled on this device" });
      }
    } catch (err) {
      toast({
        title: "Could not update notifications",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
      if ("Notification" in window) setPushPermission(Notification.permission);
    } finally {
      setPushBusy(false);
    }
  };

  // Subscription status — tick every second so the countdown is live
  // (especially important for the 4-hour referral welcome pass). Hooks must
  // be declared above any early return to keep the hook order stable across
  // the !isLoaded -> isLoaded transition.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!isLoaded) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-12 max-w-2xl space-y-6">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </Layout>
    );
  }

  const displayName = (firstName || lastName)
    ? `${firstName} ${lastName}`.trim()
    : (serverUser?.name && serverUser.name !== "Vitu User" ? serverUser.name : null)
      ?? user?.emailAddresses?.[0]?.emailAddress?.split("@")[0]
      ?? "Vitu User";
  const initials = (displayName.charAt(0) ?? "V").toUpperCase();
  const email = user?.emailAddresses?.[0]?.emailAddress ?? "";
  const expiresAt = serverUser?.subscriptionExpiresAt ?? null;
  const planKey = serverUser?.subscriptionPlan ?? null;
  const isLifetime = planKey === "lifetime";
  const isExpired = expiresAt ? new Date(expiresAt).getTime() < now : false;
  const isActiveSub = !!serverUser?.isSubscribed && (isLifetime || !isExpired);
  const planLabel = planKey ? (PLAN_LABELS[planKey] ?? planKey) : null;
  const remaining = formatRemaining(expiresAt, planKey, now);
  const moderationStatus = serverUser?.moderationStatus ?? "active";
  const isAccountRestricted = moderationStatus === "suspended" || moderationStatus === "banned";
  const moderationTitle = moderationStatus === "warned"
    ? "Account warning"
    : moderationStatus === "suspended"
      ? "Account suspended"
      : "Account banned";

  return (
    <Layout>
      <div className="container mx-auto px-4 md:px-8 py-10 max-w-2xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="space-y-6"
        >
          <div>
            <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
            <p className="text-muted-foreground mt-1">Manage your account settings and preferences</p>
          </div>

          {serverUser && moderationStatus !== "active" && (
            <Card
              role="status"
              className={
                moderationStatus === "warned"
                  ? "border-amber-500/40 bg-amber-500/5"
                  : "border-destructive/50 bg-destructive/5"
              }
            >
              <CardContent className="flex gap-3 p-4">
                <ShieldAlert
                  size={20}
                  className={`mt-0.5 shrink-0 ${moderationStatus === "warned" ? "text-amber-400" : "text-destructive"}`}
                />
                <div className="space-y-1">
                  <h2 className="font-semibold">{moderationTitle}</h2>
                  <p className="text-sm text-muted-foreground">
                    {serverUser.moderationReason || (
                      moderationStatus === "warned"
                        ? "An administrator has issued a warning for this account."
                        : "Access to Vitu is restricted until an administrator restores this account."
                    )}
                  </p>
                  {serverUser.moderationUpdatedAt && (
                    <p className="text-xs text-muted-foreground">
                      Updated {new Date(serverUser.moderationUpdatedAt).toLocaleString()}
                    </p>
                  )}
                  {isAccountRestricted && (
                    <p className="text-xs text-muted-foreground">
                      You can still view this status and sign out. Contact Vitu support if you believe this is a mistake.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle>Account Info</CardTitle>
              <CardDescription>Update your name, phone and profile picture</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Avatar */}
              <div className="flex items-center gap-5">
                <div className="relative">
                  <Avatar className="h-20 w-20 border-2 border-primary/30 shadow-[0_0_20px_rgba(74,222,128,0.15)]">
                    <AvatarImage src={user?.imageUrl} />
                    <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    onClick={handleAvatarClick}
                    disabled={isUploadingAvatar || isAccountRestricted}
                    className="absolute -bottom-1 -right-1 bg-primary rounded-full p-1.5 hover:bg-primary/90 transition-colors disabled:opacity-60"
                    title="Change profile photo"
                  >
                    {isUploadingAvatar
                      ? <Loader2 size={12} className="text-primary-foreground animate-spin" />
                      : <Camera size={12} className="text-primary-foreground" />
                    }
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} disabled={isAccountRestricted} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-lg truncate">{displayName}</p>
                  <p className="text-sm text-muted-foreground flex items-center gap-1 truncate">
                    <Mail size={12} className="shrink-0" /> {email}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isUploadingAvatar ? "Uploading photo..." : "Click the camera icon to change your photo"}
                  </p>
                </div>
              </div>

              {/* Name + phone fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    disabled={isAccountRestricted}
                    className="bg-background"
                    placeholder="First name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    disabled={isAccountRestricted}
                    className="bg-background"
                    placeholder="Last name"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone" className="flex items-center gap-1.5">
                  <Phone size={12} /> Phone Number
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={isAccountRestricted}
                  className="bg-background"
                  placeholder="+256 7XX XXX XXX"
                />
                <p className="text-xs text-muted-foreground">
                  Used for subscription support and payment confirmations.
                </p>
              </div>

              <Button onClick={handleSaveProfile} disabled={isSaving || isAccountRestricted} className="w-full sm:w-auto gap-2">
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {isSaving ? "Saving..." : isAccountRestricted ? "Profile editing unavailable" : "Save Changes"}
              </Button>
            </CardContent>
          </Card>

          <DeveloperApiProfileCard />

          <DeviceDownloadsCard />

          <DownloadHistoryCard enabled={isLoaded && !!user && !!serverUser} />

          {!isAccountRestricted && <DeviceSessionsCard />}

          {/* Email Info */}
          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle>Email Address</CardTitle>
              <CardDescription>Your verified email addresses</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-background border border-border/50">
                <div className="flex items-center gap-3 min-w-0">
                  <Mail size={16} className="text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium truncate">{email}</span>
                </div>
                {user?.emailAddresses?.[0]?.verification?.status === "verified" && (
                  <Badge className="bg-primary/20 text-primary border-none text-xs shrink-0 ml-2">Verified</Badge>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Subscription card — live status */}
          <Card className="border-primary/20 bg-card relative overflow-hidden">
            <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
            <div className="absolute -top-16 -right-16 w-48 h-48 bg-primary/10 blur-[60px] rounded-full pointer-events-none" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Crown size={18} className="text-primary" />
                Subscription
              </CardTitle>
              <CardDescription>Your current plan and access level</CardDescription>
            </CardHeader>
            <CardContent>
              {isActiveSub ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-lg text-primary">{planLabel ?? "Premium"}</p>
                        <Badge className="bg-primary/20 text-primary border-none text-xs gap-1">
                          <CheckCircle2 size={10} /> Active
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {isLifetime
                          ? "You have lifetime access to all premium movies."
                          : "Full access to all premium movies."}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-lg bg-background/50 border border-border/40 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Plan</p>
                      <p className="text-sm font-semibold mt-1">{planLabel ?? "Premium"}</p>
                    </div>
                    <div className="rounded-lg bg-background/50 border border-border/40 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {isLifetime ? "Status" : "Expires"}
                      </p>
                      <p className="text-sm font-semibold mt-1">
                        {isLifetime ? "Forever" : remaining}
                      </p>
                    </div>
                  </div>
                  {!isLifetime && expiresAt && (
                    <p className="text-xs text-muted-foreground">
                      Renews/expires on {new Date(expiresAt).toLocaleString()}
                    </p>
                  )}
                  <a href="/subscribe" className="inline-block">
                    <Button size="sm" variant="outline" className="border-primary/40 text-primary hover:bg-primary/10">
                      Extend or Change Plan
                    </Button>
                  </a>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-muted-foreground">
                      {isExpired ? "Subscription Expired" : "Free Tier"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isExpired
                        ? "Your premium plan has expired. Renew to keep watching."
                        : "Watch free movies in the library — upgrade for premium."}
                    </p>
                  </div>
                  <a href="/subscribe">
                    <Button size="sm" className="shadow-[0_0_12px_rgba(74,222,128,0.2)]">
                      {isExpired ? "Renew" : "Upgrade"}
                    </Button>
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ReceiptText size={18} className="text-primary" />
                Payment history
              </CardTitle>
              <CardDescription>Paid, awaiting confirmation, and failed transactions</CardDescription>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Your payment attempts will appear here after you start a plan payment.</p>
              ) : (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline" className="border-primary/30 text-primary">{paidPayments.length} paid</Badge>
                    <Badge variant="outline" className="border-amber-500/30 text-amber-400">{awaitingPayments.length} awaiting</Badge>
                    <Badge variant="outline" className="border-destructive/30 text-destructive">{failedPayments.length} failed</Badge>
                  </div>
                  <Button variant="outline" onClick={() => setPaymentDialogOpen(true)}>
                    View payment history
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card">
              <DialogHeader>
                <DialogTitle>Payment history</DialogTitle>
                <DialogDescription>
                  Review each payment, see why it is waiting or failed, and take the next step.
                </DialogDescription>
              </DialogHeader>
              <Tabs value={paymentTab} onValueChange={setPaymentTab}>
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="paid">Paid ({paidPayments.length})</TabsTrigger>
                  <TabsTrigger value="awaiting">Awaiting ({awaitingPayments.length})</TabsTrigger>
                  <TabsTrigger value="failed">Failed ({failedPayments.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="paid" className="space-y-3">
                  {paidPayments.length > 0
                    ? paidPayments.map(renderPaymentRow)
                    : <p className="py-8 text-center text-sm text-muted-foreground">No paid transactions yet.</p>}
                </TabsContent>
                <TabsContent value="awaiting" className="space-y-3">
                  {awaitingPayments.length > 0
                    ? awaitingPayments.map(renderPaymentRow)
                    : <p className="py-8 text-center text-sm text-muted-foreground">No payments are awaiting confirmation.</p>}
                </TabsContent>
                <TabsContent value="failed" className="space-y-3">
                  {failedPayments.length > 0
                    ? failedPayments.map(renderPaymentRow)
                    : <p className="py-8 text-center text-sm text-muted-foreground">No failed or cancelled transactions.</p>}
                </TabsContent>
              </Tabs>
            </DialogContent>
          </Dialog>

          {/* Refer & Earn */}
          <Card className="border-primary/20 bg-card relative overflow-hidden">
            <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-primary/10 blur-[60px] rounded-full pointer-events-none" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gift size={18} className="text-primary" />
                Refer & Earn
              </CardTitle>
              <CardDescription>
                Share Vitu with friends — they get a free 4-hour pass, and you earn a 3-day pass when 10 friends sign up.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!referral ? (
                <Skeleton className="h-32 w-full" />
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg bg-background/60 border border-border/40 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Your referral code</p>
                    <p className="text-2xl font-mono font-bold tracking-widest mt-1 text-primary">{referral.code}</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Your referral link</Label>
                    <div className="flex gap-2">
                      <Input value={referralLink} readOnly className="bg-background font-mono text-xs" />
                      <Button size="sm" variant="outline" onClick={handleCopyReferral} className="shrink-0 gap-1.5">
                        {copied ? <Check size={14} /> : <Copy size={14} />}
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <Button size="sm" onClick={handleShareReferral} className="w-full sm:w-auto gap-1.5 shadow-[0_0_12px_rgba(74,222,128,0.2)]">
                      <Share2 size={14} /> Share Link
                    </Button>
                  </div>

                  <div className="pt-2 border-t border-border/30 space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Friends signed up</span>
                      <span className="font-semibold">
                        {referral.referralCount} / {referral.threshold}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-background/60 overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${Math.min(100, (referral.referralCount / referral.threshold) * 100)}%` }}
                      />
                    </div>
                    {referral.rewardGranted ? (
                      <p className="text-xs text-primary flex items-center gap-1.5 mt-2">
                        <CheckCircle2 size={12} /> 3-day reward unlocked! Thanks for spreading the word.
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-2">
                        {referral.remaining > 0
                          ? `${referral.remaining} more signup${referral.remaining === 1 ? "" : "s"} until your free 3-day pass.`
                          : "Reward will be granted on your next eligible referral."}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Push notifications toggle */}
          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell size={18} className="text-primary" />
                Notifications
              </CardTitle>
              <CardDescription>Get pass-grant and payment confirmations, subscription expiry reminders, and new movie alerts</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      pushSubscribed ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {pushSubscribed ? <Bell size={16} /> : <BellOff size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-sm">
                      {pushSubscribed
                        ? "Notifications enabled"
                        : pushPermission === "denied"
                          ? "Notifications blocked"
                          : "Notifications disabled"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {pushSubscribed
                          ? "You'll receive pass grants, payment confirmations, expiry reminders, and new movie alerts."
                        : pushPermission === "denied"
                          ? "Unblock notifications in your browser settings, then toggle on."
                          : "Toggle on to receive pass grants, payment confirmations, expiry reminders, and new movie alerts."}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pushBusy && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
                  <Switch
                    checked={pushSubscribed}
                    onCheckedChange={handleTogglePush}
                    disabled={pushBusy || pushPermission === "denied"}
                    aria-label="Toggle push notifications"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </Layout>
  );
}
