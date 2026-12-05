/**
 * Telegram WebApp SDK helpers with safe browser fallbacks.
 * The SDK script is loaded in index.html; when running in a normal
 * browser (no window.Telegram) every access degrades gracefully.
 */

export interface TelegramUserData {
  id: string | null;
  username: string | null;
  firstName: string | null;
  photoUrl: string | null;
  startParam: string | null;
  isPremium: boolean;
}

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  platform?: string;
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id?: number | string;
      username?: string;
      first_name?: string;
      photo_url?: string;
      is_premium?: boolean;
    };
  };
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

/** Call once on app mount: marks the mini app ready and expands it. */
export function initTelegramWebApp(): void {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.("#0d1226");
    tg.setBackgroundColor?.("#070b1a");
  } catch {
    // Older Telegram clients may not expose all methods — safe to ignore.
  }
}

export function getTelegramUser(): TelegramUserData | null {
  const initData = window.Telegram?.WebApp?.initDataUnsafe;
  const user = initData?.user;
  const urlParams = new URLSearchParams(window.location.search);
  const startParam =
    initData?.start_param ??
    urlParams.get("tgWebAppStartParam") ??
    urlParams.get("start") ??
    null;

  if (!user) return null;
  return {
    id: user.id !== undefined && user.id !== null ? String(user.id) : null,
    username: user.username ?? null,
    firstName: user.first_name ?? null,
    photoUrl: user.photo_url ?? null,
    startParam,
    isPremium: Boolean(user.is_premium),
  };
}

export function getStartParam(): string | null {
  const initData = window.Telegram?.WebApp?.initDataUnsafe;
  const urlParams = new URLSearchParams(window.location.search);
  return (
    initData?.start_param ??
    urlParams.get("tgWebAppStartParam") ??
    urlParams.get("start") ??
    null
  );
}

export function isRunningInTelegram(): boolean {
  return Boolean(window.Telegram?.WebApp?.initDataUnsafe?.user);
}

const MOBILE_TELEGRAM_PLATFORMS = new Set(["android", "android_x", "ios"]);

/**
 * Strictly allows opening only inside Telegram mobile app (Android or iOS),
 * except when running on localhost / local LAN for local testing.
 * Blocks standard web browsers, Telegram Web (web/weba/webk), and Telegram Desktop (tdesktop/macos).
 */
export function isMobileTelegramClient(): boolean {
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.")
    ) {
      return true;
    }
  }
  const tg = window.Telegram?.WebApp;
  if (!tg) return false;
  const platform = (tg.platform ?? "").toLowerCase();
  const hasTelegramUser = Boolean(
    tg.initData && tg.initData.length > 0 && tg.initDataUnsafe?.user?.id,
  );
  const isMobilePlatform = MOBILE_TELEGRAM_PLATFORMS.has(platform);
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobileUa = /Android|iPhone|iPad|iPod/i.test(ua);
  return hasTelegramUser && isMobilePlatform && isMobileUa;
}

/** Open a Telegram link (e.g. bot/channel) inside Telegram when available. */
export function openTelegramLink(url: string): void {
  const tg = window.Telegram?.WebApp;
  if (tg?.openTelegramLink) {
    try {
      tg.openTelegramLink(url);
      return;
    } catch {
      // fall through
    }
  }
  if (tg?.openLink) {
    try {
      tg.openLink(url);
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener");
}

/** Open an external link via the Telegram client when available. */
export function openExternalLink(url: string): void {
  const tg = window.Telegram?.WebApp;
  if (tg?.openLink) {
    try {
      tg.openLink(url);
      return;
    } catch {
      // fall through to the browser fallback
    }
  }
  window.open(url, "_blank", "noopener");
}
