import type { DisplayUser } from "../telegram/useTelegramUser";
import { UNREAD_NOTIFICATIONS, USER_RANK } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import { IconBell } from "./icons";

/**
 * Floating profile overlay on top of the background video:
 * avatar + username + rank badge on the left, notification bell on the right.
 */
export default function ProfileBar({
  user,
  onBell,
  rank = "bronze",
  unreadCount = UNREAD_NOTIFICATIONS,
}: {
  user: DisplayUser;
  onBell: () => void;
  rank?: "bronze" | "silver";
  unreadCount?: number;
}) {
  const { lang, toggleLang, tr } = useLang();
  const isSilver = rank === "silver";
  return (
    <div
      className="absolute inset-x-0 top-0 z-20 pb-6 bg-gradient-to-b from-navy-950/70 via-navy-950/30 to-transparent pt-[calc(env(safe-area-inset-top,0px)+1.5rem)]"
    >
      <div className="flex items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={user.avatarUrl}
            alt="Your avatar"
            className="h-13 w-13 shrink-0 rounded-full border-2 border-electric/50 object-cover shadow-[0_0_14px_rgba(77,141,255,0.45)]"
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.8)]">
              {user.displayName}
            </p>
            <span
              className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide text-white ${
                isSilver
                  ? "bg-gradient-to-b from-[#E2E8F0] via-[#94A3B8] to-[#475569] shadow-[inset_0_2px_4px_rgba(255,255,255,0.85),inset_0_-3px_5px_rgba(30,41,59,0.55),0_4px_12px_rgba(0,0,0,0.35)]"
                  : "bg-gradient-to-b from-[#FFE566] via-[#FFC524] to-[#E59200] shadow-[inset_0_2px_4px_rgba(255,255,255,0.75),inset_0_-3px_5px_rgba(180,83,9,0.5),0_4px_12px_rgba(0,0,0,0.35)]"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className={`h-3.5 w-3.5 shrink-0 ${
                  isSilver
                    ? "drop-shadow-[0_1px_1px_rgba(15,23,42,0.55)]"
                    : "drop-shadow-[0_1px_1px_rgba(161,98,7,0.45)]"
                }`}
                fill="currentColor"
                aria-hidden
              >
                <path d="M3 16.5L5 7l4.5 4.5L12 6l2.5 5.5L19 7l2 9.5H3zm0 2.5h18v2H3v-2z" />
              </svg>
              <span
                className={
                  isSilver
                    ? "drop-shadow-[0_1px_1px_rgba(15,23,42,0.55)]"
                    : "drop-shadow-[0_1px_1px_rgba(161,98,7,0.45)]"
                }
              >
                {isSilver ? tr("Silver Member", "Серебряный") : tr(USER_RANK, "Бронзовый")}
              </span>
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "ru" ? "Switch to English" : "Переключить на русский"}
            className="inline-flex h-10 min-w-[78px] items-center justify-center rounded-2xl bg-gradient-to-b from-[#5ad5ff] via-[#1cb0f6] to-[#1499dc] px-3.5 text-xs font-extrabold tracking-wide text-white shadow-[inset_0_3px_6px_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(14,122,184,0.5),0_4px_12px_rgba(0,0,0,0.35)] transition-all duration-150 hover:brightness-105 active:scale-95 cursor-pointer"
          >
            <span className="drop-shadow-[0_1px_1px_rgba(14,122,184,0.45)]">
              {lang === "ru" ? "English" : "Русский"}
            </span>
          </button>

          <button
            type="button"
            onClick={onBell}
            className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-navy-950/55 text-slate-200 backdrop-blur-sm transition-all duration-150 hover:border-electric/60 hover:text-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/70 cursor-pointer"
            aria-label={`Notifications, ${unreadCount} unread`}
          >
            <IconBell className="h-6 w-6" />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-navy-950 bg-red-500 px-1 text-[10px] font-bold leading-none text-white shadow-[0_0_8px_rgba(239,68,68,0.8)]">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
