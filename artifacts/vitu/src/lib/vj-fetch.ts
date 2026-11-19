const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const VJ_TOKEN_KEY = "vitu_vj_token";

export function getVjToken(): string | null {
  try { return localStorage.getItem(VJ_TOKEN_KEY); } catch { return null; }
}
export function setVjToken(token: string): void {
  try { localStorage.setItem(VJ_TOKEN_KEY, token); } catch {}
}
export function clearVjToken(): void {
  try { localStorage.removeItem(VJ_TOKEN_KEY); } catch {}
}

export async function vjFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  const token = getVjToken();
  const headers = new Headers(opts.headers);
  if (token) headers.set("x-vj-token", token);
  if (opts.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${basePath}${path}`, { ...opts, headers });
}

export async function vjJson<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await vjFetch(path, opts);
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const msg = data?.error || data?.message || res.statusText || "Request failed";
    throw new Error(msg);
  }
  return data as T;
}

export async function adminJson<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers = new Headers(opts.headers);
  try {
    const tok = localStorage.getItem("vitu_admin_token");
    if (tok) headers.set("x-admin-token", tok);
  } catch {}
  if (opts.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const res = await fetch(`${basePath}${path}`, { ...opts, headers, cache: opts.cache ?? "no-store" });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const msg = data?.error || data?.message || res.statusText || "Request failed";
    throw new Error(msg);
  }
  return data as T;
}
