import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { AuthModal } from "./auth-modal";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";

export function Layout({ children }: { children: ReactNode }) {
  const { user, subscription, logout } = useSession();
  const [location] = useLocation();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-16 max-w-screen-2xl items-center justify-between mx-auto px-4 md:px-8">
          <div className="flex items-center gap-6 md:gap-10">
            <Link href="/" className="flex items-center space-x-2">
              <span className="font-bold text-2xl tracking-tighter text-primary uppercase">VITU</span>
            </Link>
            
            <nav className="hidden md:flex gap-6">
              <Link 
                href="/" 
                className={`text-sm font-medium transition-colors hover:text-primary ${location === "/" ? "text-foreground" : "text-muted-foreground"}`}
              >
                Home
              </Link>
              <Link 
                href="/subscribe" 
                className={`text-sm font-medium transition-colors hover:text-primary ${location === "/subscribe" ? "text-foreground" : "text-muted-foreground"}`}
              >
                Plans
              </Link>
            </nav>
          </div>
          
          <div className="flex items-center gap-4">
            {user && (
              <div className="flex items-center gap-4">
                <div className="hidden sm:flex flex-col items-end">
                  <span className="text-sm font-medium">{user.name}</span>
                  {subscription?.isSubscribed ? (
                    <span className="text-xs text-primary font-medium">Premium</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Free Tier</span>
                  )}
                </div>
                
                {!subscription?.isSubscribed && (
                  <Link href="/subscribe">
                    <Button variant="default" size="sm" className="shadow-[0_0_15px_rgba(74,222,128,0.2)]">
                      Upgrade
                    </Button>
                  </Link>
                )}
                
                <Button variant="ghost" size="sm" onClick={logout} className="text-muted-foreground hover:text-foreground">
                  Logout
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        {children}
      </main>

      <footer className="border-t border-border py-8 md:py-12 mt-auto">
        <div className="container mx-auto px-4 md:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex flex-col gap-2">
            <span className="font-bold text-xl tracking-tighter text-primary uppercase">VITU</span>
            <p className="text-sm text-muted-foreground">Premium African Cinema</p>
          </div>
          <div className="flex gap-4">
            <Link href="/admin" className="text-sm text-muted-foreground hover:text-primary">Admin</Link>
          </div>
        </div>
      </footer>

      <AuthModal />
    </div>
  );
}