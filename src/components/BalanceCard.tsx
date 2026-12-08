import { memo, useEffect, useState } from "react";
import { formatUsdt } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";

const DIGIT_STYLE =
  "inline-block w-[0.58em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent";
const PUNCT_STYLE =
  "inline-block w-[0.26em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent";

const MIN_CLAIM_USDT = 0.01;

/**
 * Floating glass card over the lower mining scene: self-contained live 8-decimal
 * odometer + Start / Claim button so parent HomePage never re-renders on counter ticks.
 */
function BalanceCardInner({
  onMine,
  onStartMining,
  onCycleHint,
  miningStarted = false,
  balanceUsdt = 0,
  syncedAtMs = 0,
  cycleEndsAt = null,
  dailyYieldUsd = 0.01,
  coins = 0,
}: {
  onMine: () => void;
  onStartMining?: () => void;
  onCycleHint?: (msg: string) => void;
  miningStarted?: boolean;
  balanceUsdt?: number;
  syncedAtMs?: number;
  cycleEndsAt?: string | null;
  dailyYieldUsd?: number;
  coins?: number;
}) {
  const { tr } = useLang();
  const [liveBalance, setLiveBalance] = useState(balanceUsdt);

  useEffect(() => {
    setLiveBalance(balanceUsdt);
    if (!miningStarted || dailyYieldUsd <= 0) return;

    const ratePerSec = dailyYieldUsd / 86400;
    const anchorMs = syncedAtMs > 0 ? syncedAtMs : Date.now();
    const endMs = cycleEndsAt ? new Date(cycleEndsAt).getTime() : null;
    const minTargetMs =
      dailyYieldUsd > balanceUsdt && ratePerSec > 0
        ? anchorMs + ((dailyYieldUsd - balanceUsdt) / ratePerSec) * 1000
        : anchorMs;
    const targetEndMs = endMs ? Math.max(endMs, minTargetMs) : null;

    const updateTick = () => {
      const nowMs = Date.now();
      const effectiveNow = targetEndMs ? Math.min(nowMs, targetEndMs) : nowMs;
      const elapsedSec = Math.max(0, (effectiveNow - anchorMs) / 1000);
      let nextVal = balanceUsdt + elapsedSec * ratePerSec;
      if (targetEndMs && nowMs >= targetEndMs && nextVal < dailyYieldUsd) {
        nextVal = dailyYieldUsd;
      }
      setLiveBalance(Math.round(nextVal * 100000000) / 100000000);
    };

    updateTick();
    const timer = window.setInterval(updateTick, 100);
    return () => window.clearInterval(timer);
  }, [miningStarted, balanceUsdt, syncedAtMs, cycleEndsAt, dailyYieldUsd]);

  const formattedBalance = formatUsdt(liveBalance, 8);
  const displayDaily = miningStarted ? dailyYieldUsd : 0;
  const previewStartDaily = 0.01 + coins * 0.00005;
  const canClaim = liveBalance >= MIN_CLAIM_USDT - 1e-8;

  return (
    <section className="relative z-20 mx-3 mt-1">
      <div className="card-glass px-4 pb-3 pt-3">
        <div className="flex items-center justify-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              miningStarted
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse"
                : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
            }`}
          />
          <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            {tr("Total Balance", "Общий баланс")}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-center gap-2">
          <img
            src={usdtLogo}
            alt="USDT"
            decoding="async"
            className="h-8 w-8 shrink-0 drop-shadow-[0_0_12px_rgba(38,161,123,0.55)]"
          />
          <span
            aria-label={formattedBalance}
            className="inline-flex shrink-0 items-baseline text-[24px] sm:text-[28px] font-extrabold leading-none tracking-tight select-none tabular-nums"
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
            ? `${tr("Mining", "Майнинг")} +${formatUsdt(displayDaily, 4)} USDT/${tr("day", "день")}`
            : `${tr("Mining", "Майнинг")} +${formatUsdt(previewStartDaily, 4)}$ / ${tr("Day • Free 20-Day Plan", "день • План на 20 дней")}`}
        </p>

        {!miningStarted ? (
          <button
            type="button"
            className="btn-gold mt-2.5"
            onClick={() => onStartMining?.()}
          >
            Start Mining
          </button>
        ) : (
          <button
            type="button"
            className="btn-gold mt-2.5"
            onClick={() => {
              if (canClaim) {
                onMine();
              } else {
                onCycleHint?.("Claim minimum 0.01$");
              }
            }}
          >
            {canClaim ? tr("Claim", "Забрать") : "Claim minimum 0.01$"}
          </button>
        )}
      </div>
    </section>
  );
}

const BalanceCard = memo(BalanceCardInner);
export default BalanceCard;
