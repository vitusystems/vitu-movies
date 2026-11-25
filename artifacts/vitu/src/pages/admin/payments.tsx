import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { downloadPaymentReceipt, type PaymentReceiptData } from "@/lib/payment-receipt";
import { Activity, BarChart3, CheckCircle2, Clock3, Download, RefreshCw, WalletCards } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Range = "week" | "month" | "quarter" | "year";
type AdminPayment = PaymentReceiptData & {
  clerkUserId: string;
  subscriptionExpiresAt: string | null;
  subscriptionPlan: string | null;
};
type PaymentAnalytics = {
  range: Range;
  summary: {
    paidCount: number;
    paidAmountUgx: number;
    pendingCount: number;
    pendingAmountUgx: number;
    failedCount: number;
    failedAmountUgx: number;
  };
  trend: { date: string; amountUgx: number; paymentCount: number }[];
  byPlan: { planLabel: string; amountUgx: number; paymentCount: number }[];
};

const ranges: { value: Range; label: string }[] = [
  { value: "week", label: "7 days" },
  { value: "month", label: "30 days" },
  { value: "quarter", label: "90 days" },
  { value: "year", label: "12 months" },
];

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-UG", {
    style: "currency",
    currency: "UGX",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(price);

function formatRemaining(expiresAt: string | null, plan: string | null): string {
  if (plan === "lifetime") return "Lifetime";
  if (!expiresAt) return "No active access";
  const milliseconds = new Date(expiresAt).getTime() - Date.now();
  if (milliseconds <= 0) return "Expired";
  const days = Math.floor(milliseconds / 86_400_000);
  const hours = Math.floor((milliseconds % 86_400_000) / 3_600_000);
  if (days > 0) return `${days}d ${hours}h left`;
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m left`;
}

function formatPeriod(date: string, range: Range): string {
  const value = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-UG", range === "year"
    ? { month: "short", year: "2-digit", timeZone: "UTC" }
    : { month: "short", day: "numeric", timeZone: "UTC" }).format(value);
}

function getAdminToken() {
  return localStorage.getItem("vitu_admin_token");
}

export default function AdminPayments() {
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [analytics, setAnalytics] = useState<PaymentAnalytics | null>(null);
  const [range, setRange] = useState<Range>("month");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

  const handleUnauthorized = () => {
    localStorage.removeItem("vitu_admin_token");
    setLocation("/admin");
  };

  const fetchPayments = async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const headers = { "x-admin-token": getAdminToken() ?? "" };
      const [paymentResponse, analyticsResponse] = await Promise.all([
        fetch(`${basePath}/api/payments`, { headers }),
        fetch(`${basePath}/api/payments/analytics?range=${range}`, { headers }),
      ]);
      if (paymentResponse.status === 401 || analyticsResponse.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!paymentResponse.ok || !analyticsResponse.ok) throw new Error("Could not load payments");
      const [paymentRows, summary] = await Promise.all([
        paymentResponse.json(),
        analyticsResponse.json(),
      ]);
      setPayments(paymentRows);
      setAnalytics(summary);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load payment records and analytics.");
      toast({ title: "Failed to load payment analytics", variant: "destructive" });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const exportCsv = () => {
    const escapeCell = (value: unknown) => {
      let text = String(value ?? "");
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["payment_id", "customer_name", "customer_email", "plan", "amount_ugx", "transaction_reference", "payment_method", "status", "created_at", "subscription_plan", "subscription_expires_at"],
      ...payments.map((payment) => [
        payment.id,
        payment.userName,
        payment.userEmail,
        payment.planLabel,
        payment.priceUgx,
        payment.transactionRef,
        payment.paymentMethod,
        payment.status,
        payment.createdAt,
        payment.subscriptionPlan,
        payment.subscriptionExpiresAt,
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `vitu-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    void fetchPayments();
  }, [range]);

  useEffect(() => {
    const interval = window.setInterval(() => void fetchPayments(), 30_000);
    return () => window.clearInterval(interval);
  }, [range]);

  const pendingCount = analytics?.summary.pendingCount ?? payments.filter((payment) => payment.status === "pending").length;
  const paidCount = analytics?.summary.paidCount ?? 0;
  const confirmedRows = payments.filter((payment) => payment.status === "paid" || payment.status === "approved");

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Funds &amp; Payments</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Confirmed collections, outstanding requests, and subscription payment performance.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={payments.length === 0} className="gap-2">
              <Download size={14} />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => void fetchPayments(true)} disabled={isRefreshing} className="gap-2">
              <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
              Refresh
            </Button>
          </div>
        </div>

        {loadError && (
          <div role="alert" data-testid="status-admin-payments-error" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-destructive">Payments could not be refreshed: {loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void fetchPayments(true)} disabled={isRefreshing} data-testid="button-retry-admin-payments">
              Try again
            </Button>
          </div>
        )}

        {pendingCount > 0 && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-sm text-amber-300">
            {pendingCount} payment{pendingCount === 1 ? "" : "s"} waiting for Nylon Pay confirmation. Access is activated automatically after a verified successful callback; admins cannot approve payments manually.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="border-border/50 bg-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Confirmed funds</CardTitle>
              <WalletCards size={17} className="text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatPrice(analytics?.summary.paidAmountUgx ?? 0)}</div>
              <p className="mt-1 text-xs text-muted-foreground">Paid and verified collections</p>
            </CardContent>
          </Card>
          <Card className="border-border/50 bg-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending funds</CardTitle>
              <Clock3 size={17} className="text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatPrice(analytics?.summary.pendingAmountUgx ?? 0)}</div>
              <p className="mt-1 text-xs text-muted-foreground">{pendingCount} awaiting provider confirmation</p>
            </CardContent>
          </Card>
          <Card className="border-border/50 bg-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Successful payments</CardTitle>
              <CheckCircle2 size={17} className="text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{paidCount.toLocaleString()}</div>
              <p className="mt-1 text-xs text-muted-foreground">Confirmed subscription purchases</p>
            </CardContent>
          </Card>
          <Card className="border-border/50 bg-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Unsuccessful</CardTitle>
              <Activity size={17} className="text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{(analytics?.summary.failedCount ?? 0).toLocaleString()}</div>
              <p className="mt-1 text-xs text-muted-foreground">Failed or rejected payment attempts</p>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Funds performance</h2>
            <p className="text-xs text-muted-foreground">Only provider-confirmed payments are counted as funds collected.</p>
          </div>
          <div className="inline-flex rounded-lg border border-border/60 bg-card p-1">
            {ranges.map((item) => (
              <Button
                key={item.value}
                size="sm"
                variant={range === item.value ? "default" : "ghost"}
                className="h-8 px-3"
                onClick={() => setRange(item.value)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity size={17} className="text-primary" />
                Collected funds over time
              </CardTitle>
              <CardDescription>Daily or monthly amount from verified payments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={(analytics?.trend ?? []).map((item) => ({ ...item, label: formatPeriod(item.date, range) }))} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={20} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} width={42} />
                    <Tooltip
                      formatter={(value) => [formatPrice(Number(value)), "Collected"]}
                      labelFormatter={(label) => String(label)}
                      contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                    />
                    <Line type="monotone" dataKey="amountUgx" name="Collected" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 size={17} className="text-primary" />
                Funds by plan
              </CardTitle>
              <CardDescription>Lifetime confirmed revenue by subscription plan</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.byPlan ?? []} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="planLabel" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={55} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} width={42} />
                    <Tooltip
                      formatter={(value, _name, item) => [
                        `${formatPrice(Number(value))} · ${item.payload.paymentCount} paid`,
                        "Collected",
                      ]}
                      contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                    />
                    <Bar dataKey="amountUgx" name="Collected" fill="hsl(var(--primary))" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-border/50 bg-card">
          <CardHeader>
            <CardTitle>Payment records</CardTitle>
            <CardDescription>
              {confirmedRows.length} confirmed record{confirmedRows.length === 1 ? "" : "s"} with receipts available. Pending records update automatically after Nylon Pay confirms payment.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead>Customer</TableHead>
                    <TableHead>Plan / amount</TableHead>
                    <TableHead>Transaction</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Access remaining</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Loading payment records…</TableCell></TableRow>
                  ) : loadError && payments.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-10 text-center text-destructive">Payment records are unavailable. Use Try again above to reload them.</TableCell></TableRow>
                  ) : payments.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No payment records yet.</TableCell></TableRow>
                  ) : payments.map((payment) => {
                    const isPaid = payment.status === "paid" || payment.status === "approved";
                    const isExpired = payment.status === "expired";
                    const isCancelled = payment.status === "cancelled";
                    const isFailed = payment.status === "failed" || payment.status === "rejected" || isCancelled || isExpired;
                    return (
                      <TableRow key={payment.id}>
                        <TableCell>
                          <p className="font-medium text-sm">{payment.userName}</p>
                          <p className="text-xs text-muted-foreground">{payment.userEmail}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-sm">{payment.planLabel}</p>
                          <p className="text-xs text-primary">{formatPrice(payment.priceUgx)}</p>
                        </TableCell>
                        <TableCell><code className="text-xs">{payment.transactionRef}</code></TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {new Date(payment.createdAt).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {formatRemaining(payment.subscriptionExpiresAt, payment.subscriptionPlan)}
                        </TableCell>
                        <TableCell>
                          <Badge className={isPaid
                            ? "border-none bg-primary/15 text-primary"
                            : isFailed
                              ? "border-none bg-destructive/15 text-destructive"
                              : "border-none bg-amber-500/15 text-amber-400"}>
                            {isPaid ? "Paid" : isExpired ? "Expired" : isCancelled ? "Cancelled" : isFailed ? "Failed" : "Awaiting confirmation"}
                          </Badge>
                          {payment.statusReason && (
                            <p className="mt-1 max-w-56 text-xs text-muted-foreground">{payment.statusReason}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {isPaid ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5"
                              onClick={() => downloadPaymentReceipt(payment)}
                            >
                              <Download size={13} />
                              PDF
                            </Button>
                          ) : <span className="text-xs text-muted-foreground">—</span>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}