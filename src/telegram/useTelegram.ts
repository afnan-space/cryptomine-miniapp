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
}

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id?: number | string;
      username?: string;
      first_name?: string;
      photo_url?: string;
    };
  };
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string) => void;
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
