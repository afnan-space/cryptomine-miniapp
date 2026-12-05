import { useMemo } from "react";
import { getStartParam, getTelegramUser, isRunningInTelegram } from "./useTelegram";
import avatarPlaceholder from "../assets/avatar-placeholder.png";

export interface DisplayUser {
  /** Telegram user ID (or stable browser guest ID for local testing). */
  telegramId: string;
  /** Raw username without @ if available. */
  username: string | null;
  /** First name from Telegram if available. */
  firstName: string | null;
  /** Ready-to-render handle, e.g. "@durov" or a friendly fallback. */
  displayName: string;
  /** Avatar image URL (Telegram photo or local placeholder). */
  avatarUrl: string;
  /** Referral start parameter if opened via invite link. */
  startParam: string | null;
  inTelegram: boolean;
  isPremium: boolean;
}

const FALLBACK_NAME = "@guest_miner";
const BROWSER_UID_KEY = "cryptomine_browser_uid";

function getOrCreateBrowserUid(): string {
  try {
    const existing = window.localStorage.getItem(BROWSER_UID_KEY);
    if (existing) return existing;
    const generated = `guest_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(BROWSER_UID_KEY, generated);
    return generated;
  } catch {
    return "guest_miner";
  }
}

export function useTelegramUser(): DisplayUser {
  return useMemo(() => {
    const tgUser = getTelegramUser();
    const startParam = getStartParam();
    if (!tgUser) {
      return {
        telegramId: getOrCreateBrowserUid(),
        username: "guest_miner",
        firstName: "Guest Miner",
        displayName: FALLBACK_NAME,
        avatarUrl: avatarPlaceholder,
        startParam,
        inTelegram: false,
        isPremium: false,
      };
    }
    const handle = tgUser.username
      ? `@${tgUser.username}`
      : (tgUser.firstName ?? FALLBACK_NAME);
    return {
      telegramId: tgUser.id ?? getOrCreateBrowserUid(),
      username: tgUser.username,
      firstName: tgUser.firstName,
      displayName: handle,
      avatarUrl: tgUser.photoUrl ?? avatarPlaceholder,
      startParam: tgUser.startParam ?? startParam,
      inTelegram: isRunningInTelegram(),
      isPremium: Boolean(tgUser.isPremium),
    };
  }, []);
}
