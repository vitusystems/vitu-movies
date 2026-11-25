import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { adminJson } from "@/lib/vj-fetch";
import { CheckCircle2, XCircle, Banknote, Clock } from "lucide-react";

interface Row {
  id: number;
  subAdminId: number;
  amountUgx: number;
  mobileMoneyNumber: string;
  status: "pending" | "approved" | "rejected" | "paid";
  notes: string | null;
  requestedAt: string;
  processedAt: string | null;
  vjUsername: string | null;
  vjDisplayName: string | null;
  vjPhone: string | null;
}

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    pending: "text-amber-400 border-amber-400/30",
    approved: "text-blue-400 border-blue-400/30",
    rejected: "text-destructive border-destructive/40",
    paid: "text-primary border-primary/40",
  };
  return map[s] ?? "";
};

export default function AdminWithdrawals() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { toast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminJson<Row[]>("/api/withdrawals");
      setRows(data);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err instanceof Error ? err.message : "Could not load withdrawal requests.");
      toast({ title: "Failed to load", description: err.message, variant: "destructive" });
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const setStatus = async (id: number, status: string) => {
    try {
      await adminJson(`/api/withdrawals/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
      toast({ title: `Marked ${status}` });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    }
  };

  const totalPending = rows.filter((r) => r.status === "pending" || r.status === "approved").reduce((s, r) => s + r.amountUgx, 0);
  const totalPaid = rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.amountUgx, 0);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">VJ Withdrawals</h1>
          <p className="text-sm text-muted-foreground mt-1">Approve and mark VJ payment requests as paid.</p>
        </div>

        {loadError && (
          <div role="alert" data-testid="status-withdrawals-error" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-destructive">Withdrawal requests could not be loaded: {loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} data-testid="button-retry-withdrawals">Try again</Button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard icon={<Clock size={18} />} label="Pending" value={`UGX ${totalPending.toLocaleString()}`} tone="text-amber-400" />
          <StatCard icon={<Banknote size={18} />} label="Paid (lifetime)" value={`UGX ${totalPaid.toLocaleString()}`} tone="text-primary" />
          <StatCard icon={<CheckCircle2 size={18} />} label="Total Requests" value={rows.length.toString()} tone="text-foreground" />
        </div>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>VJ</TableHead>
                <TableHead className="text-right">Amount (UGX)</TableHead>
                <TableHead>Mobile Money</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : loadError && rows.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-destructive">Withdrawal data is unavailable. Try loading again.</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No withdrawal requests</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium">{r.vjDisplayName ?? `#${r.subAdminId}`}</div>
                      <div className="text-xs text-muted-foreground">@{r.vjUsername ?? "-"}{r.vjPhone ? ` • ${r.vjPhone}` : ""}</div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-bold tabular-nums">{r.amountUgx.toLocaleString()}</TableCell>
                  <TableCell className="font-mono text-sm">{r.mobileMoneyNumber}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={statusBadge(r.status)}>{r.status.toUpperCase()}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(r.requestedAt).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5 flex-wrap">
                      {r.status === "pending" && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setStatus(r.id, "approved")}>Approve</Button>
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setStatus(r.id, "rejected")}>Reject</Button>
                        </>
                      )}
                      {(r.status === "pending" || r.status === "approved") && (
                        <Button size="sm" onClick={() => setStatus(r.id, "paid")} className="gap-1.5">
                          <CheckCircle2 size={14} /> Mark Paid
                        </Button>
                      )}
                      {r.status === "rejected" && (
                        <Button size="sm" variant="outline" onClick={() => setStatus(r.id, "pending")}>Re-open</Button>
                      )}
                      {r.status === "paid" && (
                        <span className="text-xs text-muted-foreground">paid {r.processedAt ? new Date(r.processedAt).toLocaleDateString() : ""}</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </AdminLayout>
  );
}

function StatCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) {
  return (
    <div className="border border-border/50 rounded-xl bg-card p-4 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-lg bg-muted/40 flex items-center justify-center ${tone}`}>{icon}</div>
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-lg font-bold tabular-nums">{value}</div>
      </div>
    </div>
  );
}
