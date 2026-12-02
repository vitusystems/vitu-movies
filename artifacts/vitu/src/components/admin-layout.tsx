import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import type { AdminNavigationCounts } from "@workspace/api-client-react";
import { LayoutDashboard, Film, Users, CreditCard, LogOut, Shield, Receipt, Megaphone, Settings, Gift, Tv, Banknote, LifeBuoy, KeyRound, Search, type LucideIcon } from "lucide-react";

const ADMIN_TOKEN_KEY = "vitu_admin_token";
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
type BadgeKey = keyof AdminNavigationCounts;
type NavItem = { href: string; label: string; icon: LucideIcon; badgeKey?: BadgeKey };
const navItems: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/movies", label: "Movies", icon: Film },
  { href: "/admin/most-searched", label: "Most searched", icon: Search, badgeKey: "searches" },
  { href: "/admin/subscriptions", label: "Plans", icon: CreditCard },
  { href: "/admin/users", label: "Users", icon: Users, badgeKey: "users" },
  { href: "/admin/referrals", label: "Referrals", icon: Gift, badgeKey: "referrals" },
  { href: "/admin/sub-admins", label: "VJs / Sub-Admins", icon: Tv, badgeKey: "subAdmins" },
  { href: "/admin/withdrawals", label: "Withdrawals", icon: Banknote, badgeKey: "withdrawals" },
  { href: "/admin/help-requests", label: "Help Requests", icon: LifeBuoy, badgeKey: "helpRequests" },
  { href: "/admin/payments", label: "Payments", icon: Receipt, badgeKey: "payments" },
  { href: "/admin/developer-api", label: "Developer API", icon: KeyRound },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/settings", label: "Site Settings", icon: Settings },
];

function getAdminToken() { return localStorage.getItem(ADMIN_TOKEN_KEY); }
function clearAdminToken() { localStorage.removeItem(ADMIN_TOKEN_KEY); }

let validatedToken: string | null = null;
let validatedAt = 0;
const ADMIN_SESSION_CACHE_MS = 60_000;

const emptyCounts: AdminNavigationCounts = {
  users: 0, searches: 0, referrals: 0, subAdmins: 0, withdrawals: 0, helpRequests: 0,
  payments: { successful: 0, failed: 0 },
};

export function AdminLayout({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const [counts, setCounts] = useState<AdminNavigationCounts>(emptyCounts);
  const countsRequestId = useRef(0);

  const refreshCounts = useCallback(async () => {
    const token = getAdminToken();
    if (!token) return;
    const requestId = ++countsRequestId.current;
    try {
      const response = await fetch(`${basePath}/api/admin/navigation-counts`, {
        headers: { "x-admin-token": token },
      });
      if (response.ok && requestId === countsRequestId.current) {
        setCounts(await response.json() as AdminNavigationCounts);
      }
    } catch {}
  }, []);

  const markRead = useCallback(async (key: BadgeKey) => {
    const token = getAdminToken();
    if (key === "payments") {
      setCounts((current) => ({ ...current, payments: { successful: 0, failed: 0 } }));
    } else {
      setCounts((current) => ({ ...current, [key]: 0 }));
    }
    if (!token) return;
    try {
      const response = await fetch(`${basePath}/api/admin/navigation-reads/${key}`, {
        method: "POST",
        headers: { "x-admin-token": token },
      });
      if (response.ok) await refreshCounts();
    } catch {}
  }, [refreshCounts]);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setLocation("/admin");
      return;
    }
    if (validatedToken === token && Date.now() - validatedAt < ADMIN_SESSION_CACHE_MS) return;

    fetch(`${basePath}/api/admin/session`, {
      headers: { "x-admin-token": token },
    })
      .then((r) => {
        if (r.status === 401) {
          validatedToken = null;
          validatedAt = 0;
          clearAdminToken();
          setLocation("/admin");
        } else if (r.ok) {
          validatedToken = token;
          validatedAt = Date.now();
        }
      })
      .catch(() => {});
  }, [location, setLocation]);

  useEffect(() => {
    const currentItem = navItems.find((item) =>
      item.badgeKey && (location === item.href || location.startsWith(`${item.href}/`)),
    );
    if (currentItem?.badgeKey) void markRead(currentItem.badgeKey);
  }, [location, markRead]);

  useEffect(() => {
    void refreshCounts();
    const interval = window.setInterval(() => void refreshCounts(), 30_000);
    window.addEventListener("focus", refreshCounts);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshCounts);
    };
  }, [refreshCounts]);

  const handleLogout = async () => {
    const token = getAdminToken();
    validatedToken = null;
    validatedAt = 0;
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
                onClick={() => {
                  if (item.badgeKey && (location === item.href || location.startsWith(`${item.href}/`))) {
                    void markRead(item.badgeKey);
                  }
                }}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                  isActive
                    ? "bg-primary/15 text-primary font-medium shadow-[0_0_10px_rgba(74,222,128,0.1)]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon size={18} />
                <span className="min-w-0 flex-1">{item.label}</span>
                {item.badgeKey && (item.badgeKey === "payments"
                  ? <PaymentUnreadBadges counts={counts.payments} />
                  : <UnreadBadge count={counts[item.badgeKey]} />)}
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
                onClick={() => {
                  if (item.badgeKey && (location === item.href || location.startsWith(`${item.href}/`))) {
                    void markRead(item.badgeKey);
                  }
                }}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm whitespace-nowrap border-b-2 transition-colors ${
                  isActive
                    ? "border-primary text-primary font-medium bg-primary/5"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                {item.label}
                {item.badgeKey && (item.badgeKey === "payments"
                  ? <PaymentUnreadBadges counts={counts.payments} />
                  : <UnreadBadge count={counts[item.badgeKey]} />)}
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

function PaymentUnreadBadges({ counts }: { counts: AdminNavigationCounts["payments"] }) {
  return (
    <span className="inline-flex items-center gap-1">
      <UnreadBadge count={counts.successful} label={`${counts.successful} successful payments unread`} tone="success" />
      <UnreadBadge count={counts.failed} label={`${counts.failed} failed payments unread`} />
    </span>
  );
}

function UnreadBadge({
  count,
  label,
  tone = "failure",
}: {
  count: number;
  label?: string;
  tone?: "success" | "failure";
}) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={label ?? `${count} unread`}
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-none tabular-nums ${
        tone === "success" ? "bg-green-600 text-white" : "bg-destructive text-destructive-foreground"
      }`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
