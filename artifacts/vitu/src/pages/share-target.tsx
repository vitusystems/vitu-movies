import { useEffect } from "react";
import { useLocation } from "wouter";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(pathname: string) {
  return basePath && pathname.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length) || "/"
    : pathname;
}

export default function ShareTarget() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const title = params.get("title")?.trim() ?? "";
    const text = params.get("text")?.trim() ?? "";
    const suppliedUrl = params.get("url")?.trim() ?? "";
    const textUrl = text.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? "";
    const sharedUrl = (suppliedUrl || textUrl).replace(/[),.!?;:]+$/, "");

    if (sharedUrl) {
      try {
        const target = new URL(sharedUrl);
        const targetPath = stripBase(target.pathname);
        if (
          target.origin === window.location.origin
          && /^\/(?:movie|m)\/[^/]+\/?$/.test(targetPath)
        ) {
          setLocation(`${targetPath}${target.search}${target.hash}`);
          return;
        }
      } catch {
        // Invalid shared URLs fall through to the text-search behavior.
      }
    }

    const searchText = title || text.replace(/https?:\/\/[^\s<>"']+/gi, "").trim();
    setLocation(searchText ? `/?q=${encodeURIComponent(searchText)}` : "/");
  }, [setLocation]);

  return (
    <main className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
      <p role="status">Opening shared content…</p>
    </main>
  );
}