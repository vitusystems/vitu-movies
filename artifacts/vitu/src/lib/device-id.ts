const STORAGE_KEY = "vitu-device-id";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getOrCreateDeviceId(): string | null {
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing && UUID_PATTERN.test(existing)) return existing;

    const deviceId = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, deviceId);
    return deviceId;
  } catch {
    return null;
  }
}