import { useState, useEffect } from "react";
import { useCreateUser, useGetUserSubscription, getGetUserSubscriptionQueryKey } from "@workspace/api-client-react";

export type SessionUser = {
  id?: number;
  phone: string;
  name: string;
};

const SESSION_KEY = "vitu_user_session";
const ADMIN_TOKEN_KEY = "vitu_admin_token";

export function getSession(): SessionUser | null {
  const data = localStorage.getItem(SESSION_KEY);
  return data ? JSON.parse(data) : null;
}

export function setSession(user: SessionUser) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function useSession() {
  const [user, setUser] = useState<SessionUser | null>(getSession());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(!user);

  useEffect(() => {
    if (!user) {
      setIsAuthModalOpen(true);
    }
  }, [user]);

  const { data: subscription } = useGetUserSubscription(user?.id ?? 0, {
    query: {
      enabled: !!user?.id,
      queryKey: getGetUserSubscriptionQueryKey(user?.id ?? 0),
    }
  });

  const createUser = useCreateUser();

  const login = async (name: string, phone: string) => {
    try {
      const dbUser = await createUser.mutateAsync({ data: { name, phone } });
      const sessionUser = { id: dbUser.id, name: dbUser.name, phone: dbUser.phone };
      setSession(sessionUser);
      setUser(sessionUser);
      setIsAuthModalOpen(false);
    } catch (error) {
      console.error("Failed to create user", error);
      throw error;
    }
  };

  const logout = () => {
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
  };

  return {
    user,
    subscription,
    login,
    logout,
    isAuthModalOpen,
    setIsAuthModalOpen
  };
}