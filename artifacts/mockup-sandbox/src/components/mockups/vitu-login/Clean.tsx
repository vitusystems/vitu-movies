import "./_group.css";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Clean() {
  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_55%)]" />
      <Card className="w-full max-w-[420px] rounded-2xl border border-border/80 bg-card/95 shadow-xl shadow-black/20">
        <CardHeader className="space-y-3 px-6 pb-5 pt-8 text-center sm:px-8">
          <div className="text-sm font-black tracking-[0.22em] text-primary">VITU</div>
          <div className="space-y-1.5">
            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">Welcome back</CardTitle>
            <CardDescription className="text-muted-foreground">Sign in to access your account.</CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={(event) => event.preventDefault()}>
          <CardContent className="space-y-5 px-6 pb-7 sm:px-8">
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">Email or username</Label>
            <Input defaultValue="name@example.com" className="h-11 rounded-lg border-input bg-background/80 text-foreground" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">Password</Label>
            <Input type="password" defaultValue="password123" className="h-11 rounded-lg border-input bg-background/80 text-foreground" />
          </div>
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm leading-relaxed text-destructive">This account needs another sign-in method. Try Google or another option.</p>
          <Button className="h-11 w-full rounded-lg font-semibold">Sign In <ArrowRight size={16} className="ml-2" /></Button>
          <Button variant="outline" className="h-11 w-full rounded-lg border-border/80 bg-background/50">Use Google or another sign-in method</Button>
          <p className="pt-1 text-center text-sm text-muted-foreground">Don&apos;t have an account? <span className="font-medium text-primary">Sign up</span></p>
          </CardContent>
        </form>
      </Card>
    </main>
  );
}
