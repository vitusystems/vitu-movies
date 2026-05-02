import { useState } from "react";
import { useListSubscriptionPlans } from "@workspace/api-client-react";
import { useUser, Show } from "@clerk/react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Crown, Smartphone, Loader2, MessageCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";

interface Plan {
  id: number;
  label: string;
  duration: string;
  priceUgx: number;
  paymentLink: string;
  sortOrder: number;
}

export default function Subscribe() {
  const { data: plans, isLoading } = useListSubscriptionPlans();
  const { user } = useUser();
  const { toast } = useToast();

  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [step, setStep] = useState<"choose" | "pay" | "confirm">("choose");
  const [paymentMethod, setPaymentMethod] = useState("MTN MoMo");
  const [transactionRef, setTransactionRef] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-UG", { style: "currency", currency: "UGX", minimumFractionDigits: 0 }).format(price);

  const mtnNumbers = ["0765003100", "0744759181"];
  const airtelNumbers = ["0765003100", "0744759181"];
  const paymentNumbers = paymentMethod === "MTN MoMo" ? mtnNumbers : airtelNumbers;

  const handleSelectPlan = (plan: Plan) => {
    if (!user) {
      window.location.href = "/sign-in";
      return;
    }
    setSelectedPlan(plan);
    setStep("pay");
    setTransactionRef("");
    setDialogOpen(true);
  };

  const handlePayExternal = () => {
    if (selectedPlan?.paymentLink) {
      window.open(selectedPlan.paymentLink, "_blank");
    }
    setStep("confirm");
  };

  const handleSubmitConfirmation = async () => {
    if (!selectedPlan || !user || !transactionRef.trim()) {
      toast({ title: "Please enter your transaction reference", variant: "destructive" });
      return;
    }
    setIsSubmitting(true);
    try {
      const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${basePath}/api/payments/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clerkUserId: user.id,
          userEmail: user.emailAddresses[0]?.emailAddress ?? "",
          userName: user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : user.emailAddresses[0]?.emailAddress?.split("@")[0] ?? "Vitu User",
          planId: selectedPlan.id,
          planLabel: selectedPlan.label,
          priceUgx: selectedPlan.priceUgx,
          transactionRef: transactionRef.trim(),
          paymentMethod,
        }),
      });
      if (!res.ok) throw new Error("Failed to submit");
      toast({
        title: "Payment submitted!",
        description: "We'll verify your payment and activate your subscription within 24 hours. Check your email for confirmation.",
      });
      setDialogOpen(false);
      setStep("choose");
      setSelectedPlan(null);
      setTransactionRef("");
    } catch {
      toast({ title: "Failed to submit payment", description: "Please try again or contact support.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setDialogOpen(false);
    setStep("choose");
    setSelectedPlan(null);
    setTransactionRef("");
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
            Get unlimited access to premium African movies. Pay conveniently with MTN MoMo or Airtel Money.
          </p>
        </div>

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
                        </ul>
                      </CardContent>
                      <CardFooter>
                        <Button
                          className="w-full"
                          variant={isPopular ? "default" : "outline"}
                          onClick={() => handleSelectPlan(plan as Plan)}
                        >
                          Subscribe Now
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

        {/* Payment Dialog */}
        <Dialog open={dialogOpen} onOpenChange={handleClose}>
          <DialogContent className="max-w-md bg-card border-border/60">
            <DialogHeader>
              <DialogTitle className="text-xl">
                {step === "pay" ? "Make Payment" : "Confirm Your Payment"}
              </DialogTitle>
              <DialogDescription>
                {step === "pay"
                  ? `Subscribe to ${selectedPlan?.label} for ${selectedPlan ? formatPrice(selectedPlan.priceUgx) : ""}`
                  : "Enter your Mobile Money transaction reference to confirm"}
              </DialogDescription>
            </DialogHeader>

            {step === "pay" && selectedPlan && (
              <div className="space-y-5">
                {/* Payment Method */}
                <div className="space-y-3">
                  <Label>Payment Method</Label>
                  <div className="grid grid-cols-2 gap-3">
                    {["MTN MoMo", "Airtel Money"].map((method) => (
                      <button
                        key={method}
                        onClick={() => setPaymentMethod(method)}
                        className={`flex items-center gap-2 p-3 rounded-lg border text-sm font-medium transition-all ${
                          paymentMethod === method
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/50 text-muted-foreground hover:border-border"
                        }`}
                      >
                        <Smartphone size={16} />
                        {method}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Payment Instructions */}
                <div className="rounded-lg bg-background border border-border/50 p-4 space-y-3">
                  <p className="text-sm font-semibold">Send payment to any of these numbers:</p>
                  {paymentNumbers.map((num) => {
                    const intlNum = "256" + num.slice(1);
                    const waText = encodeURIComponent(
                      `Hello Vitu Movies! I want to subscribe to the *${selectedPlan.label}* plan for *${formatPrice(selectedPlan.priceUgx)}* via ${paymentMethod}. Please confirm my payment.`
                    );
                    return (
                      <div key={num} className="flex items-center justify-between py-1.5 px-3 rounded bg-muted/30">
                        <span className="font-mono text-sm font-bold text-primary">{num}</span>
                        <div className="flex items-center gap-2">
                          <a
                            href={`https://wa.me/${intlNum}?text=${waText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-xs text-green-400 hover:text-green-300 font-medium"
                          >
                            <MessageCircle size={13} />
                            WhatsApp
                          </a>
                          <button
                            onClick={() => { navigator.clipboard.writeText(num); toast({ title: "Copied!" }); }}
                            className="text-xs text-muted-foreground hover:text-foreground"
                          >
                            Copy
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="pt-1 border-t border-border/40 space-y-1 text-sm text-muted-foreground">
                    <p><strong className="text-foreground">Amount:</strong> {formatPrice(selectedPlan.priceUgx)}</p>
                    <p><strong className="text-foreground">Name:</strong> Vitu Movies</p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <Button onClick={handlePayExternal} className="w-full gap-2">
                    I've Sent the Payment →
                  </Button>
                  <a
                    href={`https://wa.me/256765003100?text=${encodeURIComponent(`Hello Vitu Movies! I'd like to subscribe to the *${selectedPlan.label}* plan (${formatPrice(selectedPlan.priceUgx)}) via ${paymentMethod}.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full"
                  >
                    <Button variant="outline" className="w-full gap-2 border-green-500/40 text-green-400 hover:bg-green-500/10 hover:text-green-300">
                      <MessageCircle size={16} />
                      Chat on WhatsApp for Help
                    </Button>
                  </a>
                </div>
              </div>
            )}

            {step === "confirm" && selectedPlan && (
              <div className="space-y-5">
                <div className="rounded-lg bg-background border border-border/50 p-4 space-y-2 text-sm">
                  <p><span className="text-muted-foreground">Plan:</span> <strong>{selectedPlan.label}</strong></p>
                  <p><span className="text-muted-foreground">Amount:</span> <strong>{formatPrice(selectedPlan.priceUgx)}</strong></p>
                  <p><span className="text-muted-foreground">Method:</span> <strong>{paymentMethod}</strong></p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="txRef">Transaction Reference / ID</Label>
                  <Input
                    id="txRef"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="e.g. MP2024XXXXXXXXX"
                    className="bg-background font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    Find this in your {paymentMethod} SMS confirmation message.
                  </p>
                </div>

                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep("pay")} className="flex-1">
                    Back
                  </Button>
                  <Button
                    onClick={handleSubmitConfirmation}
                    disabled={isSubmitting || !transactionRef.trim()}
                    className="flex-1 gap-2"
                  >
                    {isSubmitting && <Loader2 size={16} className="animate-spin" />}
                    {isSubmitting ? "Submitting..." : "Confirm Payment"}
                  </Button>
                </div>

                <p className="text-xs text-center text-muted-foreground">
                  Your subscription will be activated within 24 hours after verification. You'll receive a confirmation email.
                </p>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
