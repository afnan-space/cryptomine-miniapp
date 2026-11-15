import type { DisplayUser } from "../telegram/useTelegramUser";
import { UNREAD_NOTIFICATIONS, USER_RANK } from "../config/appData";
import { IconBell } from "./icons";

/**
 * Floating profile overlay on top of the background video:
 * avatar + username + rank badge on the left, notification bell on the right.
 */
export default function ProfileBar({
  user,
  onBell,
}: {
  user: DisplayUser;
  onBell: () => void;
}) {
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
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-gold-500/40 bg-navy-950/55 px-2.5 py-1 text-xs font-bold text-gold-400 backdrop-blur-sm">
              <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden>
                <path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" />
              </svg>
              {USER_RANK}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onBell}
          className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-navy-950/55 text-slate-200 backdrop-blur-sm transition-all duration-150 hover:border-electric/60 hover:text-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/70"
          aria-label={`Notifications, ${UNREAD_NOTIFICATIONS} unread`}
        >
          <IconBell className="h-6 w-6" />
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-navy-950 bg-red-500 px-1 text-[10px] font-bold leading-none text-white shadow-[0_0_8px_rgba(239,68,68,0.8)]">
            {UNREAD_NOTIFICATIONS}
          </span>
        </button>
      </div>
    </div>
  );
}
