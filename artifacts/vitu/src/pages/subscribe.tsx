import { useListSubscriptionPlans } from "@workspace/api-client-react";
import { useAuth, useUser } from "@clerk/react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, Crown, ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useState } from "react";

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

const DOWNLOAD_PLANS = new Set(["3days", "1week", "3weeks", "1month", "1year", "lifetime"]);
const UNLIMITED_DEVICE_PLANS = new Set(["1month", "1year", "lifetime"]);
const FOUR_DEVICE_PLANS = new Set(["1week", "3weeks"]);

export default function Subscribe() {
  const { data: plans, isLoading } = useListSubscriptionPlans();
  const { user } = useUser();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const [busyPlanId, setBusyPlanId] = useState<number | null>(null);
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
    const paymentWindow = window.open("about:blank", "_blank");
    try {
      const token = await getToken();
      if (!token) throw new Error("Sign in again to continue.");
      const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
      const response = await fetch(`${basePath}/api/payments/marzpay/checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ planId: plan.id }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not start the payment.");
      if (result.redirectUrl) {
        if (paymentWindow) {
          paymentWindow.opener = null;
          paymentWindow.location.assign(result.redirectUrl);
        } else {
          window.location.assign(result.redirectUrl);
        }
        return;
      }
      paymentWindow?.close();
      toast({
        title: "Payment request sent",
        description: result.message ?? "Approve the mobile-money prompt. Your plan will update automatically when MarzPay confirms payment.",
      });
    } catch (error) {
      paymentWindow?.close();
      toast({
        title: "Payment could not start",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyPlanId(null);
    }
  };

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
                            <CheckCircle2 className="text-primary mt-0.5" size={18} />
                            <span className="text-sm text-gray-300">
                              {DOWNLOAD_PLANS.has(plan.duration) ? "Offline downloads included" : "Downloads on 3-day plans and longer"}
                            </span>
                          </li>
                        </ul>
                      </CardContent>
                      <CardFooter>
                        <Button
                          className="w-full"
                          variant={isPopular ? "default" : "outline"}
                          disabled={busyPlanId !== null}
                          onClick={() => void handleSelectPlan(plan as Plan)}
                        >
                          <ExternalLink size={16} />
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
