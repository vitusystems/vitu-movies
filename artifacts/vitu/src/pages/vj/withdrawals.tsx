import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { vjJson } from "@/lib/vj-fetch";
import { Wallet, Banknote } from "lucide-react";

interface Withdrawal {
  id: number;
  amountUgx: number;
  mobileMoneyNumber: string;
  status: "pending" | "approved" | "rejected" | "paid";
  notes: string | null;
  requestedAt: string;
  processedAt: string | null;
}
interface Earnings {
  availableUgx: number;
  pendingUgx: number;
  paidUgx: number;
  grossUgx: number;
  totalViews: number;
  watchHours: number;
  withdrawalUnlocked: boolean;
}
interface Me { mobileMoneyNumber: string | null; }

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    pending: "text-amber-400 border-amber-400/30",
    approved: "text-blue-400 border-blue-400/30",
    rejected: "text-destructive border-destructive/40",
    paid: "text-primary border-primary/40",
  };
  return map[s] ?? "";
};

export default function VjWithdrawals() {
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [amount, setAmount] = useState("");
  const [mm, setMm] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const load = () => {
    vjJson<Withdrawal[]>("/api/withdrawals/me").then(setRows).catch(() => {});
    vjJson<Earnings>("/api/sub-admins/me/earnings").then(setEarnings).catch(() => {});
    vjJson<Me>("/api/sub-admins/me").then((m) => { setMe(m); if (m.mobileMoneyNumber) setMm(m.mobileMoneyNumber); }).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await vjJson("/api/withdrawals", {
        method: "POST",
        body: JSON.stringify({ amountUgx: Number(amount), mobileMoneyNumber: mm.trim() }),
      });
      toast({ title: "Request submitted", description: "Admin will review and pay out shortly." });
      setAmount("");
      load();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  return (
    <VjLayout>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Withdrawals</h1>
          <p className="text-sm text-muted-foreground mt-1">Rewards accrue at UGX 120 per qualified hour from paid titles watched by active subscribers. Withdrawals unlock at 1,000 pooled qualified hours.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="border border-purple-500/30 bg-purple-500/5 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-purple-300"><Wallet size={14} /> Unpaid balance</div>
            <div className="text-2xl font-bold text-purple-300 tabular-nums mt-1">UGX {(earnings?.availableUgx ?? 0).toLocaleString()}</div>
            <p className="mt-2 text-xs text-purple-200/80">
              {earnings?.withdrawalUnlocked
                ? "Withdrawals unlocked"
                : `${(earnings?.watchHours ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} / 1,000 qualified hours · locked`}
            </p>
          </div>
          <div className="border border-border/50 rounded-xl bg-card p-4">
            <div className="text-xs text-muted-foreground">Pending</div>
            <div className="text-2xl font-bold tabular-nums mt-1">UGX {(earnings?.pendingUgx ?? 0).toLocaleString()}</div>
          </div>
          <div className="border border-border/50 rounded-xl bg-card p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><Banknote size={14} /> Paid (lifetime)</div>
            <div className="text-2xl font-bold tabular-nums mt-1">UGX {(earnings?.paidUgx ?? 0).toLocaleString()}</div>
          </div>
        </div>

        <form onSubmit={submit} className="border border-border/50 rounded-xl bg-card p-5 space-y-4">
          <h2 className="font-semibold">Request a Payout</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Amount (UGX)</Label>
              <Input type="number" min={5000} step={500} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5000" required />
              <p className="text-xs text-muted-foreground">Min: UGX 5,000 • Max: UGX {(earnings?.availableUgx ?? 0).toLocaleString()}</p>
            </div>
            <div className="space-y-1">
              <Label>Mobile Money Number</Label>
              <Input value={mm} onChange={(e) => setMm(e.target.value)} placeholder="07xx xxx xxx" required />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" className="bg-purple-600 hover:bg-purple-600/90" disabled={busy || !earnings || !earnings.withdrawalUnlocked || earnings.availableUgx < 5000}>
              {busy ? "Submitting..." : "Request Withdrawal"}
            </Button>
          </div>
        </form>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <div className="px-5 py-3 border-b border-border/40 font-semibold">My Requests</div>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead>Requested</TableHead>
                <TableHead className="text-right">Amount (UGX)</TableHead>
                <TableHead>Mobile Money</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Processed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No withdrawal requests yet</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs text-muted-foreground">{new Date(r.requestedAt).toLocaleString()}</TableCell>
                  <TableCell className="text-right font-bold tabular-nums">{r.amountUgx.toLocaleString()}</TableCell>
                  <TableCell className="font-mono text-sm">{r.mobileMoneyNumber}</TableCell>
                  <TableCell><Badge variant="outline" className={statusBadge(r.status)}>{r.status.toUpperCase()}</Badge></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.processedAt ? new Date(r.processedAt).toLocaleString() : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </VjLayout>
  );
}
