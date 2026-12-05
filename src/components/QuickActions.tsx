import { memo } from "react";
import actionDeposit from "../assets/action-deposit.webp";
import actionReferral from "../assets/action-referral.webp";
import actionTasks from "../assets/action-tasks.webp";
import actionWithdraw from "../assets/action-withdraw.webp";
import { useLang } from "../i18n/LanguageContext";
import { Sticker } from "../stickers/Sticker";
import { gift } from "../stickers/icons";

export interface QuickAction {
  id: string;
  label: string;
  labelRu: string;
  /** 3D artwork supplied for this action (transparent webp). */
  img: string;
  /** Tailwind gradient classes for the soft light pool under the icon. */
  glow: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { id: "deposit", label: "Deposit", labelRu: "Пополнить", img: actionDeposit, glow: "from-cyan-400/75" },
  { id: "withdraw", label: "Withdraw", labelRu: "Вывод", img: actionWithdraw, glow: "from-amber-400/75" },
  { id: "tasks", label: "Tasks", labelRu: "Задания", img: actionTasks, glow: "from-fuchsia-400/75" },
  { id: "referral", label: "Referral", labelRu: "Рефералы", img: actionReferral, glow: "from-violet-400/75" },
];

function QuickActionsInner({
  onAction,
}: {
  onAction: (id: string, label: string) => void;
}) {
  const { lang } = useLang();
  return (
    <nav className="mt-2.5 grid grid-cols-4 gap-1.5 px-3" aria-label="Quick actions">
      {QUICK_ACTIONS.map(({ id, label, labelRu, img, glow }) => {
        const displayLabel = lang === "ru" ? labelRu : label;
        return (
        <button
          key={id}
          type="button"
          onClick={() => onAction(id, displayLabel)}
          className="group flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 transition-colors duration-150 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/60 active:scale-95"
        >
          <span className="relative flex h-14 w-14 items-center justify-center">
            {/* soft light pool under the icon */}
            <span
              className={`animate-pulse-glow absolute bottom-0 h-3 w-12 rounded-full bg-gradient-to-t to-transparent blur-[6px] ${glow}`}
              aria-hidden
            />
            {id === "referral" ? (
              <div className="relative h-12 w-12 flex items-center justify-center transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-95">
                <Sticker icon={gift} className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]" />
              </div>
            ) : (
              <img
                src={img}
                alt=""
                decoding="async"
                draggable={false}
                className="relative h-14 w-14 select-none object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-95"
              />
            )}
          </span>
          <span className="text-[11px] font-semibold text-slate-200 transition-colors duration-150 group-hover:text-white">
            {displayLabel}
          </span>
        </button>
        );
      })}
    </nav>
  );
}

const QuickActions = memo(QuickActionsInner);
export default QuickActions;
