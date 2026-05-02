import { useListSubscriptionPlans } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, Crown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";

export default function Subscribe() {
  const { data: plans, isLoading } = useListSubscriptionPlans();

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-UG', { 
      style: 'currency', 
      currency: 'UGX',
      minimumFractionDigits: 0
    }).format(price);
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
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-96 rounded-2xl" />
            ))}
          </div>
        ) : plans && plans.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {plans.sort((a, b) => a.sortOrder - b.sortOrder).map((plan, index) => {
              const isPopular = plan.label.toLowerCase().includes("month") || plan.label.toLowerCase().includes("week");
              
              return (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: index * 0.1 }}
                  key={plan.id}
                  className="h-full flex"
                >
                  <Card className={`relative flex flex-col w-full overflow-hidden transition-all duration-300 hover:-translate-y-2 hover:shadow-xl ${
                    isPopular 
                      ? "border-primary shadow-[0_0_30px_rgba(74,222,128,0.15)] bg-card" 
                      : "border-border/50 bg-card/50"
                  }`}>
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
                          <span className="text-sm text-gray-300">Download for offline</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <CheckCircle2 className="text-primary mt-0.5" size={18} />
                          <span className="text-sm text-gray-300">HD Quality</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <CheckCircle2 className="text-primary mt-0.5" size={18} />
                          <span className="text-sm text-gray-300">No ads</span>
                        </li>
                      </ul>
                    </CardContent>
                    <CardFooter>
                      <Button 
                        className="w-full" 
                        variant={isPopular ? "default" : "outline"}
                        onClick={() => window.open(plan.paymentLink, "_blank")}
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
      </div>
    </Layout>
  );
}