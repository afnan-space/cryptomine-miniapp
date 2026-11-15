import actionDeposit from "../assets/action-deposit.webp";
import actionReferral from "../assets/action-referral.webp";
import actionTasks from "../assets/action-tasks.webp";
import actionWithdraw from "../assets/action-withdraw.webp";

export interface QuickAction {
  id: string;
  label: string;
  /** 3D artwork supplied for this action (transparent webp). */
  img: string;
  /** Tailwind gradient classes for the soft light pool under the icon. */
  glow: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { id: "deposit", label: "Deposit", img: actionDeposit, glow: "from-cyan-400/75" },
  { id: "withdraw", label: "Withdraw", img: actionWithdraw, glow: "from-amber-400/75" },
  { id: "tasks", label: "Tasks", img: actionTasks, glow: "from-fuchsia-400/75" },
  { id: "referral", label: "Referral", img: actionReferral, glow: "from-violet-400/75" },
];

export default function QuickActions({
  onAction,
}: {
  onAction: (id: string, label: string) => void;
}) {
  return (
    <nav className="mt-2.5 grid grid-cols-4 gap-1.5 px-3" aria-label="Quick actions">
      {QUICK_ACTIONS.map(({ id, label, img, glow }) => (
        <button
          key={id}
          type="button"
          onClick={() => onAction(id, label)}
          className="group flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 transition-colors duration-150 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/60 active:scale-95"
        >
          <span className="relative flex h-14 w-14 items-center justify-center">
            {/* soft light pool under the icon */}
            <span
              className={`animate-pulse-glow absolute bottom-0 h-3 w-12 rounded-full bg-gradient-to-t to-transparent blur-[6px] ${glow}`}
              aria-hidden
            />
            <img
              src={img}
              alt=""
              draggable={false}
              className="relative h-14 w-14 select-none object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-95"
            />
          </span>
          <span className="text-[11px] font-semibold text-slate-200 transition-colors duration-150 group-hover:text-white">
            {label}
          </span>
        </button>
      ))}
    </nav>
  );
}
