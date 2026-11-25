import { useState, useEffect } from "react";
import { useListSubscriptionPlans, useUpdateSubscriptionPlans } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { Save } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getAdminToken } from "@/lib/session";

export default function AdminSubscriptions() {
  const { data: plans, isLoading, isError, error, refetch } = useListSubscriptionPlans();
  const updateMutation = useUpdateSubscriptionPlans({
    request: {
      headers: { "x-admin-token": getAdminToken() ?? "" },
    },
  });
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [links, setLinks] = useState<Record<number, string>>({});
  const [prices, setPrices] = useState<Record<number, string>>({});

  useEffect(() => {
    if (plans) {
      const initialLinks: Record<number, string> = {};
      const initialPrices: Record<number, string> = {};
      plans.forEach((plan) => {
        initialLinks[plan.id] = plan.paymentLink;
        initialPrices[plan.id] = String(plan.priceUgx);
      });
      setLinks(initialLinks);
      setPrices(initialPrices);
    }
  }, [plans]);

  const handleLinkChange = (id: number, value: string) => {
    setLinks(prev => ({ ...prev, [id]: value }));
  };

  const handlePriceChange = (id: number, value: string) => {
    setPrices(prev => ({ ...prev, [id]: value }));
  };

  const handleSave = async () => {
    try {
      const updates = Object.entries(links).map(([id, paymentLink]) => {
        const numericPrice = Number(prices[Number(id)]);
        if (!Number.isInteger(numericPrice) || numericPrice < 0) {
          throw new Error("Prices must be whole numbers greater than or equal to zero.");
        }
        return {
          id: parseInt(id),
          priceUgx: numericPrice,
          paymentLink,
        };
      });
      
      await updateMutation.mutateAsync({ data: { plans: updates } });
      toast({ title: "Subscription plans updated successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/subscriptions/plans"] });
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "Failed to update subscription plans",
        variant: "destructive",
      });
    }
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-UG', { 
      style: 'currency', 
      currency: 'UGX',
      minimumFractionDigits: 0
    }).format(price);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Subscription Plans</h1>
            <p className="text-muted-foreground mt-1">Manage plan prices and payment links for secure checkout.</p>
          </div>
          
          <Button 
            onClick={handleSave} 
            disabled={updateMutation.isPending || isLoading}
            className="gap-2"
          >
            <Save size={16} />
            {updateMutation.isPending ? "Saving..." : "Save All Changes"}
          </Button>
        </div>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-[150px]">Plan / Duration</TableHead>
                <TableHead className="w-[150px]">Price (UGX)</TableHead>
                <TableHead>Payment Gateway Link</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">Loading plans...</TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center">
                    <p role="alert" data-testid="status-subscription-plans-error" className="mb-3 text-sm text-destructive">
                      {error instanceof Error ? error.message : "Could not load subscription plans."}
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} data-testid="button-retry-subscription-plans">
                      Try again
                    </Button>
                  </TableCell>
                </TableRow>
              ) : plans && plans.length > 0 ? (
                [...plans].sort((a, b) => a.sortOrder - b.sortOrder).map((plan) => (
                  <TableRow key={plan.id}>
                    <TableCell>
                      <div className="font-medium">{plan.label}</div>
                      <div className="text-xs text-muted-foreground">{plan.duration}</div>
                    </TableCell>
                    <TableCell>
                      <Input
                        value={prices[plan.id] ?? ""}
                        onChange={(e) => handlePriceChange(plan.id, e.target.value)}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        aria-label={`Price in UGX for ${plan.label}`}
                        className="bg-background"
                      />
                      <div className="text-xs text-muted-foreground mt-1">{formatPrice(Number(prices[plan.id] ?? 0))}</div>
                    </TableCell>
                    <TableCell>
                      <Input 
                        value={links[plan.id] || ""}
                        onChange={(e) => handleLinkChange(plan.id, e.target.value)}
                        type="url"
                        aria-label={`Payment link for ${plan.label}`}
                        placeholder="Paste payment gateway link"
                        className="font-mono text-sm bg-background"
                      />
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">No plans found</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        
        <div className="bg-muted/30 p-4 rounded-lg border border-border/50 text-sm text-muted-foreground">
          <strong className="text-foreground">Note:</strong> Payment links should direct users to a payment gateway (like Flutterwave or Paystack) that processes the transaction and redirects back to the site.
        </div>
      </div>
    </AdminLayout>
  );
}