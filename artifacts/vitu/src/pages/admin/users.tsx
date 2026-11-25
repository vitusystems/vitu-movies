import { useState, useEffect, useMemo } from "react";
import {
  useListUsers,
  useGrantUserSubscription,
  useListSubscriptionPlans,
  useSetUserModeration,
  useDeleteUser,
  getListUsersQueryKey,
  getGetAdminStatsQueryKey,
} from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  AlertCircle,
  Ban,
  Calendar,
  Clock,
  Crown,
  Eye,
  Gift,
  Infinity as InfinityIcon,
  Mail,
  Pause,
  Phone,
  Search,
  ShieldAlert,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

const PLAN_LABELS: Record<string, string> = {
  "4hours": "4 Hours Pass",
  "1day": "1 Day Pass",
  "3days": "3 Days Pass",
  "1week": "1 Week Pass",
  "3weeks": "3 Weeks Pass",
  "1month": "1 Month Pass",
  "1year": "1 Year Pass",
  lifetime: "Lifetime",
};

function formatRemainingShort(expiresAt: string | null, plan: string | null, now: number): string {
  if (plan === "lifetime") return "Never expires";
  if (!expiresAt) return "—";
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "Expired";
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function getSubStatus(user: { isSubscribed: boolean; subscriptionPlan: string | null; subscriptionExpiresAt: string | null }, now: number) {
  const isLifetime = user.subscriptionPlan === "lifetime";
  const isExpired = user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt).getTime() <= now : false;
  if (user.isSubscribed && (isLifetime || !isExpired)) return "active" as const;
  if (user.subscriptionPlan && isExpired) return "expired" as const;
  return "free" as const;
}

type UserItem = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  isSubscribed: boolean;
  subscriptionPlan: string | null;
  subscriptionExpiresAt: string | null;
  moderationStatus: "active" | "warned" | "suspended" | "banned";
  moderationReason: string | null;
  moderationUpdatedAt: string | null;
  canEnforceModeration: boolean;
  createdAt: string;
  lastSeenAt: string | null;
};

type ModerationStatus = UserItem["moderationStatus"];

const ONLINE_WINDOW_MS = 2 * 60 * 1000;

function isUserOnline(lastSeenAt: string | null, now: number): boolean {
  if (!lastSeenAt) return false;
  const elapsed = now - new Date(lastSeenAt).getTime();
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= ONLINE_WINDOW_MS;
}

function formatLastSeen(lastSeenAt: string | null, now: number): string {
  if (!lastSeenAt) return "Never";
  const timestamp = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown";

  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < 60_000) return "Just now";
  if (elapsed < 60 * 60_000) return `${Math.floor(elapsed / 60_000)}m ago`;
  if (elapsed < 24 * 60 * 60_000) return `${Math.floor(elapsed / (60 * 60_000))}h ago`;
  if (elapsed < 7 * 24 * 60 * 60_000) return `${Math.floor(elapsed / (24 * 60 * 60_000))}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

const MODERATION_LABELS: Record<ModerationStatus, string> = {
  active: "Active",
  warned: "Warned",
  suspended: "Suspended",
  banned: "Banned",
};

export default function AdminUsers() {
  // Poll every 10s so the admin always sees fresh subscription state. The
  // 1s ticker below handles between-fetch countdown updates on the row.
  const { data: users, isLoading, isError, error, refetch } = useListUsers({
    query: {
      queryKey: getListUsersQueryKey(),
      refetchInterval: 10_000,
      refetchIntervalInBackground: true,
      refetchOnWindowFocus: true,
    },
  });
  const { data: plans } = useListSubscriptionPlans();
  const grantMutation = useGrantUserSubscription();
  const moderationMutation = useSetUserModeration();
  const deleteUserMutation = useDeleteUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Tick every second so live countdowns (e.g. the 4-hour referral pass) update
  // smoothly without waiting for the next 10s server poll.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedPlanDuration, setSelectedPlanDuration] = useState<string>("");
  const [isGrantOpen, setIsGrantOpen] = useState(false);
  const [viewUser, setViewUser] = useState<UserItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserItem | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [moderationAction, setModerationAction] = useState<Exclude<ModerationStatus, "active"> | null>(null);
  const [moderationReason, setModerationReason] = useState("");
  const filteredUsers = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();
    const allUsers = (users ?? []) as UserItem[];
    const matchedUsers = !query ? allUsers : allUsers.filter((user) =>
      [user.name, user.email, user.phone, String(user.id)]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query)),
    );
    const rank = (user: UserItem) => getSubStatus(user, now) === "active" ? 0 : getSubStatus(user, now) === "expired" ? 1 : 2;
    return [...matchedUsers].sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
  }, [users, searchTerm, now]);

  const handleGrantOpen = (userId: number) => {
    setSelectedUserId(userId);
    setIsGrantOpen(true);
  };

  const handleGrant = async () => {
    if (!selectedUserId || !selectedPlanDuration) return;
    try {
      await grantMutation.mutateAsync({
        id: selectedUserId,
        data: { planDuration: selectedPlanDuration },
      });
      setIsGrantOpen(false);
      setSelectedUserId(null);
      setSelectedPlanDuration("");
      toast({ title: "Subscription granted successfully" });
      queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
    } catch (error: any) {
      const msg = error?.data?.error || error?.message || "Failed to grant subscription";
      toast({ title: msg, variant: "destructive" });
    }
  };

  const handleModeration = async (status: ModerationStatus, reason: string | null) => {
    if (!viewUser || (status !== "active" && !reason?.trim())) return;
    try {
      const updated = await moderationMutation.mutateAsync({
        id: viewUser.id,
        data: { status, reason: status === "active" ? null : reason!.trim() },
      });
      setViewUser(updated as UserItem);
      setModerationAction(null);
      setModerationReason("");
      toast({
        title: status === "active" ? "Account restored" : `${MODERATION_LABELS[status]} status applied`,
        description: status === "active"
          ? `${viewUser.name} can use Vitu again.`
          : `${viewUser.name} will see the reason on their account.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() }),
      ]);
    } catch (error: any) {
      const message = error?.data?.error || error?.message || "Failed to update account status";
      toast({ title: message, variant: "destructive" });
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    const userToDelete = deleteTarget;
    try {
      await deleteUserMutation.mutateAsync({ id: userToDelete.id });
      setDeleteTarget(null);
      setViewUser(null);
      setModerationAction(null);
      setModerationReason("");
      toast({
        title: "User deleted",
        description: `${userToDelete.name} was removed from Vitu.`,
      });
      await queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
    } catch (error: any) {
      const message = error?.data?.error || error?.message || "Failed to delete user";
      toast({ title: message, variant: "destructive" });
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Users</h1>
          <p className="text-muted-foreground mt-1">
            Manage user accounts and subscriptions.
            {users && <span className="ml-2 text-primary font-medium">{users.length} total</span>}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full max-w-xl">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearchTerm("");
              }}
              placeholder="Search by name, email, phone, or user ID"
              aria-label="Search users"
              className="pl-9 pr-9"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear user search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X size={15} />
              </button>
            )}
          </div>
          {users && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Showing {filteredUsers.length} of {users.length} users
            </p>
          )}
        </div>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>User</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Subscription</TableHead>
                <TableHead>Moderation</TableHead>
                <TableHead>Time Remaining</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last Seen</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Loading users...
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-6 text-center">
                    <p role="alert" data-testid="status-admin-users-error" className="mb-3 text-sm text-destructive">
                      {error instanceof Error ? error.message : "Could not load users."}
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} data-testid="button-retry-admin-users">
                      Try again
                    </Button>
                  </TableCell>
                </TableRow>
              ) : filteredUsers.length > 0 ? (
                filteredUsers.map((user) => {
                  const status = getSubStatus(user, now);
                  const planLabel = user.subscriptionPlan ? PLAN_LABELS[user.subscriptionPlan] ?? user.subscriptionPlan : null;
                  const isLifetime = user.subscriptionPlan === "lifetime";
                  const remaining = formatRemainingShort(user.subscriptionExpiresAt, user.subscriptionPlan, now);
                  const online = isUserOnline(user.lastSeenAt, now);
                  return (
                  <TableRow key={user.id} className="hover:bg-muted/30 transition-colors">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar
                          className={`h-8 w-8 border ${online ? "border-emerald-400 online-avatar-ring" : "border-border/50"}`}
                          aria-label={online ? `${user.name} is online` : `${user.name} profile`}
                        >
                          <AvatarImage src={user.avatarUrl ?? undefined} />
                          <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                            {user.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">{user.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5">
                        {user.email && (
                          <p className="text-sm text-muted-foreground">{user.email}</p>
                        )}
                        {user.phone && (
                          <p className="text-xs text-muted-foreground">{user.phone}</p>
                        )}
                        {!user.email && !user.phone && (
                          <p className="text-xs text-muted-foreground/50">—</p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {status === "active" ? (
                        <Badge className="bg-primary/20 text-primary border-none gap-1">
                          <Crown size={12} /> {planLabel ?? "Premium"}
                        </Badge>
                      ) : status === "expired" ? (
                        <Badge variant="outline" className="border-amber-500/40 text-amber-400 gap-1">
                          <AlertCircle size={12} /> Expired
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground border-border/50">
                          Free
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.moderationStatus === "active" ? (
                        user.canEnforceModeration
                          ? <span className="text-sm text-muted-foreground">—</span>
                          : <Badge variant="outline" className="text-muted-foreground">Unlinked</Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className={
                            user.moderationStatus === "warned"
                              ? "border-amber-500/40 text-amber-400"
                              : user.moderationStatus === "suspended"
                                ? "border-orange-500/50 text-orange-400"
                                : "border-destructive/50 text-destructive"
                          }
                        >
                          {MODERATION_LABELS[user.moderationStatus]}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {status === "active" && isLifetime ? (
                        <span className="inline-flex items-center gap-1 text-primary font-medium">
                          <InfinityIcon size={13} /> Forever
                        </span>
                      ) : status === "active" ? (
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-primary">
                          <Clock size={12} /> {remaining}
                        </span>
                      ) : status === "expired" ? (
                        <span className="text-amber-400/80">Expired {user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt).toLocaleDateString() : ""}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-sm">
                      {online ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                          Online
                        </span>
                      ) : (
                        <span
                          className="text-muted-foreground"
                          title={user.lastSeenAt ? new Date(user.lastSeenAt).toLocaleString() : "No activity recorded"}
                        >
                          {formatLastSeen(user.lastSeenAt, now)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-muted-foreground hover:text-foreground"
                          onClick={() => setViewUser(user)}
                        >
                          <Eye size={14} /> View
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => handleGrantOpen(user.id)}
                        >
                          <Gift size={14} /> Grant
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <User size={32} className="mx-auto mb-3 opacity-30" />
                    <p>{searchTerm.trim() ? "No users match this search." : "No users have signed up yet."}</p>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* User Detail Dialog */}
        <Dialog
          open={!!viewUser}
          onOpenChange={(open) => {
            if (!open) {
              setViewUser(null);
              setModerationAction(null);
              setModerationReason("");
            }
          }}
        >
          <DialogContent className="w-[calc(100vw-1rem)] max-w-md max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain bg-card border-border/60 p-4 sm:p-6">
            {viewUser && (
              <>
                <DialogHeader>
                  <DialogTitle>User Details</DialogTitle>
                  <DialogDescription>Full profile and subscription info for this user.</DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                  {/* Avatar + Name */}
                  <div className="flex min-w-0 items-center gap-4">
                    <Avatar className="h-16 w-16 border-2 border-primary/30 shadow-[0_0_15px_rgba(74,222,128,0.1)]">
                      <AvatarImage src={viewUser.avatarUrl ?? undefined} />
                      <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                        {viewUser.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="break-words text-lg font-semibold">{viewUser.name}</p>
                      <p className="text-sm text-muted-foreground">User #{viewUser.id}</p>
                    </div>
                  </div>

                  <Separator className="border-border/40" />

                  {/* Contact Info */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Contact</p>
                    {viewUser.email && (
                      <div className="flex min-w-0 items-start gap-3 text-sm">
                        <Mail size={14} className="text-muted-foreground flex-shrink-0" />
                        <span className="min-w-0 break-all">{viewUser.email}</span>
                      </div>
                    )}
                    {viewUser.phone && (
                      <div className="flex min-w-0 items-start gap-3 text-sm">
                        <Phone size={14} className="text-muted-foreground flex-shrink-0" />
                        <span className="min-w-0 break-words">{viewUser.phone}</span>
                      </div>
                    )}
                    {!viewUser.email && !viewUser.phone && (
                      <p className="text-sm text-muted-foreground/50">No contact info on file</p>
                    )}
                  </div>

                  <Separator className="border-border/40" />

                  {/* Subscription */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Subscription</p>
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-2">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm text-muted-foreground">Status</span>
                        {viewUser.isSubscribed ? (
                          <Badge className="bg-primary/20 text-primary border-none gap-1">
                            <Crown size={11} /> Active
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground border-border/50">
                            Free
                          </Badge>
                        )}
                      </div>
                      {viewUser.subscriptionPlan && (
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-sm text-muted-foreground">Plan</span>
                          <span className="text-sm font-medium capitalize">{viewUser.subscriptionPlan}</span>
                        </div>
                      )}
                      {viewUser.subscriptionExpiresAt && (
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-sm text-muted-foreground">Expires</span>
                          <span className="text-sm">{new Date(viewUser.subscriptionExpiresAt).toLocaleDateString()}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <Separator className="border-border/40" />

                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Account moderation</p>
                    <div className="rounded-lg border border-border/50 bg-background p-3 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm text-muted-foreground">Current status</span>
                        <Badge
                          variant="outline"
                          className={
                            viewUser.moderationStatus === "warned"
                              ? "border-amber-500/40 text-amber-400"
                              : viewUser.moderationStatus === "suspended"
                                ? "border-orange-500/50 text-orange-400"
                                : viewUser.moderationStatus === "banned"
                                  ? "border-destructive/50 text-destructive"
                                  : "text-muted-foreground"
                          }
                        >
                          {MODERATION_LABELS[viewUser.moderationStatus]}
                        </Badge>
                      </div>
                      {viewUser.moderationReason && (
                        <p className="text-sm text-muted-foreground break-words">{viewUser.moderationReason}</p>
                      )}
                      {viewUser.moderationUpdatedAt && (
                        <p className="text-xs text-muted-foreground">
                          Updated {new Date(viewUser.moderationUpdatedAt).toLocaleString()}
                        </p>
                      )}
                    </div>

                    {!viewUser.canEnforceModeration ? (
                      <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-muted-foreground">
                        This record is not linked to a Vitu sign-in account, so moderation cannot be enforced.
                      </p>
                    ) : moderationAction ? (
                      <div className="space-y-3 rounded-lg border border-border/50 p-3">
                        <p className="text-sm font-medium">
                          {MODERATION_LABELS[moderationAction]} {viewUser.name}
                        </p>
                        <label htmlFor="moderation-reason" className="text-sm text-muted-foreground">
                          Reason shown in the user’s account
                        </label>
                        <textarea
                          id="moderation-reason"
                          value={moderationReason}
                          onChange={(event) => setModerationReason(event.target.value)}
                          maxLength={500}
                          rows={3}
                          placeholder="Explain why this action was taken"
                          className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setModerationAction(null);
                              setModerationReason("");
                            }}
                            disabled={moderationMutation.isPending}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant={moderationAction === "banned" ? "destructive" : "default"}
                            onClick={() => void handleModeration(moderationAction, moderationReason)}
                            disabled={!moderationReason.trim() || moderationMutation.isPending}
                          >
                            {moderationMutation.isPending ? "Saving..." : `Apply ${MODERATION_LABELS[moderationAction]}`}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {viewUser.moderationStatus !== "active" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => void handleModeration("active", null)}
                            disabled={moderationMutation.isPending}
                          >
                            <ShieldAlert size={14} /> Restore account
                          </Button>
                        ) : (
                          <>
                            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setModerationAction("warned")}>
                              <AlertCircle size={14} /> Warn
                            </Button>
                            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setModerationAction("suspended")}>
                              <Pause size={14} /> Suspend
                            </Button>
                            <Button type="button" variant="destructive" size="sm" className="gap-1.5" onClick={() => setModerationAction("banned")}>
                              <Ban size={14} /> Ban
                            </Button>
                          </>
                        )}
                      </div>
                    )}

                    <div className="border-t border-border/40 pt-3">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => setDeleteTarget(viewUser)}
                        disabled={deleteUserMutation.isPending}
                      >
                        <Trash2 size={14} /> Delete User
                      </Button>
                    </div>
                  </div>

                  <Separator className="border-border/40" />

                  {/* Dates */}
                  <div className="flex min-w-0 items-start gap-3 text-sm text-muted-foreground">
                    <Calendar size={14} />
                    <span className="min-w-0 break-words">Joined {new Date(viewUser.createdAt).toLocaleDateString("en-UG", { year: "numeric", month: "long", day: "numeric" })}</span>
                  </div>

                  {/* Quick actions */}
                  <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
                    <Button
                      className="w-full sm:flex-1"
                      onClick={() => {
                        setViewUser(null);
                        handleGrantOpen(viewUser.id);
                      }}
                    >
                      <Gift size={14} className="mr-2" />
                      Grant Subscription
                    </Button>
                    <Button variant="ghost" className="w-full sm:w-auto" onClick={() => setViewUser(null)}>
                      Close
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={!!deleteTarget}
          onOpenChange={(open) => {
            if (!open && !deleteUserMutation.isPending) setDeleteTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Permanently delete {deleteTarget?.name ?? "this user"}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {deleteTarget?.canEnforceModeration ? (
                  <>
                    This deletes the Vitu profile and Clerk sign-in and revokes the account’s sessions. Likes and push/2FA credentials are removed. Comments are replaced with a deleted-user placeholder; payment, watch, download, and sign-in history are anonymized and retained for reporting.
                  </>
                ) : (
                  <>
                    This record is not linked to a Vitu sign-in account. Only this profile will be deleted; a separate VJ or Sub-Admin account, if any, is not affected.
                  </>
                )}
                {" "}This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteUserMutation.isPending}>Cancel</AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void handleDeleteUser()}
                disabled={deleteUserMutation.isPending}
              >
                {deleteUserMutation.isPending ? "Deleting..." : "Delete User"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Grant Subscription Dialog */}
        <Dialog open={isGrantOpen} onOpenChange={setIsGrantOpen}>
          <DialogContent className="bg-card border-border/60">
            <DialogHeader>
              <DialogTitle>Grant Subscription</DialogTitle>
              <DialogDescription>
                Manually grant premium access to this user — no payment required.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Select Plan Duration</label>
                <Select value={selectedPlanDuration} onValueChange={setSelectedPlanDuration}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select duration" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans
                      ?.sort((a, b) => a.sortOrder - b.sortOrder)
                      .map((plan) => (
                        <SelectItem key={plan.id} value={plan.duration}>
                          {plan.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setIsGrantOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleGrant}
                disabled={!selectedPlanDuration || grantMutation.isPending}
              >
                {grantMutation.isPending ? "Processing..." : "Grant Access"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
