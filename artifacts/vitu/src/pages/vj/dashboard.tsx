import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { vjJson } from "@/lib/vj-fetch";
import { Eye, Film, Banknote, Wallet, Clock } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";

interface Earnings {
  movieCount: number;
  totalViews: number;
  grossUgx: number;
  paidUgx: number;
  pendingUgx: number;
  availableUgx: number;
  ratePerViewUgx: number;
}
interface Me {
  displayName: string;
  username: string;
  role: string;
}

export default function VjDashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);

  useEffect(() => {
    vjJson<Me>("/api/sub-admins/me").then(setMe).catch(() => {});
    vjJson<Earnings>("/api/sub-admins/me/earnings").then(setEarnings).catch(() => {});
  }, []);

  return (
    <VjLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Welcome back, {me?.displayName ?? "VJ"} 👋</h1>
          <p className="text-sm text-muted-foreground mt-1">
            You earn <span className="text-purple-400 font-medium">UGX {earnings?.ratePerViewUgx ?? 10}</span> per view on movies you upload.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat icon={<Film />} label="Movies Uploaded" value={(earnings?.movieCount ?? 0).toString()} />
          <Stat icon={<Eye />} label="Total Views" value={(earnings?.totalViews ?? 0).toLocaleString()} />
          <Stat icon={<Banknote />} label="Gross Earnings" value={`UGX ${(earnings?.grossUgx ?? 0).toLocaleString()}`} tone="text-foreground" />
          <Stat icon={<Wallet />} label="Available to Withdraw" value={`UGX ${(earnings?.availableUgx ?? 0).toLocaleString()}`} tone="text-purple-400" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-border/50 rounded-xl bg-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Pending Payouts</h3>
              <Clock size={18} className="text-amber-400" />
            </div>
            <p className="text-2xl font-bold tabular-nums">UGX {(earnings?.pendingUgx ?? 0).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Awaiting admin approval / payment</p>
          </div>
          <div className="border border-border/50 rounded-xl bg-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Paid Out (lifetime)</h3>
              <Banknote size={18} className="text-primary" />
            </div>
            <p className="text-2xl font-bold tabular-nums">UGX {(earnings?.paidUgx ?? 0).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Total mobile money payments received</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/vj/upload"><Button className="bg-purple-600 hover:bg-purple-600/90">Upload a Movie</Button></Link>
          <Link href="/vj/withdrawals"><Button variant="outline">Request Withdrawal</Button></Link>
          <Link href="/vj/movies"><Button variant="ghost">See My Movies</Button></Link>
        </div>
      </div>
    </VjLayout>
  );
}

function Stat({ icon, label, value, tone = "text-foreground" }: { icon: React.ReactNode; label: string; value: string; tone?: string }) {
  return (
    <div className="border border-border/50 rounded-xl bg-card p-4 space-y-1">
      <div className={`flex items-center gap-2 text-xs ${tone === "text-purple-400" ? "text-purple-400" : "text-muted-foreground"}`}>
        <span className={tone === "text-purple-400" ? "" : "[&_svg]:size-4"}>{icon}</span> {label}
      </div>
      <div className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}
