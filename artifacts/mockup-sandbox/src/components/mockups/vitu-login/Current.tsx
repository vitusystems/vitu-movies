import "./_group.css";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Current() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md border-border bg-card shadow-2xl">
        <CardHeader className="space-y-2 text-center">
          <div className="text-xl font-black tracking-tight text-primary">VITU</div>
          <CardTitle className="text-2xl font-bold text-foreground">Welcome back to Vitu</CardTitle>
          <CardDescription className="text-muted-foreground">Sign in to access your account.</CardDescription>
        </CardHeader>
        <form onSubmit={(event) => event.preventDefault()}>
          <CardContent className="space-y-4">
          <div className="space-y-2"><Label className="text-muted-foreground">Email or username</Label><Input defaultValue="name@example.com" className="border-input bg-background text-foreground" /></div>
          <div className="space-y-2"><Label className="text-muted-foreground">Password</Label><Input type="password" defaultValue="password123" className="border-input bg-background text-foreground" /></div>
          <p role="alert" className="text-sm text-destructive">The verification strategy is not valid for this account</p>
          <Button className="w-full">Sign In</Button>
          <Button variant="outline" className="w-full">Use Google or another sign-in method</Button>
          <p className="text-center text-sm text-muted-foreground">Don&apos;t have an account? <span className="font-medium text-primary">Sign up</span></p>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
