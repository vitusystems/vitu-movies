import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface LocalUser {
  id: number;
  phone: string;
  name: string;
}

interface UserContextValue {
  user: LocalUser | null;
  loading: boolean;
  setUser: (u: LocalUser | null) => Promise<void>;
}

const UserContext = createContext<UserContextValue | null>(null);
const STORAGE_KEY = "vitu.user";

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<LocalUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try { setUserState(JSON.parse(raw)); } catch { /* ignore */ }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const setUser = useCallback(async (u: LocalUser | null) => {
    setUserState(u);
    if (u) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    else await AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <UserContext.Provider value={{ user, loading, setUser }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be used within UserProvider");
  return ctx;
}
