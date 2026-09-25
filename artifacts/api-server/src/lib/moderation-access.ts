export type UserModerationStatus = "active" | "warned" | "suspended" | "banned";

export function isUserAccessRestricted(status: string): status is "suspended" | "banned" {
  return status === "suspended" || status === "banned";
}

export function canAccessWhileRestricted(method: string, path: string): boolean {
  return (method === "GET" && path === "/users/me")
    || (method === "POST" && path === "/users/me/devices/current/logout");
}