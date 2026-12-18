import { useListSubscriptionPlans } from "@workspace/api-client-react";
import { useAuth, useUser } from "@clerk/react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, CircleAlert, CircleX, Clock3, Crown, LoaderCircle, Smartphone } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { planAllowsOfflineDownloads } from "@/hooks/use-subscription";

interface Plan {
  id: number;
  label: string;
  duration: string;
  priceUgx: number;
  paymentLink: string;
  sortOrder: number;
}

interface CurrentAccess {
  isSubscribed: boolean;
  subscriptionPlan: string | null;
  subscriptionExpiresAt: string | null;
}

interface ActivePayment {
  reference: string | null;
  planLabel: string;
  priceUgx: number;
  status: "starting" | "pending" | "paid" | "approved" | "failed" | "cancelled" | "expired";
  statusReason?: string | null;
}

interface PaymentStatusRow {
  transactionRef: string;
  status: string;
  statusReason?: string | null;
}

function normalizePaymentStatus(status: string): ActivePayment["status"] | null {
  if (status === "rejected") return "failed";
  if (["starting", "pending", "paid", "approved", "failed", "cancelled", "expired"].includes(status)) {
    return status as ActivePayment["status"];
  }
  return null;
}

const UNLIMITED_DEVICE_PLANS = new Set(["1month", "1year", "lifetime"]);
const FOUR_DEVICE_PLANS = new Set(["1week", "3weeks"]);

export default function Subscribe() {
  const { data: plans, isLoading } = useListSubscriptionPlans();
  const { user } = useUser();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const [busyPlanId, setBusyPlanId] = useState<number | null>(null);
  const [activePayment, setActivePayment] = useState<ActivePayment | null>(null);
  const [whatsappGroupOptIn, setWhatsappGroupOptIn] = useState(false);
  const [currentAccess, setCurrentAccess] = useState<CurrentAccess | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const refreshAccess = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
        const response = await fetch(`${basePath}/api/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const result: CurrentAccess = await response.json();
        if (!cancelled) setCurrentAccess(result);
      } catch {
        // Checkout can still proceed if this status refresh temporarily fails.
      }
    };
    void refreshAccess();
    const interval = window.setInterval(() => void refreshAccess(), 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [user, getToken]);

  useEffect(() => {
    if (!user || !activePayment?.reference || !["pending", "expired"].includes(activePayment.status)) return;
    let cancelled = false;
    let checking = false;
    const refreshPayment = async () => {
      if (checking) return;
      checking = true;
      try {
        const token = await getToken();
        if (!token) return;
        const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
        const response = await fetch(`${basePath}/api/payments/mine?refresh=true`, {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const rows: PaymentStatusRow[] = await response.json();
        const latest = rows.find((payment) => payment.transactionRef === activePayment.reference);
        const status = latest && normalizePaymentStatus(latest.status);
        if (!latest || !status || cancelled) return;
        setActivePayment((current) => current?.reference === latest.transactionRef
          ? { ...current, status, statusReason: latest.statusReason }
          : current);
      } catch {
        // Keep the payment screen visible and retry on the next polling interval.
      } finally {
        checking = false;
      }
    };

    void refreshPayment();
    const interval = window.setInterval(() => void refreshPayment(), 12_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activePayment?.reference, activePayment?.status, getToken, user]);

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-UG", { style: "currency", currency: "UGX", minimumFractionDigits: 0 }).format(price);
  const accessActive = !!currentAccess?.isSubscribed
    && (currentAccess.subscriptionPlan === "lifetime"
      || !currentAccess.subscriptionExpiresAt
      || new Date(currentAccess.subscriptionExpiresAt).getTime() > now);

  const handleSelectPlan = async (plan: Plan) => {
    if (!user) {
      window.location.href = `${import.meta.env.BASE_URL}sign-in`;
      return;
    }
    setBusyPlanId(plan.id);
    setActivePayment({
      reference: null,
      planLabel: plan.label,
      priceUgx: plan.priceUgx,
      status: "starting",
    });
    try {
      const token = await getToken();
      if (!token) throw new Error("Sign in again to continue.");
      const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
      const response = await fetch(`${basePath}/api/payments/nylon/checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ planId: plan.id, whatsappGroupOptIn }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not start the payment.");
      if (typeof result?.reference !== "string" || !result.reference) {
        throw new Error("The payment request did not return a reference. Check payment history before trying again.");
      }
      setActivePayment({
        reference: result.reference,
        planLabel: plan.label,
        priceUgx: plan.priceUgx,
        status: "pending",
        statusReason: result.statusReason ?? result.message,
      });
    } catch (error) {
      setActivePayment(null);
      toast({
        title: "Payment could not start",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyPlanId(null);
    }
  };

  const paymentApproved = activePayment?.status === "paid" || activePayment?.status === "approved";
  const paymentFailed = activePayment?.status === "failed" || activePayment?.status === "cancelled";
  const paymentExpired = activePayment?.status === "expired";
  const paymentPending = activePayment?.status === "starting" || activePayment?.status === "pending" || paymentExpired;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-16 md:py-24 max-w-6xl">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center justify-center p-3 mb-6 rounded-full bg-primary/10 text-primary">
            <Crown size={32} />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-6">Choose Your Plan</h1>
          <p className="text-xl text-muted-foreground">
            Get unlimited access to premium African movies. Choose a plan and continue securely to payment.
          </p>
        </div>

        <Alert className="mb-8 border-primary/30 bg-card">
          <Smartphone className="h-5 w-5 text-primary" />
          <AlertDescription>
            <p className="font-medium text-foreground">WhatsApp receipt and community</p>
            <p className="mt-1 text-sm text-muted-foreground">
              After payment is confirmed, Vitu will send a receipt to your subscription number if it uses WhatsApp.
              The message includes links to the group and channel. Channel following is optional.
            </p>
            <div className="mt-3 flex items-start gap-2">
              <Checkbox
                id="whatsapp-group-opt-in"
                checked={whatsappGroupOptIn}
                onCheckedChange={(checked) => setWhatsappGroupOptIn(checked === true)}
              />
              <Label htmlFor="whatsapp-group-opt-in" className="cursor-pointer text-sm leading-5 text-muted-foreground">
                Add me to the Vitu Movies WhatsApp group after payment. Other group members can see my phone number.
              </Label>
            </div>
          </AlertDescription>
        </Alert>

        {activePayment && (
          <Alert
            aria-live="polite"
            className={`mb-8 border ${
              paymentApproved
                ? "border-primary/40 bg-primary/10"
                : paymentFailed
                  ? "border-destructive/40 bg-destructive/5"
                  : "border-primary/30 bg-card"
            }`}
          >
            {paymentApproved ? (
              <CheckCircle2 className="h-5 w-5 text-primary" />
            ) : paymentFailed ? (
              <CircleX className="h-5 w-5 text-destructive" />
            ) : paymentExpired ? (
              <CircleAlert className="h-5 w-5 text-amber-400" />
            ) : activePayment.status === "starting" ? (
              <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
            ) : (
              <Smartphone className="h-5 w-5 text-primary" />
            )}
            <AlertTitle className="text-base">
              {paymentApproved
                ? "Payment approved"
                : paymentFailed
                  ? activePayment.status === "cancelled" ? "Payment cancelled" : "Payment failed"
                  : paymentExpired
                    ? "Still checking for payment approval"
                    : activePayment.status === "starting"
                      ? "Starting your payment"
                      : "Approve the payment on your phone"}
            </AlertTitle>
            <AlertDescription className="mt-2">
              <p>
                {paymentApproved
                  ? `Your ${activePayment.planLabel} plan is active.`
                  : paymentFailed
                    ? activePayment.statusReason ?? "The payment was not completed. You can try again."
                    : paymentExpired
                      ? "This request passed its initial wait period. Keep this page open; we will continue checking in case your mobile-money payment completes late."
                      : activePayment.status === "starting"
                        ? `Sending a request for ${activePayment.planLabel} (${formatPrice(activePayment.priceUgx)}).`
                        : "Complete the mobile-money prompt on your phone. This page will stay open and check for approval automatically."}
              </p>
              {activePayment.reference && (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  {paymentPending && <Clock3 size={14} />}
                  Reference: {activePayment.reference}
                  {paymentPending && <span>· Checking every few seconds</span>}
                </p>
              )}
              {(paymentFailed || paymentExpired || paymentApproved) && (
                <Button
                  className="mt-4"
                  size="sm"
                  variant={paymentApproved ? "default" : "outline"}
                  onClick={() => setActivePayment(null)}
                >
                  {paymentApproved ? "Continue" : paymentExpired ? "Close status" : "Try another plan"}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {accessActive && currentAccess && (
          <Card className="mb-8 border-primary/40 bg-primary/5">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-2 font-semibold text-primary">
                  <CheckCircle2 size={17} />
                  Subscription active
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {plans?.find((plan) => plan.duration === currentAccess.subscriptionPlan)?.label ?? currentAccess.subscriptionPlan}
                  {" · "}
                  {currentAccess.subscriptionPlan === "lifetime"
                    ? "Lifetime access"
                    : currentAccess.subscriptionExpiresAt
                      ? (() => {
                          const remainingMs = new Date(currentAccess.subscriptionExpiresAt).getTime() - now;
                          if (remainingMs <= 0) return "Expired";
                          const days = Math.floor(remainingMs / 86_400_000);
                          const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
                          return `${days}d ${hours}h remaining`;
                        })()
                      : "Active"}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">This status refreshes automatically after payment confirmation.</p>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-96 rounded-2xl" />
            ))}
          </div>
        ) : plans && plans.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {plans
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((plan, index) => {
                const isPopular = plan.duration === "1month" || plan.duration === "1week";
                const deviceAllowance = UNLIMITED_DEVICE_PLANS.has(plan.duration)
                  ? "Unlimited devices"
                  : FOUR_DEVICE_PLANS.has(plan.duration)
                    ? "Up to 4 devices"
                    : "Up to 2 devices";
                return (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: index * 0.1 }}
                    key={plan.id}
                    className="h-full flex"
                  >
                    <Card
                      className={`relative flex flex-col w-full overflow-hidden transition-all duration-300 hover:-translate-y-2 hover:shadow-xl ${
                        isPopular
                          ? "border-primary shadow-[0_0_30px_rgba(74,222,128,0.15)] bg-card"
                          : "border-border/50 bg-card/50"
                      }`}
                    >
                      {isPopular && (
                        <div className="absolute top-0 right-0 left-0 bg-primary py-1 text-center text-xs font-bold text-primary-foreground uppercase tracking-wider">
                          Most Popular
                        </div>
                      )}
                      <CardHeader className={isPopular ? "pt-8" : ""}>
                        <CardTitle className="text-xl">{plan.label}</CardTitle>
                        <CardDescription>Full access for {plan.duration}</CardDescription>
                      </CardHeader>
                      <CardContent className="flex-1">
                        <div className="mb-6">
                          <span className="text-3xl font-bold text-white">{formatPrice(plan.priceUgx)}</span>
                        </div>
                        <ul className="space-y-3">
                          <li className="flex items-start gap-3">
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">Unlimited streaming</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">HD Quality</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">No ads</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">Series &amp; episodes</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">{deviceAllowance}</span>
                          </li>
                          <li className="flex items-start gap-3">
                            {planAllowsOfflineDownloads(plan.duration) ? (
                              <>
                                <CheckCircle2 className="text-primary mt-0.5" size={18} />
                                <span className="text-sm text-gray-300">Unlimited offline downloads</span>
                              </>
                            ) : (
                              <>
                                <CircleX className="text-muted-foreground mt-0.5" size={18} />
                                <span className="text-sm text-muted-foreground">Offline downloads start with the 3-day plan</span>
                              </>
                            )}
                          </li>
                        </ul>
                      </CardContent>
                      <CardFooter>
                        <Button
                          className="w-full"
                          variant={isPopular ? "default" : "outline"}
                          disabled={busyPlanId !== null || paymentPending}
                          onClick={() => void handleSelectPlan(plan as Plan)}
                        >
                          {busyPlanId === plan.id && <LoaderCircle className="animate-spin" size={16} />}
                          {busyPlanId === plan.id ? "Starting payment…" : "Subscribe Now"}
                        </Button>
                      </CardFooter>
                    </Card>
                  </motion.div>
                );
              })}
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No subscription plans available at the moment.</p>
          </div>
        )}

      </div>
    </Layout>
  );
}
