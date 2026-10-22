import "./_group.css";
import { Film } from "lucide-react";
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
          <div className="flex items-center justify-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm"><Film size={20} strokeWidth={2.4} /></span>
            <span className="text-xl font-extrabold tracking-tight text-foreground">VITU<span className="ml-1 font-medium text-muted-foreground">MOVIES</span></span>
          </div>
          <div className="space-y-1.5">
            <CardTitle className="text-xl font-semibold tracking-tight text-foreground">Welcome back</CardTitle>
            <CardDescription className="text-muted-foreground">Sign in to access your account.</CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={(event) => event.preventDefault()}>
          <CardContent className="space-y-4 px-6 pb-6 sm:px-8">
            <Button type="button" variant="outline" className="h-11 w-full rounded-lg border-border/80 bg-background/50 text-foreground hover:bg-muted">
              <span aria-hidden="true" className="mr-2 text-lg font-bold text-[#4285F4]">G</span>
              Google or other sign-in options
            </Button>
            <div className="flex items-center gap-3 py-1" aria-hidden="true">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or sign in with email</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">Email or username</Label>
            <Input defaultValue="name@example.com" className="h-11 rounded-lg border-input bg-background/80 text-foreground" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">Password</Label>
            <Input type="password" defaultValue="password123" className="h-11 rounded-lg border-input bg-background/80 text-foreground" />
          </div>
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm leading-relaxed text-destructive">This account needs another sign-in method. Try Google or another option.</p>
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
