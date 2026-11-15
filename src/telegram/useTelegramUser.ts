import { useMemo } from "react";
import { getTelegramUser, isRunningInTelegram } from "./useTelegram";
import avatarPlaceholder from "../assets/avatar-placeholder.png";

export interface DisplayUser {
  /** Ready-to-render handle, e.g. "@durov" or a friendly fallback. */
  displayName: string;
  /** Avatar image URL (Telegram photo or local placeholder). */
  avatarUrl: string;
  inTelegram: boolean;
}

const FALLBACK_NAME = "@guest_miner";

export function useTelegramUser(): DisplayUser {
  return useMemo(() => {
    const tgUser = getTelegramUser();
    if (!tgUser) {
      return { displayName: FALLBACK_NAME, avatarUrl: avatarPlaceholder, inTelegram: false };
    }
    const handle = tgUser.username
      ? `@${tgUser.username}`
      : (tgUser.firstName ?? FALLBACK_NAME);
    return {
      displayName: handle,
      avatarUrl: tgUser.photoUrl ?? avatarPlaceholder,
      inTelegram: isRunningInTelegram(),
    };
  }, []);
}
