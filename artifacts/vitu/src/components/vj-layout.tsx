import { ReactNode, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Film, Banknote, LogOut, Tv, UploadCloud } from "lucide-react";
import { vjFetch, getVjToken, clearVjToken } from "@/lib/vj-fetch";

export function VjLayout({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    const token = getVjToken();
    if (!token) { setLocation("/vj"); return; }
    vjFetch("/api/sub-admins/me").then((r) => {
      if (r.status === 401) {
        clearVjToken();
        setLocation("/vj");
      }
    }).catch(() => {});
  }, [location, setLocation]);

  const handleLogout = async () => {
    const token = getVjToken();
    if (token) {
      try { await vjFetch("/api/sub-admins/logout", { method: "POST" }); } catch {}
    }
    clearVjToken();
    setLocation("/vj");
  };

  const navItems = [
    { href: "/vj/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/vj/movies", label: "My Movies", icon: Film },
    { href: "/vj/upload", label: "Upload", icon: UploadCloud },
    { href: "/vj/withdrawals", label: "Withdrawals", icon: Banknote },
  ];

  if (new URLSearchParams(window.location.search).has("windowMode")) {
    return <main className="h-dvh overflow-y-auto overflow-x-hidden overscroll-contain bg-background p-4">{children}</main>;
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside className="hidden h-full w-64 shrink-0 flex-col overflow-hidden border-r border-border bg-card md:flex">
        <div className="flex shrink-0 items-center gap-3 border-b border-border p-6">
          <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
            <Tv size={16} className="text-purple-400" />
          </div>
          <Link href="/" className="font-bold text-lg tracking-tighter text-purple-400 uppercase">VITU VJ</Link>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                  isActive
                    ? "bg-purple-500/15 text-purple-300 font-medium shadow-[0_0_10px_rgba(168,85,247,0.1)]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}>
                <Icon size={18} /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="shrink-0 border-t border-border p-4">
          <Button variant="ghost" className="w-full justify-start text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={handleLogout}>
            <LogOut size={18} className="mr-3" /> Logout
          </Button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-4 md:hidden">
          <Link href="/" className="font-bold text-lg tracking-tighter text-purple-400 uppercase">VITU VJ</Link>
          <Button variant="ghost" size="sm" onClick={handleLogout}><LogOut size={18} /></Button>
        </header>

        <nav className="flex shrink-0 overflow-x-auto overscroll-x-contain border-b border-border bg-background md:hidden">
          {navItems.map((item) => {
            const isActive = location === item.href;
            return (
              <Link key={item.href} href={item.href}
                className={`px-4 py-3 text-sm whitespace-nowrap border-b-2 transition-colors ${
                  isActive ? "border-purple-400 text-purple-300 font-medium bg-purple-500/5" : "border-transparent text-muted-foreground"
                }`}>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
