import { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Gift, Users, Trophy, CheckCircle2 } from "lucide-react";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Leader {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  referralCode: string;
  referralCount: number;
  rewardGranted: boolean;
}

interface ReferralData {
  totalReferrals: number;
  totalReferrers: number;
  rewardedReferrers: number;
  threshold: number;
  rewardPlan: string;
  welcomePlan: string;
  leaderboard: Leader[];
}

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("vitu_admin_token");
  return token ? { "x-admin-token": token } : {};
}

export default function AdminReferrals() {
  const [data, setData] = useState<ReferralData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [, setLocation] = useLocation();

  const loadReferrals = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(`${basePath}/api/admin/referrals`, { headers: authHeaders() });
      if (response.status === 401) {
        localStorage.removeItem("vitu_admin_token");
        setLocation("/admin");
        return;
      }
      if (!response.ok) throw new Error("The referral service could not be reached.");
      setData(await response.json() as ReferralData);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load referral data.");
    } finally {
      setLoading(false);
    }
  }, [setLocation]);

  useEffect(() => {
    void loadReferrals();
  }, [loadReferrals]);

  return (
    <AdminLayout>
      <div className="p-6 md:p-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Gift size={26} className="text-primary" /> Referrals
          </h1>
          <p className="text-muted-foreground mt-1">
            Track who's bringing in new users. Referrers earn a {data?.rewardPlan ?? "3 days"} pass after {data?.threshold ?? 10} signups.
            New users get a {data?.welcomePlan ?? "4 hours"} welcome gift.
          </p>
        </div>

        {loading ? (
          <Skeleton className="h-32 w-full rounded-xl" />
        ) : loadError || !data ? (
          <Card className="border-destructive/30">
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <p role="alert" data-testid="status-admin-referrals-error" className="text-sm text-destructive">{loadError ?? "Referral data is unavailable."}</p>
              <Button variant="outline" onClick={() => void loadReferrals()} data-testid="button-retry-admin-referrals">Try again</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="border-border/50 bg-card">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Users size={14} /> Total Referrals
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">{data.totalReferrals}</p>
                </CardContent>
              </Card>
              <Card className="border-border/50 bg-card">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Trophy size={14} /> Active Referrers
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">{data.totalReferrers}</p>
                </CardContent>
              </Card>
              <Card className="border-primary/30 bg-card">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-primary">
                    <CheckCircle2 size={14} /> Rewarded
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-primary">{data.rewardedReferrers}</p>
                </CardContent>
              </Card>
            </div>

            <Card className="border-border/50 bg-card">
              <CardHeader>
                <CardTitle>Top Referrers</CardTitle>
                <CardDescription>Sorted by number of successful signups</CardDescription>
              </CardHeader>
              <CardContent>
                {data.leaderboard.length === 0 ? (
                  <p className="text-muted-foreground text-sm py-6 text-center">
                    No referrals yet. Once users share their codes, they'll appear here.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b border-border/50">
                          <th className="py-2 pr-2">#</th>
                          <th className="py-2 pr-2">Name</th>
                          <th className="py-2 pr-2">Contact</th>
                          <th className="py-2 pr-2">Code</th>
                          <th className="py-2 pr-2 text-right">Signups</th>
                          <th className="py-2 pl-2 text-right">Reward</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.leaderboard.map((u, i) => (
                          <tr key={u.id} className="border-b border-border/30 hover:bg-muted/30">
                            <td className="py-3 pr-2 text-muted-foreground">{i + 1}</td>
                            <td className="py-3 pr-2 font-medium">{u.name}</td>
                            <td className="py-3 pr-2 text-muted-foreground">
                              {u.email || u.phone || "—"}
                            </td>
                            <td className="py-3 pr-2 font-mono text-xs">{u.referralCode}</td>
                            <td className="py-3 pr-2 text-right font-semibold">{u.referralCount}</td>
                            <td className="py-3 pl-2 text-right">
                              {u.rewardGranted ? (
                                <Badge className="bg-primary/20 text-primary border-none gap-1">
                                  <CheckCircle2 size={10} /> Granted
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-muted-foreground border-border/50">
                                  {u.referralCount}/{data.threshold}
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
