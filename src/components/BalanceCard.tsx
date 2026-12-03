import { formatUsdt } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";

const DIGIT_STYLE =
  "inline-block w-[0.58em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent transition-transform duration-75";
const PUNCT_STYLE =
  "inline-block w-[0.26em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent";

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = String(Math.floor(s / 3600)).padStart(2, "0");
  const mins = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const secs = String(s % 60).padStart(2, "0");
  return `${hrs}:${mins}:${secs}`;
}

/** Floating glass card over the lower mining scene: live 8-decimal odometer + 24h cycle Claim button. */
export default function BalanceCard({
  onMine,
  onStartMining,
  onCycleHint,
  miningStarted = false,
  cycleCompleted = false,
  cycleRemainingSec = 0,
  balanceUsdt = 0,
  dailyYieldUsd = 0.01,
  coins = 0,
}: {
  onMine: () => void;
  onStartMining?: () => void;
  onCycleHint?: (msg: string) => void;
  miningStarted?: boolean;
  cycleCompleted?: boolean;
  cycleRemainingSec?: number;
  balanceUsdt?: number;
  dailyYieldUsd?: number;
  coins?: number;
}) {
  const { tr } = useLang();
  // Display 8 decimal places (0.00000000) so the rightmost digit rolls smoothly 1..9 and carries rapidly
  const formattedBalance = formatUsdt(balanceUsdt, 8);
  const displayDaily = miningStarted ? dailyYieldUsd : 0;
  const previewStartDaily = 0.01 + coins * 0.0002;
  const countdownText = formatCountdown(cycleRemainingSec);

  return (
    <section className="relative z-20 mx-3 mt-1">
      <div className="card-glass px-4 pb-3 pt-3">
        <div className="flex items-center justify-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              !miningStarted
                ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                : cycleCompleted
                  ? "bg-gold-400 shadow-[0_0_10px_rgba(255,205,40,0.95)] animate-ping"
                  : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse"
            }`}
          />
          <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            {!miningStarted
              ? tr("Total Balance", "Общий баланс")
              : cycleCompleted
                ? tr("24h Cycle Complete • Ready to Claim", "Цикл 24ч завершён • Готово")
                : `${tr("Mining Running", "Майнинг активен")} • ${countdownText}`}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-center gap-2">
          <img
            src={usdtLogo}
            alt="USDT"
            className="h-8 w-8 shrink-0 drop-shadow-[0_0_12px_rgba(38,161,123,0.55)]"
          />
          <span
            aria-label={formattedBalance}
            className="inline-flex shrink-0 items-baseline text-[24px] sm:text-[28px] font-extrabold leading-none tracking-tight drop-shadow-[0_2px_10px_rgba(255,201,60,0.25)] select-none tabular-nums"
          >
            {formattedBalance.split("").map((ch, idx) => (
              <span
                key={`${idx}-${ch === "." || ch === "," ? "p" : "d"}`}
                className={ch === "." || ch === "," ? PUNCT_STYLE : DIGIT_STYLE}
              >
                {ch}
              </span>
            ))}
          </span>
          <span className="shrink-0 self-end pb-0.5 text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-400">
            USDT
          </span>
        </div>

        <p className="mt-1.5 text-center text-[11px] font-semibold text-emerald-400/90 tabular-nums">
          {miningStarted
            ? `${tr("Mining", "Майнинг")} +${formatUsdt(displayDaily, 3)} USDT / 24h`
            : `${tr("Mining", "Майнинг")} +${formatUsdt(previewStartDaily, 3)}$ / ${tr("Day • Free 20-Day Plan", "день • План на 20 дней")}`}
        </p>

        {!miningStarted ? (
          <button
            type="button"
            className="btn-gold mt-2.5"
            onClick={() => onStartMining?.()}
          >
            Start Mining
          </button>
        ) : cycleCompleted ? (
          <button type="button" className="btn-gold mt-2.5" onClick={onMine}>
            {tr("Claim", "Забрать")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              onCycleHint?.(
                tr(
                  `Mining running — Claim unlocks in ${countdownText}`,
                  `Майнинг идёт — Claim откроется через ${countdownText}`,
                ),
              )
            }
            className="mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-5 text-sm font-extrabold tracking-wide text-emerald-300 shadow-[0_6px_18px_rgba(16,185,129,0.18)] transition active:scale-[0.98] cursor-pointer tabular-nums"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            <span>
              {tr("Claim in", "Сбор через")} {countdownText}
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
