import "./_group.css";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Clean() {
  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_55%)]" />
      <Card className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-xl shadow-black/20">
        <CardHeader className="space-y-6 px-6 pb-5 pt-8 text-center sm:px-8">
          <div className="text-2xl font-extrabold tracking-tight text-primary">VITU</div>
          <div className="space-y-1.5">
            <CardTitle className="text-xl font-semibold tracking-tight text-foreground">Welcome back to Vitu</CardTitle>
            <CardDescription className="text-muted-foreground">Sign in to access premium African cinema.</CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={(event) => event.preventDefault()}>
          <CardContent className="space-y-4 px-6 pb-6 sm:px-8">
            <Button type="button" variant="outline" className="h-11 w-full rounded-lg border-border/80 bg-background/50 text-foreground hover:bg-muted">
              <span aria-hidden="true" className="mr-2 text-lg font-bold text-[#4285F4]">G</span>
              Continue with Google
            </Button>
            <div className="flex items-center gap-3 py-1" aria-hidden="true">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">Email address</Label>
            <Input placeholder="Enter your email address" className="h-11 rounded-lg border-input bg-background/80 text-foreground" />
          </div>
          <Button className="h-11 w-full rounded-lg font-semibold">Continue</Button>
          </CardContent>
        </form>
        <div className="border-t border-border/70 bg-muted/35 px-6 py-4 text-center sm:px-8">
          <p className="text-sm text-muted-foreground">Don&apos;t have an account? <span className="font-medium text-primary">Sign up</span></p>
        </div>
      </Card>
    </main>
  );
}
