import { ReactNode, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Film, Users, CreditCard, LogOut, Shield, Receipt, Megaphone, Settings, Gift, Tv, Banknote, LifeBuoy, KeyRound, Search } from "lucide-react";

const ADMIN_TOKEN_KEY = "vitu_admin_token";
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function getAdminToken() { return localStorage.getItem(ADMIN_TOKEN_KEY); }
function clearAdminToken() { localStorage.removeItem(ADMIN_TOKEN_KEY); }

export function AdminLayout({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setLocation("/admin");
      return;
    }
    // Validate the stored token against the server. If it's stale (e.g. left
    // over from before the auth lockdown, or expired), clear it and bounce
    // to login instead of letting every admin page fail with 401.
    fetch(`${basePath}/api/admin/stats`, {
      headers: { "x-admin-token": token },
    })
      .then((r) => {
        if (r.status === 401) {
          clearAdminToken();
          setLocation("/admin");
        }
      })
      .catch(() => {});
  }, [location, setLocation]);

  const handleLogout = async () => {
    const token = getAdminToken();
    clearAdminToken();
    if (token) {
      try {
        await fetch(`${basePath}/api/admin/logout`, {
          method: "POST",
          headers: { "x-admin-token": token },
        });
      } catch {}
    }
    setLocation("/admin");
  };

  const navItems = [
    { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/movies", label: "Movies", icon: Film },
    { href: "/admin/most-searched", label: "Most searched", icon: Search },
    { href: "/admin/subscriptions", label: "Plans", icon: CreditCard },
    { href: "/admin/users", label: "Users", icon: Users },
    { href: "/admin/referrals", label: "Referrals", icon: Gift },
    { href: "/admin/sub-admins", label: "VJs / Sub-Admins", icon: Tv },
    { href: "/admin/withdrawals", label: "Withdrawals", icon: Banknote },
    { href: "/admin/help-requests", label: "Help Requests", icon: LifeBuoy },
    { href: "/admin/payments", label: "Payments", icon: Receipt },
    { href: "/admin/developer-api", label: "Developer API", icon: KeyRound },
    { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
    { href: "/admin/settings", label: "Site Settings", icon: Settings },
  ];

  if (new URLSearchParams(window.location.search).has("windowMode")) {
    return <main className="h-dvh overflow-y-auto overflow-x-hidden overscroll-contain bg-background p-4">{children}</main>;
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside className="hidden h-full w-64 shrink-0 flex-col overflow-hidden border-r border-border bg-card md:flex">
        <div className="flex shrink-0 items-center gap-3 border-b border-border p-6">
          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
            <Shield size={16} className="text-primary" />
          </div>
          <Link href="/" className="font-bold text-lg tracking-tighter text-primary uppercase">
            VITU ADMIN
          </Link>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                  isActive
                    ? "bg-primary/15 text-primary font-medium shadow-[0_0_10px_rgba(74,222,128,0.1)]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="shrink-0 border-t border-border p-4">
          <Button
            variant="ghost"
            className="w-full justify-start text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={handleLogout}
          >
            <LogOut size={18} className="mr-3" />
            Logout
          </Button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-4 md:hidden">
          <Link href="/" className="font-bold text-lg tracking-tighter text-primary uppercase">
            VITU ADMIN
          </Link>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut size={18} />
          </Button>
        </header>

        <nav className="flex shrink-0 overflow-x-auto overscroll-x-contain border-b border-border bg-background md:hidden">
          {navItems.map((item) => {
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-4 py-3 text-sm whitespace-nowrap border-b-2 transition-colors ${
                  isActive
                    ? "border-primary text-primary font-medium bg-primary/5"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
