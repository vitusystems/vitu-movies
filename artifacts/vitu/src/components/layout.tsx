import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { AnnouncementBanner } from "@/components/announcement-banner";
import { useUser, Show } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { User, LogOut, Film, Shield } from "lucide-react";
import { useClerk } from "@clerk/react";

const ADMIN_EMAIL = "bitbyte790@gmail.com";

export function Layout({ children }: { children: ReactNode }) {
  const { user, isLoaded } = useUser();
  const [location] = useLocation();
  const { signOut } = useClerk();
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
  const isAdmin = user?.emailAddresses?.[0]?.emailAddress === ADMIN_EMAIL;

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

          <div className="flex items-center gap-3">
            <Show when="signed-out">
              <Link href="/sign-in">
                <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
                  Sign In
                </Button>
              </Link>
              <Link href="/sign-up">
                <Button size="sm" className="shadow-[0_0_12px_rgba(74,222,128,0.2)]">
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
                        {user?.firstName?.charAt(0) ?? user?.emailAddresses?.[0]?.emailAddress?.charAt(0)?.toUpperCase() ?? "U"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden sm:block text-sm font-medium max-w-[120px] truncate">
                      {user?.firstName ?? user?.emailAddresses?.[0]?.emailAddress?.split("@")[0]}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 bg-card border-border/60">
                  {isAdmin && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link href="/admin/dashboard" className="flex items-center gap-2 cursor-pointer text-primary font-semibold">
                          <Shield size={14} className="text-primary" />
                          Admin Dashboard
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="flex items-center gap-2 cursor-pointer">
                      <User size={14} />
                      My Profile
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/subscribe" className="flex items-center gap-2 cursor-pointer">
                      <Film size={14} />
                      Subscription Plans
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive cursor-pointer"
                    onClick={() => signOut({ redirectUrl: basePath || "/" })}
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

      <AnnouncementBanner />

      <main className="flex-1 flex flex-col">
        {children}
      </main>

      <footer className="border-t border-border py-8 md:py-12 mt-auto">
        <div className="container mx-auto px-4 md:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex flex-col gap-2">
            <span className="font-bold text-xl tracking-tighter text-primary uppercase">VITU</span>
            <p className="text-sm text-muted-foreground">Premium African Cinema</p>
          </div>
          <div className="flex gap-6">
            <Link href="/subscribe" className="text-sm text-muted-foreground hover:text-primary">Plans</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
