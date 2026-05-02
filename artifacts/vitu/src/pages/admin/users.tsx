import { useState } from "react";
import { useListUsers, useGrantUserSubscription, useListSubscriptionPlans } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Crown, Gift } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

export default function AdminUsers() {
  const { data: users, isLoading } = useListUsers();
  const { data: plans } = useListSubscriptionPlans();
  const grantMutation = useGrantUserSubscription();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedPlanDuration, setSelectedPlanDuration] = useState<string>("");
  const [isGrantOpen, setIsGrantOpen] = useState(false);

  const handleGrantOpen = (userId: number) => {
    setSelectedUserId(userId);
    setIsGrantOpen(true);
  };

  const handleGrant = async () => {
    if (!selectedUserId || !selectedPlanDuration) return;
    
    try {
      await grantMutation.mutateAsync({ 
        id: selectedUserId, 
        data: { planDuration: selectedPlanDuration } 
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
          <p className="text-muted-foreground mt-1">Manage user accounts and grant manual subscriptions.</p>
        </div>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading users...</TableCell>
                </TableRow>
              ) : users && users.length > 0 ? (
                users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.phone}</TableCell>
                    <TableCell>
                      {user.isSubscribed ? (
                        <Badge className="bg-primary/20 text-primary border-none gap-1">
                          <Crown size={12} /> {user.subscriptionPlan || "Premium"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground border-border/50">Free</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {user.subscriptionExpiresAt 
                        ? new Date(user.subscriptionExpiresAt).toLocaleDateString() 
                        : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2"
                        onClick={() => handleGrantOpen(user.id)}
                      >
                        <Gift size={14} /> Grant Access
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No users found</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <Dialog open={isGrantOpen} onOpenChange={setIsGrantOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Grant Subscription</DialogTitle>
              <DialogDescription>
                Manually grant premium access to this user. This bypasses payment.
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
                    {plans?.sort((a, b) => a.sortOrder - b.sortOrder).map(plan => (
                      <SelectItem key={plan.id} value={plan.duration}>
                        {plan.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setIsGrantOpen(false)}>Cancel</Button>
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