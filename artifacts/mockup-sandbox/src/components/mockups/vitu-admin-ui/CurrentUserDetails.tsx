import { useState } from "react";
import "./_group.css";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  AlertCircle,
  Ban,
  Calendar,
  Crown,
  Gift,
  Mail,
  Pause,
  Phone,
  ShieldAlert,
} from "lucide-react";

type ModerationStatus = "active" | "warned" | "suspended" | "banned";
type ModerationAction = ModerationStatus;

const MODERATION_LABELS: Record<ModerationStatus, string> = {
  active: "Active",
  warned: "Warned",
  suspended: "Suspended",
  banned: "Banned",
};

const viewUser = {
  id: 1842,
  name: "Amina Namusoke",
  email: "amina.namusoke@example.com",
  phone: "+256 701 482 930",
  avatarUrl: "https://i.pravatar.cc/128?img=47",
  isSubscribed: true,
  subscriptionPlan: "1month",
  subscriptionExpiresAt: "2025-08-19T14:30:00.000Z",
  moderationStatus: "active" as ModerationStatus,
  moderationReason: null as string | null,
  moderationUpdatedAt: null as string | null,
  canEnforceModeration: true,
  createdAt: "2024-11-19T09:15:00.000Z",
};

export function CurrentUserDetails() {
  const [moderationAction, setModerationAction] = useState<ModerationAction | null>(null);
  const [moderationReason, setModerationReason] = useState("");
  const [open, setOpen] = useState(true);

  const handleModeration = () => {
    setModerationAction(null);
    setModerationReason("");
  };

  return (
    <main className="dark min-h-screen bg-background">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md bg-card border-border/60">
          {viewUser && (
            <>
              <DialogHeader>
                <DialogTitle>User Details</DialogTitle>
                <DialogDescription>Full profile and subscription info for this user.</DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16 border-2 border-primary/30 shadow-[0_0_15px_rgba(74,222,128,0.1)]">
                    <AvatarImage src={viewUser.avatarUrl ?? undefined} />
                    <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                      {viewUser.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-lg font-semibold">{viewUser.name}</p>
                    <p className="text-sm text-muted-foreground">User #{viewUser.id}</p>
                  </div>
                </div>

                <Separator className="border-border/40" />

                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Contact</p>
                  {viewUser.email && (
                    <div className="flex items-center gap-3 text-sm">
                      <Mail size={14} className="text-muted-foreground flex-shrink-0" />
                      <span>{viewUser.email}</span>
                    </div>
                  )}
                  {viewUser.phone && (
                    <div className="flex items-center gap-3 text-sm">
                      <Phone size={14} className="text-muted-foreground flex-shrink-0" />
                      <span>{viewUser.phone}</span>
                    </div>
                  )}
                  {!viewUser.email && !viewUser.phone && (
                    <p className="text-sm text-muted-foreground/50">No contact info on file</p>
                  )}
                </div>

                <Separator className="border-border/40" />

                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Subscription</p>
                  <div className="p-3 rounded-lg bg-background border border-border/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Status</span>
                      {viewUser.isSubscribed ? (
                        <Badge className="bg-primary/20 text-primary border-none gap-1">
                          <Crown size={11} /> Active
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground border-border/50">Free</Badge>
                      )}
                    </div>
                    {viewUser.subscriptionPlan && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">Plan</span>
                        <span className="text-sm font-medium capitalize">{viewUser.subscriptionPlan}</span>
                      </div>
                    )}
                    {viewUser.subscriptionExpiresAt && (
                      <div className="flex items-center justify-between">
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
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-muted-foreground">Current status</span>
                      <Badge variant="outline" className="text-muted-foreground">{MODERATION_LABELS[viewUser.moderationStatus]}</Badge>
                    </div>
                    {viewUser.moderationReason && (
                      <p className="text-sm text-muted-foreground break-words">{viewUser.moderationReason}</p>
                    )}
                    {viewUser.moderationUpdatedAt && (
                      <p className="text-xs text-muted-foreground">Updated {new Date(viewUser.moderationUpdatedAt).toLocaleString()}</p>
                    )}
                  </div>

                  {moderationAction ? (
                    <div className="space-y-3 rounded-lg border border-border/50 p-3">
                      <p className="text-sm font-medium">{MODERATION_LABELS[moderationAction]} {viewUser.name}</p>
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
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" onClick={() => { setModerationAction(null); setModerationReason(""); }}>
                          Cancel
                        </Button>
                        <Button type="button" variant={moderationAction === "banned" ? "destructive" : "default"} onClick={handleModeration} disabled={!moderationReason.trim()}>
                          Apply {MODERATION_LABELS[moderationAction]}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {viewUser.moderationStatus !== "active" ? (
                        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => handleModeration()}>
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
                </div>

                <Separator className="border-border/40" />
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Calendar size={14} />
                  <span>Joined {new Date(viewUser.createdAt).toLocaleDateString("en-UG", { year: "numeric", month: "long", day: "numeric" })}</span>
                </div>

                <div className="flex gap-2 pt-1">
                  <Button className="flex-1" onClick={() => setOpen(false)}>
                    <Gift size={14} className="mr-2" /> Grant Subscription
                  </Button>
                  <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}