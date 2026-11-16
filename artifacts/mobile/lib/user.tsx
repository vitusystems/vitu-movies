import { useUser as useClerkUser, useAuth } from "@clerk/expo";
import React, { createContext, useContext, useEffect, useState } from "react";
import { customFetch } from "@workspace/api-client-react";

export interface LocalUser {
  id: number;
  phone: string | null;
  name: string;
  email: string | null;
  moderationStatus: "active" | "warned" | "suspended" | "banned";
  moderationReason: string | null;
  moderationUpdatedAt: string | null;
  requiresAndroidAppInstall: boolean;
  canEnforceModeration: boolean;
}

interface UserContextValue {
  user: LocalUser | null;
  loading: boolean;
}

const UserContext = createContext<UserContextValue | null>(null);
export const AuthTokenReadyContext = createContext(false);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<LocalUser | null>(null);
  const [loading, setLoading] = useState(true);
  const authTokenReady = useContext(AuthTokenReadyContext);
  const { isLoaded, isSignedIn } = useAuth();
  const { user: clerkUser } = useClerkUser();

  useEffect(() => {
    let cancelled = false;

    async function syncUser() {
      if (!isLoaded || !authTokenReady) return;
      if (!isSignedIn || !clerkUser) {
        if (!cancelled) {
          setUserState(null);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        let synced = await customFetch<LocalUser>("/api/users/me");
        if (synced.requiresAndroidAppInstall) {
          synced = await customFetch<LocalUser>("/api/users/me/app-install/verify", {
            method: "POST",
          });
        }
        const email = clerkUser.primaryEmailAddress?.emailAddress ?? null;
        const name =
          clerkUser.fullName?.trim() ||
          [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim() ||
          email?.split("@")[0] ||
          "Vitu User";
        let profile = synced;
        try {
          profile = await customFetch<LocalUser>("/api/users/me", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, email }),
          });
        } catch (error) {
          // Keep the signed-in identity available so a removed device can reach
          // the profile screen and sign out cleanly.
          console.warn("Could not refresh Vitu profile data:", error);
        }
        if (!cancelled) setUserState(profile ?? synced);
      } catch (error) {
        console.error("Failed to sync Clerk user with Vitu:", error);
        if (!cancelled) setUserState(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void syncUser();
    return () => {
      cancelled = true;
    };
  }, [authTokenReady, clerkUser, isLoaded, isSignedIn]);

  return (
    <UserContext.Provider value={{ user, loading }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be used within UserProvider");
  return ctx;
}
