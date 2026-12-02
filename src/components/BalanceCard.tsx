import { MINING_DATA, formatUsdt } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";
import { IconPickaxe } from "./icons";

const DIGIT_STYLE =
  "inline-block w-[0.62em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent";
const PUNCT_STYLE =
  "inline-block w-[0.28em] text-center bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-transparent";

/** Floating glass card over the lower mining scene: live mining USDT balance + Mine Now. */
export default function BalanceCard({
  onMine,
  balanceUsdt = MINING_DATA.balanceUsdt,
  miningPerSecond = 0.00028,
}: {
  onMine: () => void;
  balanceUsdt?: number;
  miningPerSecond?: number;
}) {
  const { tr } = useLang();
  const formattedBalance = formatUsdt(balanceUsdt, 5);

  return (
    <section className="relative z-20 mx-3 mt-2">
      <div className="card-glass px-4 pb-3.5 pt-3.5">
        <div className="flex items-center justify-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse" />
          <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            {tr("Total Balance", "Общий баланс")}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-center gap-2.5">
          <img
            src={usdtLogo}
            alt="USDT"
            className="h-9 w-9 shrink-0 drop-shadow-[0_0_12px_rgba(38,161,123,0.55)]"
          />
          <span
            aria-label={formattedBalance}
            className="inline-flex shrink-0 items-baseline text-[32px] font-extrabold leading-none tracking-tight drop-shadow-[0_2px_10px_rgba(255,201,60,0.25)] select-none"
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
          <span className="shrink-0 self-end pb-1 text-sm font-black uppercase tracking-wider text-emerald-400">
            USDT
          </span>
        </div>

        <p className="mt-1.5 text-center text-[11px] font-semibold text-emerald-400/90 tabular-nums">
          {tr("Mining", "Майнинг")} +{formatUsdt(miningPerSecond, 5)} USDT/{tr("perday", "день")}
        </p>

        <button type="button" className="btn-gold mt-3" onClick={onMine}>
          <IconPickaxe className="h-5 w-5" strokeWidth={2.2} />
          {tr("Mine Now", "Майнить")}
        </button>
      </div>
    </section>
  );
}
