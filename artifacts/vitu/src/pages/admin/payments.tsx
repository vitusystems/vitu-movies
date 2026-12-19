import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useLocation } from "wouter";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminDisbursementsQueryKey,
  useCreateAdminDisbursement,
  useGetAdminDisbursements,
  useVerifyDisbursementPhone,
  type AdminDisbursementInput,
  type AdminDisbursementRecord,
} from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { downloadPaymentReceipt, type PaymentReceiptData } from "@/lib/payment-receipt";
import { Activity, AlertCircle, Banknote, BarChart3, CheckCircle2, Clock3, Download, Loader2, Phone, RefreshCw, ShieldCheck, WalletCards } from "lucide-react";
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

const payoutSchema = z.object({
  amountUgx: z.coerce.number().int().min(1, "Enter an amount greater than zero."),
  recipientType: z.enum(["mobile_money", "bank"]),
  phoneNumber: z.string().trim().min(9, "Enter a valid phone number.").max(20),
  bankName: z.string().trim().optional(),
  accountNumber: z.string().trim().optional(),
  accountHolderName: z.string().trim().optional(),
  description: z.string().max(240).optional(),
}).superRefine((value, context) => {
  if (value.recipientType === "bank") {
    if (!value.bankName) context.addIssue({ code: z.ZodIssueCode.custom, path: ["bankName"], message: "Enter the bank name." });
    if (!value.accountNumber || value.accountNumber.length < 4) context.addIssue({ code: z.ZodIssueCode.custom, path: ["accountNumber"], message: "Enter a valid account number." });
    if (!value.accountHolderName) context.addIssue({ code: z.ZodIssueCode.custom, path: ["accountHolderName"], message: "Enter the account-holder name." });
  }
});
type PayoutFormValues = z.infer<typeof payoutSchema>;

const payoutStatusClass: Record<string, string> = {
  successful: "bg-primary/15 text-primary",
  paid: "bg-primary/15 text-primary",
  failed: "bg-destructive/15 text-destructive",
  rejected: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
  approved: "bg-amber-500/15 text-amber-300",
  pending: "bg-amber-500/15 text-amber-300",
  processing: "bg-amber-500/15 text-amber-300",
  initiating: "bg-amber-500/15 text-amber-300",
  on_hold: "bg-amber-500/15 text-amber-300",
  initiation_unknown: "bg-amber-500/15 text-amber-300",
};

function DisbursementPanel() {
  const queryClient = useQueryClient();
  const ledger = useGetAdminDisbursements({
    query: {
      queryKey: getGetAdminDisbursementsQueryKey(),
      refetchInterval: 30_000,
    },
  });
  const verifyPhone = useVerifyDisbursementPhone();
  const createPayout = useCreateAdminDisbursement();
  const form = useForm<PayoutFormValues>({
    resolver: zodResolver(payoutSchema),
    defaultValues: {
      amountUgx: 0,
      recipientType: "mobile_money",
      phoneNumber: "",
      bankName: "",
      accountNumber: "",
      accountHolderName: "",
      description: "",
    },
  });
  const [verified, setVerified] = useState<{ phone: string; name: string } | null>(null);
  const [verifyError, setVerifyError] = useState("");
  const [confirmData, setConfirmData] = useState<AdminDisbursementInput | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [submitted, setSubmitted] = useState<AdminDisbursementRecord | null>(null);
  const type = form.watch("recipientType");
  const phone = form.watch("phoneNumber");
  const verificationMatches = !!verified && verified.phone === phone.trim();
  const amount = form.watch("amountUgx");

  useEffect(() => {
    if (verified && verified.phone !== phone.trim()) setVerified(null);
  }, [phone, verified]);

  const verify = async () => {
    const normalizedPhone = phone.trim();
    if (normalizedPhone.length < 9) {
      setVerifyError("Enter a valid phone number before verification.");
      return;
    }
    setVerifyError("");
    setVerified(null);
    try {
      const result = await verifyPhone.mutateAsync({ data: { phoneNumber: normalizedPhone } });
      if (!result.verified || !result.customerName) {
        setVerifyError("The provider could not verify this number. Check it and try again.");
        return;
      }
      form.setValue("phoneNumber", result.phoneNumber, { shouldValidate: true });
      setVerified({ phone: result.phoneNumber, name: result.customerName });
    } catch (error) {
      setVerifyError(error instanceof Error ? error.message : "Phone verification failed. Try again.");
    }
  };

  const reviewPayout = form.handleSubmit((values) => {
    setSubmitError("");
    setSubmitted(null);
    if (!verificationMatches) {
      setVerifyError("Verify this phone number before reviewing the payout.");
      return;
    }
    const payload: AdminDisbursementInput = {
      idempotencyKey: crypto.randomUUID(),
      amountUgx: values.amountUgx,
      recipientType: values.recipientType,
      phoneNumber: values.phoneNumber.trim(),
      ...(values.recipientType === "bank" ? {
        bankName: values.bankName?.trim(),
        accountNumber: values.accountNumber?.trim(),
        accountHolderName: values.accountHolderName?.trim(),
      } : {}),
      ...(values.description?.trim() ? { description: values.description.trim() } : {}),
    };
    setConfirmData(payload);
  });

  const submitPayout = async () => {
    if (!confirmData) return;
    setSubmitError("");
    try {
      const result = await createPayout.mutateAsync({ data: confirmData });
      setSubmitted(result);
      setConfirmData(null);
      form.reset();
      setVerified(null);
      await queryClient.invalidateQueries({ queryKey: getGetAdminDisbursementsQueryKey() });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Payout could not be submitted. No status was returned.");
    }
  };

  const summary = ledger.data?.summary;
  const destinationMasked = (input: AdminDisbursementInput) => input.recipientType === "bank"
    ? `${input.accountHolderName} · ${input.bankName} · account ending ${input.accountNumber?.slice(-4)}`
    : `${input.phoneNumber.slice(0, 4)} ••• ••• ${input.phoneNumber.slice(-3)}`;
  const statusLabel = (record: AdminDisbursementRecord) => record.statusText || record.status.replaceAll("_", " ");

  return (
    <section className="space-y-5" aria-labelledby="disbursement-heading">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Treasury · UGX</p>
          <h2 id="disbursement-heading" className="mt-1 text-2xl font-semibold tracking-tight">Disbursements</h2>
          <p className="mt-1 text-sm text-muted-foreground">Payouts are sent from available collected funds. Review each destination before sending.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void ledger.refetch()} disabled={ledger.isFetching} data-testid="button-refresh-disbursements">
          <RefreshCw className={`mr-2 size-4 ${ledger.isFetching ? "animate-spin" : ""}`} /> Refresh ledger
        </Button>
      </div>

      {ledger.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Loading payout ledger">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl border border-border/60 bg-card/70" />)}
        </div>
      ) : ledger.isError ? (
        <div role="alert" data-testid="status-disbursement-ledger-error" className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-destructive">Ledger totals and payout records could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => void ledger.refetch()} data-testid="button-retry-disbursements">Retry ledger</Button>
        </div>
      ) : summary ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Confirmed collections", value: summary.collectedUgx, note: "Provider-confirmed receipts", icon: WalletCards, key: "collected" },
            { label: "Completed disbursements", value: summary.disbursedUgx, note: "Successful admin and VJ payouts", icon: CheckCircle2, key: "disbursed" },
            { label: "Reserved payouts", value: summary.reservedUgx, note: "Pending admin and VJ payouts", icon: Clock3, key: "reserved" },
            { label: "Available balance", value: summary.availableUgx, note: "Available for disbursement", icon: Banknote, key: "available" },
          ].map(({ label, value, note, icon: Icon, key }) => (
            <Card key={key} data-testid={`value-ledger-${key}`} className={key === "available" ? "border-primary/35 bg-primary/[0.06]" : "border-border/60 bg-card"}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-medium">{label}</span><Icon size={16} className={key === "available" ? "text-primary" : ""} />
                </div>
                <p className="mt-3 font-mono text-xl font-semibold tabular-nums">{formatPrice(value)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{note}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(340px,.95fr)]">
        <Card className="border-border/60 bg-card">
          <CardHeader className="border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-lg"><Banknote className="size-5 text-primary" /> Create payout</CardTitle>
            <CardDescription>Every payout requires an explicit review and confirmation.</CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            {confirmData ? (
              <div className="space-y-5" data-testid="panel-payout-confirmation">
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-4">
                  <div className="flex gap-3">
                    <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-300" />
                    <div>
                      <h3 className="font-semibold text-amber-100">Confirm this disbursement</h3>
                      <p className="mt-1 text-sm text-muted-foreground">This will submit a real payout request. Confirm the amount and destination carefully.</p>
                    </div>
                  </div>
                </div>
                <dl className="divide-y divide-border/60 rounded-lg border border-border/60">
                  <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-sm text-muted-foreground">Amount</dt><dd className="font-mono font-semibold tabular-nums" data-testid="value-confirm-payout-amount">{formatPrice(confirmData.amountUgx)}</dd></div>
                  <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-sm text-muted-foreground">Destination</dt><dd className="text-right text-sm font-medium" data-testid="value-confirm-payout-destination">{destinationMasked(confirmData)}</dd></div>
                  {verified && <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-sm text-muted-foreground">Phone registered name</dt><dd className="text-right text-sm">{verified.name}</dd></div>}
                </dl>
                {confirmData.recipientType === "bank" && <p className="text-xs text-amber-200/80">The phone number was provider-verified. Bank account details and holder name were entered by the administrator; the bank account has not been provider-verified.</p>}
                {submitError && <p role="alert" data-testid="status-payout-submit-error" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{submitError}</p>}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setConfirmData(null)} disabled={createPayout.isPending} data-testid="button-cancel-payout-confirmation">Go back</Button>
                  <Button type="button" onClick={() => void submitPayout()} disabled={createPayout.isPending} className="bg-primary text-primary-foreground" data-testid="button-confirm-payout">
                    {createPayout.isPending ? <><Loader2 className="mr-2 size-4 animate-spin" /> Sending payout…</> : "Confirm and send"}
                  </Button>
                </div>
              </div>
            ) : (
              <Form {...form}>
                <form onSubmit={reviewPayout} className="space-y-4">
                  <FormField control={form.control} name="amountUgx" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Amount to send (UGX)</FormLabel>
                      <FormControl><Input {...field} type="number" min="1" step="1" inputMode="numeric" placeholder="e.g. 250000" data-testid="input-payout-amount" /></FormControl>
                      <p className="text-xs text-muted-foreground">Available balance: <span className="font-mono">{formatPrice(summary?.availableUgx ?? 0)}</span></p><FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="recipientType" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Destination type</FormLabel>
                      <FormControl><select {...field} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring" data-testid="select-payout-destination-type">
                        <option value="mobile_money">Mobile money · MTN or Airtel</option>
                        <option value="bank">Bank transfer</option>
                      </select></FormControl><FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="phoneNumber" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{type === "bank" ? "Recipient phone number for verification" : "Mobile money number"}</FormLabel>
                      <div className="flex gap-2">
                        <FormControl><Input {...field} type="tel" autoComplete="tel" placeholder="+256 7XX XXX XXX" data-testid="input-payout-phone" /></FormControl>
                        <Button type="button" variant="outline" onClick={() => void verify()} disabled={verifyPhone.isPending || phone.trim().length < 9} className="shrink-0" data-testid="button-verify-payout-phone">
                          {verifyPhone.isPending ? <Loader2 className="size-4 animate-spin" /> : <><Phone className="mr-1.5 size-4" /> Verify</>}
                        </Button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div aria-live="polite">
                    {verificationMatches && <div role="status" data-testid="status-phone-verified" className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/[0.07] p-3 text-sm">
                      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" /><span><strong className="text-primary">Phone number verified</strong><span className="block text-muted-foreground">Registered name: <span className="font-medium text-foreground">{verified.name}</span></span></span>
                    </div>}
                    {verifyError && <p role="alert" data-testid="status-phone-verification-error" className="text-sm text-destructive">{verifyError}</p>}
                    {!verificationMatches && !verifyError && <p className="text-xs text-muted-foreground">Verify the phone number to reveal its provider-registered name before proceeding.</p>}
                  </div>
                  {type === "bank" && (
                    <div className="space-y-4 rounded-lg border border-border/60 bg-background/40 p-4">
                      <p className="text-xs text-muted-foreground">Enter bank details as supplied. The bank account is not provider-verified.</p>
                      <FormField control={form.control} name="bankName" render={({ field }) => <FormItem><FormLabel>Bank name</FormLabel><FormControl><Input {...field} placeholder="e.g. Centenary Bank" data-testid="input-payout-bank-name" /></FormControl><FormMessage /></FormItem>} />
                      <FormField control={form.control} name="accountNumber" render={({ field }) => <FormItem><FormLabel>Account number</FormLabel><FormControl><Input {...field} autoComplete="off" placeholder="Bank account number" data-testid="input-payout-account-number" /></FormControl><FormMessage /></FormItem>} />
                      <FormField control={form.control} name="accountHolderName" render={({ field }) => <FormItem><FormLabel>Account-holder name</FormLabel><FormControl><Input {...field} autoComplete="name" placeholder="Name as entered by administrator" data-testid="input-payout-account-holder" /></FormControl><FormMessage /></FormItem>} />
                    </div>
                  )}
                  <FormField control={form.control} name="description" render={({ field }) => <FormItem><FormLabel>Internal description <span className="font-normal text-muted-foreground">(optional)</span></FormLabel><FormControl><Textarea {...field} maxLength={240} rows={2} placeholder="Reason or payout reference" data-testid="input-payout-description" /></FormControl><FormMessage /></FormItem>} />
                  {submitError && <p role="alert" data-testid="status-payout-submit-error" className="text-sm text-destructive">{submitError}</p>}
                  <Button type="submit" className="w-full" disabled={createPayout.isPending || ledger.isLoading || !summary} data-testid="button-review-payout">
                    Review payout <span className="ml-auto font-mono text-xs opacity-80">{Number(amount) > 0 ? formatPrice(Number(amount)) : "UGX"}</span>
                  </Button>
                </form>
              </Form>
            )}
            {submitted && <div role="status" data-testid="status-payout-submitted" className="mt-4 rounded-lg border border-primary/30 bg-primary/[0.06] p-4">
              <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 text-primary" /><div className="min-w-0">
                <p className="font-semibold">Payout request recorded</p>
                <p className="mt-1 text-sm text-muted-foreground">{formatPrice(submitted.amountUgx)} · {statusLabel(submitted)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Provider status: <span className="font-medium text-foreground">{submitted.status}</span>{submitted.providerTransactionId ? ` · ${submitted.providerTransactionId}` : ""}</p>
                {submitted.statusText && <p className="mt-1 text-xs text-muted-foreground">{submitted.statusText}</p>}
                {submitted.failureReason && <p className="mt-1 text-xs text-destructive">{submitted.failureReason}</p>}
              </div></div>
            </div>}
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card">
          <CardHeader className="border-b border-border/50 pb-4">
            <CardTitle className="text-lg">Recent disbursements</CardTitle>
            <CardDescription>Admin payouts and existing VJ withdrawals, with masked destination details.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {ledger.isLoading ? <div className="space-y-3 p-5"><div className="h-12 animate-pulse rounded bg-muted" /><div className="h-12 animate-pulse rounded bg-muted" /><div className="h-12 animate-pulse rounded bg-muted" /></div>
              : ledger.isError ? <p className="p-6 text-sm text-destructive">Payout records are unavailable. Retry the ledger above.</p>
              : !ledger.data?.transactions.length ? <div data-testid="status-empty-disbursements" className="px-6 py-12 text-center">
                <div className="mx-auto flex size-11 items-center justify-center rounded-full border border-border bg-muted/50"><Banknote className="size-5 text-muted-foreground" /></div>
                <p className="mt-3 font-medium">No payouts recorded</p><p className="mt-1 text-sm text-muted-foreground">Confirmed disbursements will appear here.</p>
              </div>
              : <div className="divide-y divide-border/50">
                {ledger.data.transactions.map((record) => {
                  const waiting = ["initiating", "pending", "processing", "on_hold", "initiation_unknown", "approved"].includes(record.status);
                  return <article key={record.id} data-testid={`row-disbursement-${record.id}`} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="truncate font-medium">{record.recipientName || record.phoneRegisteredName || "Recipient"}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{record.recipientType === "bank" ? `${record.bankName || "Bank"} · ${record.accountNumberMasked || "Account masked"}` : record.recipientPhoneMasked}</p>
                        <p className="mt-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{record.sourceType === "vj_withdrawal" ? "VJ withdrawal" : "Admin payout"}</p>
                      </div>
                      <div className="text-right"><p className="font-mono text-sm font-semibold tabular-nums">{formatPrice(record.amountUgx)}</p><Badge data-testid={`status-disbursement-${record.id}`} className={`mt-1 border-none capitalize ${payoutStatusClass[record.status] || "bg-muted text-muted-foreground"}`}>{record.statusText || record.status.replaceAll("_", " ")}</Badge></div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">Ref. {record.reference}</span>
                      <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}</time>
                    </div>
                    {waiting && <p role="status" data-testid={`status-disbursement-pending-${record.id}`} className="flex items-center gap-1.5 text-xs text-amber-300"><Clock3 className="size-3.5" /> Provider processing — final status may update shortly.</p>}
                    {record.failureReason && <p className="text-xs text-destructive">{record.failureReason}</p>}
                    {record.description && <p className="text-xs text-muted-foreground">{record.description}</p>}
                  </article>;
                })}
              </div>}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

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

        <DisbursementPanel />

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