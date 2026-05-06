import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle, XCircle, Clock, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface PaymentRequest {
  id: number;
  clerkUserId: string;
  userEmail: string;
  userName: string;
  planLabel: string;
  priceUgx: number;
  transactionRef: string;
  paymentMethod: string;
  status: string;
  createdAt: string;
}

function getAdminToken() {
  return localStorage.getItem("vitu_admin_token");
}

export default function AdminPayments() {
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

  const handleUnauthorized = () => {
    localStorage.removeItem("vitu_admin_token");
    setLocation("/admin");
  };

  const fetchPayments = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${basePath}/api/payments`, {
        headers: { "x-admin-token": getAdminToken() ?? "" },
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setPayments(data);
    } catch {
      toast({ title: "Failed to load payments", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchPayments(); }, []);

  const handleApprove = async (id: number) => {
    setProcessingId(id);
    try {
      const res = await fetch(`${basePath}/api/payments/${id}/approve`, {
        method: "PATCH",
        headers: { "x-admin-token": getAdminToken() ?? "" },
      });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) throw new Error("Failed");
      toast({ title: "Payment approved & subscription activated!" });
      await fetchPayments();
    } catch {
      toast({ title: "Failed to approve payment", variant: "destructive" });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (id: number) => {
    if (!confirm("Reject this payment request?")) return;
    setProcessingId(id);
    try {
      const res = await fetch(`${basePath}/api/payments/${id}/reject`, {
        method: "PATCH",
        headers: { "x-admin-token": getAdminToken() ?? "" },
      });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) throw new Error("Failed");
      toast({ title: "Payment rejected" });
      await fetchPayments();
    } catch {
      toast({ title: "Failed to reject payment", variant: "destructive" });
    } finally {
      setProcessingId(null);
    }
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-UG", { style: "currency", currency: "UGX", minimumFractionDigits: 0 }).format(price);

  const statusBadge = (status: string) => {
    if (status === "approved") return <Badge className="bg-green-500/20 text-green-400 border-none">Approved</Badge>;
    if (status === "rejected") return <Badge className="bg-red-500/20 text-red-400 border-none">Rejected</Badge>;
    return <Badge className="bg-amber-500/20 text-amber-400 border-none flex items-center gap-1"><Clock size={11} /> Pending</Badge>;
  };

  const pending = payments.filter((p) => p.status === "pending").length;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Payment Requests</h1>
            {pending > 0 && (
              <p className="text-amber-400 text-sm mt-1">{pending} pending request{pending !== 1 ? "s" : ""} need review</p>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={fetchPayments} className="gap-2">
            <RefreshCw size={14} /> Refresh
          </Button>
        </div>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>User</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Transaction Ref</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading payments...</TableCell>
                </TableRow>
              ) : payments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No payment requests yet</TableCell>
                </TableRow>
              ) : (
                payments.map((p) => (
                  <TableRow key={p.id} className={p.status === "pending" ? "bg-amber-500/5" : ""}>
                    <TableCell>
                      <div>
                        <p className="font-medium text-sm">{p.userName}</p>
                        <p className="text-xs text-muted-foreground">{p.userEmail}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium text-sm">{p.planLabel}</p>
                        <p className="text-xs text-primary font-semibold">{formatPrice(p.priceUgx)}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-2 py-0.5 rounded font-mono">{p.transactionRef}</code>
                    </TableCell>
                    <TableCell className="text-sm">{p.paymentMethod}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(p.createdAt).toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" })}
                    </TableCell>
                    <TableCell>{statusBadge(p.status)}</TableCell>
                    <TableCell className="text-right">
                      {p.status === "pending" && (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            className="bg-green-600/20 text-green-400 hover:bg-green-600/40 border border-green-600/30 gap-1.5"
                            onClick={() => handleApprove(p.id)}
                            disabled={processingId === p.id}
                          >
                            <CheckCircle size={14} />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-400 border-red-500/30 hover:bg-red-500/10 gap-1.5"
                            onClick={() => handleReject(p.id)}
                            disabled={processingId === p.id}
                          >
                            <XCircle size={14} />
                            Reject
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </AdminLayout>
  );
}
