import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { AnnouncementBanner } from "@/components/announcement-banner";
import { useUser, useAuth, Show } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  User,
  LogOut,
  Film,
  Shield,
  House,
  Crown,
  Languages,
  Twitter,
  MessageCircle,
  Facebook,
  Instagram,
  Snowflake,
} from "lucide-react";
import { useClerk } from "@clerk/react";
import { useSiteSettings } from "@/hooks/use-settings";

const ADMIN_EMAIL = "bitbyte790@gmail.com";
const mobileNavigation = [
  { href: "/", label: "Home", icon: House },
  { href: "/subscribe", label: "Plans", icon: Crown },
  { href: "/translated", label: "Translated", icon: Languages },
  { href: "/clear-copies", label: "Clear copies", icon: Film },
  { href: "/profile", label: "Profile", icon: User },
];

export function Layout({ children }: { children: ReactNode }) {
  const { user, isLoaded } = useUser();
  const [location] = useLocation();
  const { signOut } = useClerk();
  const { getToken } = useAuth();
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
  const isAdmin = user?.emailAddresses?.[0]?.emailAddress === ADMIN_EMAIL;
  const { data: settings } = useSiteSettings();
  const christmasDesignEnabled = settings?.christmas_design_enabled === "true";
  const christmasGreeting = settings?.christmas_greeting_text?.trim() || "Season’s greetings from Vitu Movies";
  const handleSignOut = async () => {
    try {
      const token = await getToken();
      if (token) {
        await fetch(`${basePath}/api/users/me/devices/current/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // Always let Clerk sign out even if the API is unavailable.
    }
    await signOut({ redirectUrl: basePath || "/" });
  };

  return (
    <div
      className="min-h-screen bg-background text-foreground flex flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0"
      data-christmas-theme={christmasDesignEnabled ? "true" : "false"}
    >
      <header className="vitu-window-header sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="vitu-window-header-inner container flex h-16 max-w-screen-2xl items-center justify-between mx-auto px-4 md:px-8">
          <div className="flex items-center gap-6 md:gap-10">
            <Link href="/" className="flex items-center space-x-2">
              <span className="font-bold text-2xl tracking-tighter text-primary uppercase">
                VITU
              </span>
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
              <Link
                href="/translated"
                className={`text-sm font-medium transition-colors hover:text-primary ${location === "/translated" ? "text-foreground" : "text-muted-foreground"}`}
              >
                Translated
              </Link>
              <Link
                href="/clear-copies"
                className={`text-sm font-medium transition-colors hover:text-primary ${location === "/clear-copies" ? "text-foreground" : "text-muted-foreground"}`}
              >
                Clear copies
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Show when="signed-out">
              <Link href="/sign-in">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Sign In
                </Button>
              </Link>
              <Link href="/sign-up">
                <Button
                  size="sm"
                  className="shadow-[0_0_12px_rgba(74,222,128,0.2)]"
                >
                  Get Started
                </Button>
              </Link>
            </Show>

            <Show when="signed-in">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-full outline-none ring-0 hover:opacity-80 transition-opacity">
                    <Avatar className="h-8 w-8 border border-primary/30">
                      <AvatarImage src={user?.imageUrl} />
                      <AvatarFallback className="bg-primary/20 text-primary text-xs font-semibold">
                        {user?.firstName?.charAt(0) ??
                          user?.emailAddresses?.[0]?.emailAddress
                            ?.charAt(0)
                            ?.toUpperCase() ??
                          "U"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden sm:block text-sm font-medium max-w-[120px] truncate">
                      {user?.firstName ??
                        user?.emailAddresses?.[0]?.emailAddress?.split("@")[0]}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-52 bg-card border-border/60"
                >
                  {isAdmin && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link
                          href="/admin/dashboard"
                          className="flex items-center gap-2 cursor-pointer text-primary font-semibold"
                        >
                          <Shield size={14} className="text-primary" />
                          Admin Dashboard
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem asChild>
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <User size={14} />
                      My Profile
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/subscribe"
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <Film size={14} />
                      Subscription Plans
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive cursor-pointer"
                    onClick={() => void handleSignOut()}
                  >
                    <LogOut size={14} className="mr-2" />
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Show>
          </div>
        </div>
      </header>

      {christmasDesignEnabled && (
        <div
          className="christmas-greeting flex min-h-9 items-center justify-center gap-2 px-4 py-2 text-xs font-semibold tracking-wide sm:text-sm"
          role="note"
          data-testid="banner-christmas-greeting"
        >
          <Snowflake size={15} aria-hidden="true" />
          <span>{christmasGreeting}</span>
          <Snowflake size={15} aria-hidden="true" />
        </div>
      )}

      <AnnouncementBanner />

      <main className="flex-1 flex flex-col">{children}</main>

      <footer className="border-t border-border/40 bg-background/80 py-10 md:py-14 mt-auto">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
            {/* Brand */}
            <div className="space-y-3">
              <span className="font-bold text-2xl tracking-tighter text-primary uppercase">
                VITU
              </span>
              <p className="text-sm text-muted-foreground">
                Premium African Cinema — stream and download the best
                movies, anytime. Translated and clear copies 
              </p>
              {/* Social Links */}
              <div className="flex items-center gap-3 pt-1 flex-wrap">
                {settings?.twitter_url && (
                  <a
                    href={settings.twitter_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-full bg-card border border-border/50 flex items-center justify-center hover:border-primary/50 hover:bg-primary/10 transition-colors"
                    aria-label="Twitter / X"
                  >
                    <Twitter size={16} className="text-muted-foreground" />
                  </a>
                )}
                {settings?.whatsapp_url && (
                  <a
                    href={settings.whatsapp_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-full bg-card border border-border/50 flex items-center justify-center hover:border-primary/50 hover:bg-primary/10 transition-colors"
                    aria-label="WhatsApp"
                  >
                    <MessageCircle
                      size={16}
                      className="text-muted-foreground"
                    />
                  </a>
                )}
                {settings?.tiktok_url && (
                  <a
                    href={settings.tiktok_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-full bg-card border border-border/50 flex items-center justify-center hover:border-primary/50 hover:bg-primary/10 transition-colors"
                    aria-label="TikTok"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="text-muted-foreground"
                    >
                      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.75a8.2 8.2 0 004.79 1.53V6.83a4.85 4.85 0 01-1.02-.14z" />
                    </svg>
                  </a>
                )}
                {settings?.facebook_url && (
                  <a
                    href={settings.facebook_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-full bg-card border border-border/50 flex items-center justify-center hover:border-primary/50 hover:bg-primary/10 transition-colors"
                    aria-label="Facebook"
                  >
                    <Facebook size={16} className="text-muted-foreground" />
                  </a>
                )}
                {settings?.instagram_url && (
                  <a
                    href={settings.instagram_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-full bg-card border border-border/50 flex items-center justify-center hover:border-primary/50 hover:bg-primary/10 transition-colors"
                    aria-label="Instagram"
                  >
                    <Instagram size={16} className="text-muted-foreground" />
                  </a>
                )}
              </div>
            </div>

            {/* Links */}
            <div className="space-y-3">
              <h4 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
                Navigation
              </h4>
              <div className="flex flex-col gap-2">
                <Link
                  href="/"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Home
                </Link>
                <Link
                  href="/subscribe"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Plans
                </Link>
                <Link
                  href="/profile"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  My Profile
                </Link>
                <Link
                  href="/guide"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  App usage guide
                </Link>
                <a
                  href="/earn-cash-on-vitu.html"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Earn with Vitu as a VJ
                </a>
              </div>
            </div>

            {/* Legal */}
            <div className="space-y-3">
              <h4 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
                Legal
              </h4>
              <div className="flex flex-col gap-2">
                <Link
                  href="/terms"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Terms & Conditions
                </Link>
                <Link
                  href="/privacy"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Privacy Policy
                </Link>
                <Link
                  href="/refund"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Refund Policy
                </Link>
                <Link
                  href="/help"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Help
                </Link>
              </div>
            </div>
          </div>

          <div className="border-t border-border/30 pt-6 flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <p className="text-xs text-muted-foreground/70 text-center sm:text-left">
                &copy; {new Date().getFullYear()} Vitu Movies. All rights
                reserved.
              </p>
            </div>
            <p className="text-xs text-muted-foreground/50">
              A Product of Vitu Systems
            </p>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid min-h-16 grid-cols-5">
          {mobileNavigation.map(({ href, label, icon: Icon }) => {
            const active = location === href || (href !== "/" && location.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 pt-1 text-[10px] font-medium transition-colors ${
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon size={18} aria-hidden="true" />
                <span className="whitespace-nowrap">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
