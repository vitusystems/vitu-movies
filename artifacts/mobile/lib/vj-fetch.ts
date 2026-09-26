import AsyncStorage from "@react-native-async-storage/async-storage";
import type { VjAnalytics as ApiVjAnalytics, VjEarnings as ApiVjEarnings } from "@workspace/api-client-react";

export type VjAnalytics = ApiVjAnalytics;
export type VjEarnings = ApiVjEarnings;

const VJ_TOKEN_KEY = "vitu.vj.token";
const baseUrl = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
  : "";

let cachedToken: string | null = null;

export async function getVjToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  const t = await AsyncStorage.getItem(VJ_TOKEN_KEY);
  cachedToken = t;
  return t;
}

export async function setVjToken(token: string | null): Promise<void> {
  cachedToken = token;
  if (token) await AsyncStorage.setItem(VJ_TOKEN_KEY, token);
  else await AsyncStorage.removeItem(VJ_TOKEN_KEY);
}

export async function vjFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  const token = await getVjToken();
  const headers = new Headers(opts.headers);
  if (token) headers.set("x-vj-token", token);
  if (opts.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${baseUrl}${path}`, { ...opts, headers });
}

export async function vjJson<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await vjFetch(path, opts);
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    const msg = (data as { error?: string; message?: string })?.error
      ?? (data as { error?: string; message?: string })?.message
      ?? res.statusText
      ?? "Request failed";
    throw new Error(msg);
  }
  return data as T;
}

export interface SubAdminProfile {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface VjMovie {
  id: number;
  title: string;
  imageUrl: string;
  genre: string;
  year: number;
  isFree: boolean;
  viewCount: number;
  watchHours: number;
  earningsUgx: number;
  createdAt: string;
}

export interface VjWithdrawal {
  id: number;
  amountUgx: number;
  status: "pending" | "approved" | "rejected" | "paid";
  payoutMethod: string;
  payoutDetails: string;
  notes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}
