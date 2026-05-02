import { ReactNode, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { getAdminToken, clearAdminToken } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Film, Users, CreditCard, LogOut } from "lucide-react";

export function AdminLayout({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (!getAdminToken()) {
      setLocation("/admin");
    }
  }, [location, setLocation]);

  const handleLogout = () => {
    clearAdminToken();
    setLocation("/admin");
  };

  const navItems = [
    { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/movies", label: "Movies", icon: Film },
    { href: "/admin/subscriptions", label: "Plans", icon: CreditCard },
    { href: "/admin/users", label: "Users", icon: Users },
  ];

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-border bg-card hidden md:flex flex-col">
        <div className="p-6 border-b border-border">
          <Link href="/" className="font-bold text-2xl tracking-tighter text-primary uppercase">
            VITU ADMIN
          </Link>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link 
                key={item.href} 
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${
                  isActive 
                    ? "bg-primary/10 text-primary font-medium" 
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        
        <div className="p-4 border-t border-border">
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Header */}
        <header className="h-16 border-b border-border flex md:hidden items-center justify-between px-4 bg-card">
          <Link href="/" className="font-bold text-lg tracking-tighter text-primary uppercase">
            VITU ADMIN
          </Link>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut size={18} />
          </Button>
        </header>

        {/* Mobile Nav */}
        <nav className="border-b border-border flex overflow-x-auto md:hidden bg-background">
          {navItems.map((item) => {
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link 
                key={item.href} 
                href={item.href}
                className={`px-4 py-3 text-sm whitespace-nowrap border-b-2 ${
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

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}