import {
  MINING_DATA,
  formatCoins,
  formatUsdt,
} from "../config/appData";
import goldCoin from "../assets/gold-coin.png";
import { IconPickaxe } from "./icons";

/** Floating glass card over the lower mining scene: balance + Mine Now. */
export default function BalanceCard({
  onMine,
  balanceCoins = MINING_DATA.balanceCoins,
}: {
  onMine: () => void;
  balanceCoins?: number;
}) {
  const usdtValue = balanceCoins * MINING_DATA.coinToUsdtRate;

  return (
    <section className="relative z-20 mx-3 mt-2">
      <div className="card-glass px-4 pb-3.5 pt-3.5">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
          Total Balance
        </p>

        <div className="mt-2 flex items-center justify-center gap-2.5">
          <img
            src={goldCoin}
            alt=""
            className="h-9 w-9 drop-shadow-[0_0_10px_rgba(255,201,60,0.45)]"
          />
          <span className="bg-gradient-to-b from-gold-300 via-gold-400 to-gold-600 bg-clip-text text-[34px] font-extrabold leading-none tracking-tight text-transparent drop-shadow-[0_2px_10px_rgba(255,201,60,0.25)]">
            {formatCoins(balanceCoins)}
          </span>
        </div>

        <p className="mt-1.5 text-center text-xs font-medium text-slate-400">
          ≈ {formatUsdt(usdtValue)} USDT
          <span className="ml-1 text-[10px] text-slate-500">(demo)</span>
        </p>

        <button type="button" className="btn-gold mt-3" onClick={onMine}>
          <IconPickaxe className="h-5 w-5" strokeWidth={2.2} />
          Mine Now
        </button>
      </div>
    </section>
  );
}
