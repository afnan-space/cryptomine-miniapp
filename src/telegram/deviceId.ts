const DEVICE_ID_KEY = "cryptomine_device_id";
const DEVICE_COOKIE_KEY = "cm_did";

function readCookie(name: string): string | null {
  try {
    const parts = document.cookie.split(";").map((c) => c.trim());
    for (const part of parts) {
      if (part.startsWith(`${name}=`)) {
        return decodeURIComponent(part.slice(name.length + 1));
      }
    }
  } catch {
    // ignore cookie errors
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=31536000; path=/; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
}

function generateDeviceId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `dev_${crypto.randomUUID().replace(/-/g, "")}`;
    }
  } catch {
    // fallback below
  }
  return `dev_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/**
 * Returns a stable per-device identifier persisted across both localStorage and cookies.
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  let existing: string | null = null;
  try {
    existing = window.localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    existing = null;
  }
  if (!existing) {
    existing = readCookie(DEVICE_COOKIE_KEY);
  }
  const clean = existing && /^[a-zA-Z0-9_-]{8,96}$/.test(existing) ? existing : generateDeviceId();
  try {
    window.localStorage.setItem(DEVICE_ID_KEY, clean);
  } catch {
    // ignore storage errors
  }
  writeCookie(DEVICE_COOKIE_KEY, clean);
  return clean;
}
