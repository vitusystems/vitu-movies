import { useState } from "react";
import { useListUsers, useGrantUserSubscription, useListSubscriptionPlans } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Crown, Gift, Eye, Mail, Phone, Calendar, Clock, User } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

type UserItem = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  isSubscribed: boolean;
  subscriptionPlan: string | null;
  subscriptionExpiresAt: string | null;
  createdAt: string;
};

export default function AdminUsers() {
  const { data: users, isLoading } = useListUsers();
  const { data: plans } = useListSubscriptionPlans();
  const grantMutation = useGrantUserSubscription();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedPlanDuration, setSelectedPlanDuration] = useState<string>("");
  const [isGrantOpen, setIsGrantOpen] = useState(false);
  const [viewUser, setViewUser] = useState<UserItem | null>(null);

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
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
    } catch (error) {
      toast({ title: "Failed to grant subscription", variant: "destructive" });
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

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>User</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires At</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Loading users...
                  </TableCell>
                </TableRow>
              ) : users && users.length > 0 ? (
                (users as UserItem[]).map((user) => (
                  <TableRow key={user.id} className="hover:bg-muted/30 transition-colors">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8 border border-border/50">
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
                      {user.isSubscribed ? (
                        <Badge className="bg-primary/20 text-primary border-none gap-1">
                          <Crown size={12} /> {user.subscriptionPlan || "Premium"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground border-border/50">
                          Free
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {user.subscriptionExpiresAt
                        ? new Date(user.subscriptionExpiresAt).toLocaleDateString()
                        : "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(user.createdAt).toLocaleDateString()}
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
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                    <User size={32} className="mx-auto mb-3 opacity-30" />
                    <p>No users have signed up yet.</p>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* User Detail Dialog */}
        <Dialog open={!!viewUser} onOpenChange={(open) => !open && setViewUser(null)}>
          <DialogContent className="max-w-md bg-card border-border/60">
            {viewUser && (
              <>
                <DialogHeader>
                  <DialogTitle>User Details</DialogTitle>
                  <DialogDescription>Full profile and subscription info for this user.</DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                  {/* Avatar + Name */}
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

                  {/* Contact Info */}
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

                  {/* Subscription */}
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
                          <Badge variant="outline" className="text-muted-foreground border-border/50">
                            Free
                          </Badge>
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

                  {/* Dates */}
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <Calendar size={14} />
                    <span>Joined {new Date(viewUser.createdAt).toLocaleDateString("en-UG", { year: "numeric", month: "long", day: "numeric" })}</span>
                  </div>

                  {/* Quick actions */}
                  <div className="flex gap-2 pt-1">
                    <Button
                      className="flex-1"
                      onClick={() => {
                        setViewUser(null);
                        handleGrantOpen(viewUser.id);
                      }}
                    >
                      <Gift size={14} className="mr-2" />
                      Grant Subscription
                    </Button>
                    <Button variant="ghost" onClick={() => setViewUser(null)}>
                      Close
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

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
