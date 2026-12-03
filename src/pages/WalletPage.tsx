import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconDeposit,
  IconPickaxe,
  IconReferral,
  IconWallet,
  IconWithdraw,
} from "../components/icons";
import { MINING_DATA, formatUsdt } from "../config/appData";
import { checkRelayDepositStatus, fetchRelayDepositAddress } from "../config/relayApi";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";
import tonLogo from "../assets/ton-logo.png";
import bnbLogo from "../assets/bnb-logo.png";

interface HistoryItem {
  id: string;
  type: "deposit" | "withdraw" | "referral" | "mining";
  title: string;
  amountUsdt: number;
  date: string;
  status: "Completed" | "Pending";
}

interface CoinOption {
  id: "usdt" | "ton" | "bnb";
  symbol: string;
  name: string;
  network: string;
  address: string;
  logo: string;
  minWithdraw: number;
}

const SUPPORTED_COINS: CoinOption[] = [
  {
    id: "usdt",
    symbol: "USDT",
    name: "Tether",
    network: "BEP20",
    address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    logo: usdtLogo,
    minWithdraw: 0.1,
  },
  {
    id: "ton",
    symbol: "TON",
    name: "Toncoin",
    network: "TON Network",
    address: "EQC28kFqE_8z7X0K9_Yn94jXw7PqQ8mL4rTvZ1AbC8dEfGh",
    logo: tonLogo,
    minWithdraw: 3,
  },
  {
    id: "bnb",
    symbol: "BNB",
    name: "BNB Smart Chain",
    network: "BEP20",
    address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    logo: bnbLogo,
    minWithdraw: 3,
  },
];

const INITIAL_HISTORY: HistoryItem[] = [
  {
    id: "h-1",
    type: "deposit",
    title: "USDT Deposit",
    amountUsdt: 25.0,
    date: "Today, 2:15 PM",
    status: "Completed",
  },
  {
    id: "h-2",
    type: "referral",
    title: "Referral Bonus",
    amountUsdt: 5.0,
    date: "Today, 11:40 AM",
    status: "Completed",
  },
  {
    id: "h-3",
    type: "withdraw",
    title: "USDT Withdraw",
    amountUsdt: 10.0,
    date: "Yesterday",
    status: "Completed",
  },
  {
    id: "h-4",
    type: "referral",
    title: "8% Deposit Commission",
    amountUsdt: 1.85,
    date: "2 days ago",
    status: "Completed",
  },
];

const TURNSTILE_SITEKEY = "0x4AAAAAAEb2dceWS4s_7C2G";

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      action?: string;
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface WalletPageProps {
  onBack: () => void;
  balanceUsdt?: number;
  depositBalanceUsdt?: number;
  subView?: "deposit" | "withdraw" | null;
  onSubViewChange?: (view: "deposit" | "withdraw" | null) => void;
  onUpdateBalance?: (newUsdt: number) => void;
  onAddDepositBalance?: (amount: number) => void;
  onNotify?: (msg: string) => void;
}

export default function WalletPage({
  onBack,
  balanceUsdt = MINING_DATA.balanceUsdt,
  depositBalanceUsdt = 0,
  subView = null,
  onSubViewChange,
  onUpdateBalance,
  onAddDepositBalance,
  onNotify,
}: WalletPageProps) {
  const { tr } = useLang();
  const [history, setHistory] = useState<HistoryItem[]>(INITIAL_HISTORY);
  const [totalWithdrawn, setTotalWithdrawn] = useState<number>(10.0);
  const [sheetStep, setSheetStep] = useState<1 | 2>(1);
  const [sheetPhase, setSheetPhase] = useState<"up" | "down">("up");
  const [selectedCoinId, setSelectedCoinId] = useState<CoinOption["id"]>("usdt");
  const selectedCoin =
    SUPPORTED_COINS.find((coin) => coin.id === selectedCoinId) ?? SUPPORTED_COINS[0];
  const [copied, setCopied] = useState(false);
  const [depositAddress, setDepositAddress] = useState<string>("");
  const [depositQrUrl, setDepositQrUrl] = useState<string>("");
  const [depositCheckEndpoint, setDepositCheckEndpoint] = useState<string>("");
  const [depositQuotedUsd, setDepositQuotedUsd] = useState<number>(3);
  const [depositStatus, setDepositStatus] = useState<"waiting" | "pending" | "success">("waiting");
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositRetryKey, setDepositRetryKey] = useState(0);
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  // Fetch live Relay.link deposit address & generate real QR code on Deposit Step 2
  useEffect(() => {
    if (subView !== "deposit" || sheetStep !== 2) {
      return;
    }

    const controller = new AbortController();
    setDepositLoading(true);
    setDepositError(null);
    setDepositAddress("");
    setDepositQrUrl("");
    setDepositCheckEndpoint("");
    setDepositStatus("waiting");

    fetchRelayDepositAddress(selectedCoin.id, controller.signal)
      .then(async ({ depositAddress: addr, checkEndpoint, quotedAmountUsd }) => {
        if (controller.signal.aborted) return;
        const qr = await QRCode.toDataURL(addr, {
          width: 240,
          margin: 1,
          color: { dark: "#0f172a", light: "#f8fafc" },
        });
        if (controller.signal.aborted) return;
        setDepositAddress(addr);
        setDepositQrUrl(qr);
        setDepositCheckEndpoint(checkEndpoint ?? "");
        setDepositQuotedUsd(quotedAmountUsd);
        setDepositLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setDepositError(err instanceof Error ? err.message : "Failed to load deposit address");
        setDepositLoading(false);
      });

    return () => controller.abort();
  }, [subView, sheetStep, selectedCoin.id, depositRetryKey]);

  // Poll Relay.link status; when credited ("success"), auto-close sheet & add balance
  useEffect(() => {
    if (subView !== "deposit" || sheetStep !== 2 || !depositCheckEndpoint) {
      return;
    }

    let cancelled = false;
    let credited = false;
    const controller = new AbortController();

    const pollStatus = async () => {
      if (cancelled || credited) return;
      try {
        const res = await checkRelayDepositStatus(depositCheckEndpoint, controller.signal);
        if (cancelled || credited) return;

        if (res.status === "pending" || res.status === "submitted") {
          setDepositStatus("pending");
        } else if (res.status === "success") {
          credited = true;
          setDepositStatus("success");
          const amountToAdd =
            Math.round((res.amountUsd ?? depositQuotedUsd) * 100000) / 100000;

          onAddDepositBalance?.(amountToAdd);
          setHistory((prev) => [
            {
              id: `h-${Date.now()}`,
              type: "deposit",
              title: `${selectedCoin.symbol} (${selectedCoin.network}) Deposit`,
              amountUsdt: amountToAdd,
              date: "Just now",
              status: "Completed",
            },
            ...prev,
          ]);
          onNotify?.(`Deposit of +${amountToAdd.toFixed(2)} USDT credited!`);
          closeSheet();
        }
      } catch {
        // Ignore transient polling errors and retry on next interval
      }
    };

    const intervalId = window.setInterval(pollStatus, 4000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [subView, sheetStep, depositCheckEndpoint, depositQuotedUsd, selectedCoin.symbol, selectedCoin.network]);

  // Explicitly render Cloudflare Turnstile widget on the Withdraw Step 2 sheet
  useEffect(() => {
    if (subView !== "withdraw" || sheetStep !== 2) {
      setTurnstileToken(null);
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;

    const mountWidget = () => {
      if (cancelled || !turnstileRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {}
        widgetIdRef.current = null;
      }
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITEKEY,
        theme: "light",
        action: "withdraw",
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(null),
        "error-callback": () => setTurnstileToken(null),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      pollTimer = window.setInterval(() => {
        if (window.turnstile) {
          if (pollTimer) window.clearInterval(pollTimer);
          mountWidget();
        }
      }, 150);
    }

    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [subView, sheetStep]);

  const currentUsdt = balanceUsdt;

  const openSheet = (mode: "deposit" | "withdraw") => {
    setSheetStep(1);
    setSheetPhase("up");
    onSubViewChange?.(mode);
  };

  const closeSheet = () => {
    setSheetPhase("down");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      onSubViewChange?.(null);
      setSheetStep(1);
      setSheetPhase("up");
    }, 220);
  };

  const transitionToStep = (nextStep: 1 | 2) => {
    setSheetPhase("down");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setSheetStep(nextStep);
      setSheetPhase("up");
    }, 220);
  };

  const handleCopyAddress = async () => {
    if (!depositAddress) return;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(depositAddress);
      }
      setCopied(true);
      onNotify?.(`${selectedCoin.symbol} address copied!`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = currentUsdt;
    if (amount < selectedCoin.minWithdraw) {
      onNotify?.(`Minimum withdrawal for ${selectedCoin.symbol} is ${selectedCoin.minWithdraw}$`);
      return;
    }
    if (!withdrawAddress.trim()) {
      onNotify?.(`Enter a ${selectedCoin.symbol} (${selectedCoin.network}) address`);
      return;
    }
    if (!turnstileToken) {
      onNotify?.("Please complete the Cloudflare Turnstile check");
      return;
    }

    onUpdateBalance?.(0);
    setTotalWithdrawn((prev) => Math.round((prev + amount) * 100) / 100);
    setHistory((prev) => [
      {
        id: `h-${Date.now()}`,
        type: "withdraw",
        title: `${selectedCoin.symbol} (${selectedCoin.network}) Withdraw`,
        amountUsdt: amount,
        date: "Just now",
        status: "Pending",
      },
      ...prev,
    ]);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {}
    }
    setTurnstileToken(null);
    setWithdrawAddress("");
    closeSheet();
    onNotify?.(`Withdrawal of ${amount.toFixed(2)} USDT submitted!`);
  };

  return (
    <div className="flex flex-col gap-3.5 px-3 pb-8 select-none">
      {/* Top iOS Header */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/12 text-white shadow-md backdrop-blur-xl transition-transform active:scale-95 hover:bg-white/20 cursor-pointer"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <div className="text-center">
          <h2 className="text-lg font-bold tracking-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
            {tr("Wallet", "Кошелёк")}
          </h2>
          <span className="flex items-center justify-center gap-1 text-[10px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {tr("TON Network", "Сеть TON")}
          </span>
        </div>

        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/12 text-gold-300 shadow-md backdrop-blur-xl">
          <IconWallet className="h-5 w-5" />
        </div>
      </div>

      {/* Total Net Balance Card (iPhone Frosted Glass) */}
      <div className="relative overflow-hidden rounded-[28px] bg-white/12 p-5 shadow-[0_20px_44px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
        <div
          aria-hidden
          className="pointer-events-none z-0 absolute -right-8 -top-8 h-36 w-36 rounded-full bg-emerald-400/20 blur-3xl"
        />

        {/* Soft translucent white curved shape clipped inside card, sitting behind Staked in Miners */}
        <svg
          aria-hidden
          viewBox="0 0 400 220"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          <defs>
            <linearGradient id="wallet-card-wave" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.04)" />
            </linearGradient>
          </defs>
          <path
            d="M278 0 C274 72, 304 132, 400 186 L400 0 Z"
            fill="url(#wallet-card-wave)"
          />
        </svg>

        <div className="relative z-10 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">
            {tr("Total Net Balance", "Общий баланс")}
          </span>
          <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
            {tr("Synced", "Синхронизировано")}
          </span>
        </div>

        <div className="relative z-10 mt-2.5 flex items-center gap-2.5">
          <img
            src={usdtLogo}
            alt="USDT"
            className="h-8 w-8 shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
          />
          <span className="tabular-nums text-[32px] font-bold leading-none tracking-tight text-white">
            {formatUsdt(currentUsdt, 5)}
          </span>
          <span className="self-end pb-0.5 text-xs font-bold text-white/75">USDT</span>
        </div>

        <div className="relative z-10 mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[#101830] p-3 shadow-sm">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
              {tr("Available to Withdraw", "Доступно к выводу")}
            </span>
            <p className="mt-0.5 tabular-nums text-sm font-bold text-emerald-300">
              ${formatUsdt(currentUsdt, currentUsdt === 0 ? 2 : 5)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#101830] p-3 shadow-sm">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
              {tr("Deposit Balance", "Баланс депозита")}
            </span>
            <p className="mt-0.5 tabular-nums text-sm font-bold text-sky-300">
              {formatUsdt(depositBalanceUsdt, depositBalanceUsdt === 0 ? 2 : 5)} USDT
            </p>
          </div>
        </div>
      </div>

      {/* Top Action Buttons: 1. Deposit (Green 3D), 2. Withdraw (Purple 3D) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => openSheet("deposit")}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#65ff98] via-[#22eb6d] to-[#0fc452] py-3 px-4 text-sm font-extrabold text-[#041f0e] shadow-[inset_0_2px_4px_rgba(255,255,255,0.65),inset_0_-3px_6px_rgba(6,95,40,0.45),0_6px_18px_rgba(34,235,109,0.28)] transition-all duration-150 hover:brightness-105 active:scale-[0.97] cursor-pointer"
        >
          <IconDeposit className="h-4.5 w-4.5" strokeWidth={2.5} />
          <span>{tr("Deposit", "Пополнить")}</span>
        </button>

        <button
          type="button"
          onClick={() => openSheet("withdraw")}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#a78bfa] via-[#7c3aed] to-[#5b21b6] py-3 px-4 text-sm font-extrabold text-white shadow-[inset_0_2px_4px_rgba(255,255,255,0.48),inset_0_-3px_6px_rgba(46,16,101,0.55),0_6px_18px_rgba(124,58,237,0.32)] transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
        >
          <IconWithdraw className="h-4.5 w-4.5" strokeWidth={2.5} />
          <span>{tr("Withdraw", "Вывод")}</span>
        </button>
      </div>

      {/* 2 Glowing Neon-Bordered Stat Cards: Coin Balance (Gold) & Withdraw Total (Violet) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="relative flex items-center gap-2.5 overflow-hidden rounded-2xl border border-amber-400/80 bg-[#080d21]/90 p-3 shadow-[0_0_18px_rgba(251,191,36,0.22),inset_0_0_12px_rgba(251,191,36,0.08)] backdrop-blur-xl">
          {/* 3D Gold Coin Stack Illustration */}
          <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 drop-shadow-[0_4px_8px_rgba(245,158,11,0.4)]" aria-hidden>
            <defs>
              <linearGradient id="coinGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
            </defs>
            <ellipse cx="17" cy="36" rx="10" ry="4" fill="#b45309" />
            <ellipse cx="17" cy="34" rx="10" ry="4" fill="url(#coinGold)" />
            <ellipse cx="17" cy="30" rx="10" ry="4" fill="#b45309" />
            <ellipse cx="17" cy="28" rx="10" ry="4" fill="url(#coinGold)" />
            <ellipse cx="17" cy="24" rx="10" ry="4" fill="#b45309" />
            <ellipse cx="17" cy="22" rx="10" ry="4" fill="url(#coinGold)" />
            <ellipse cx="31" cy="36" rx="9" ry="3.8" fill="#b45309" />
            <ellipse cx="31" cy="34" rx="9" ry="3.8" fill="url(#coinGold)" />
            <ellipse cx="31" cy="30" rx="9" ry="3.8" fill="#b45309" />
            <ellipse cx="31" cy="28" rx="9" ry="3.8" fill="url(#coinGold)" />
            <ellipse cx="24" cy="18" rx="10" ry="4" fill="#b45309" />
            <ellipse cx="24" cy="16" rx="10" ry="4" fill="#fde047" />
          </svg>
          <div className="min-w-0">
            <span className="block truncate text-[11px] font-medium text-slate-300">
              {tr("Coin Balance", "Баланс монет")}
            </span>
            <p className="mt-0.5 tabular-nums text-lg font-extrabold leading-tight text-white">
              252
            </p>
            <span className="text-[11px] font-bold text-amber-300">= 0.02%</span>
          </div>
        </div>

        <div className="relative flex items-center gap-2.5 overflow-hidden rounded-2xl border border-violet-400/80 bg-[#080d21]/90 p-3 shadow-[0_0_18px_rgba(139,92,246,0.24),inset_0_0_12px_rgba(139,92,246,0.1)] backdrop-blur-xl">
          {/* 3D Crystal Cluster Illustration */}
          <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 drop-shadow-[0_4px_10px_rgba(139,92,246,0.55)]" aria-hidden>
            <defs>
              <linearGradient id="crys1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#67e8f9" />
                <stop offset="50%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#4c1d95" />
              </linearGradient>
              <linearGradient id="crys2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f0abfc" />
                <stop offset="100%" stopColor="#6d28d9" />
              </linearGradient>
            </defs>
            <polygon points="24,4 32,18 28,40 20,40 16,18" fill="url(#crys1)" />
            <polygon points="24,4 28,18 24,40 20,18" fill="url(#crys2)" opacity="0.85" />
            <polygon points="12,18 18,26 16,40 9,36" fill="#38bdf8" opacity="0.9" />
            <polygon points="36,16 40,34 32,40 30,24" fill="#a855f7" opacity="0.9" />
          </svg>
          <div className="min-w-0">
            <span className="block truncate text-[11px] font-medium text-slate-300">
              {tr("Withdraw Total", "Всего выведено")}
            </span>
            <p className="mt-0.5 tabular-nums text-lg font-extrabold leading-tight text-white">
              {totalWithdrawn.toFixed(2)}
            </p>
            <span className="text-[11px] font-bold text-violet-300">USDT</span>
          </div>
        </div>
      </div>

      {/* Fund History Card (Glowing Blue Border + Top Cyan Flare + Header Row) */}
      <div className="relative overflow-hidden rounded-2xl border border-sky-400/55 bg-[#070c1f]/90 shadow-[0_0_24px_rgba(56,189,248,0.18)] backdrop-blur-2xl">
        {/* Top center cyan light flare */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-12 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-300 to-transparent"
        />

        {/* Card Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-500/20 text-sky-400">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <h3 className="text-sm font-bold text-white">
              {tr("Fund History", "История операций")}
            </h3>
          </div>
          <IconChevronRight className="h-4 w-4 text-slate-400" />
        </div>

        {/* History Rows */}
        <div className="divide-y divide-white/8 px-4 py-1">
          {history.map((item) => {
            const isPositive = item.type !== "withdraw";
            return (
              <div key={item.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      item.type === "withdraw"
                        ? "bg-violet-500/25 text-violet-300"
                        : "bg-emerald-500/20 text-emerald-400"
                    }`}
                  >
                    {item.type === "deposit" ? (
                      <IconDeposit className="h-4 w-4" />
                    ) : item.type === "withdraw" ? (
                      <IconWithdraw className="h-4 w-4" />
                    ) : item.type === "referral" ? (
                      <IconReferral className="h-4 w-4" />
                    ) : (
                      <IconPickaxe className="h-4 w-4" />
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-bold text-white">{item.title}</p>
                    <p className="text-[11px] font-medium text-slate-400">
                      {item.date} • {item.status}
                    </p>
                  </div>
                </div>

                <span
                  className={`tabular-nums text-xs font-bold ${
                    isPositive ? "text-emerald-400" : "text-violet-400"
                  }`}
                >
                  {isPositive ? "+" : "-"}
                  {item.amountUsdt.toFixed(2)} USDT
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Step Bottom Sheet Window (Order / Coin Select -> Auto Network + QR + Address + Min 3$) */}
      {subView && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            aria-label="Close sheet"
            onClick={closeSheet}
            className="absolute inset-0 cursor-default"
          />

          <div
            key={`${subView}-${sheetStep}`}
            style={{
              animation:
                sheetPhase === "up"
                  ? "sheet-slide-up 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards"
                  : "sheet-slide-down 0.22s ease-in forwards",
            }}
            className="relative z-10 flex w-full max-w-md flex-col justify-between rounded-t-[32px] bg-[#e9eef5] px-5 pb-6 pt-3.5 text-slate-900 shadow-[0_-16px_48px_rgba(0,0,0,0.45)]"
          >
            <div>
              {/* iOS Sheet Handle */}
              <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-slate-300" />

              {sheetStep === 1 ? (
                /* STEP 1: Select one of 5 coins & tap Next */
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        {subView === "deposit"
                          ? tr("Select Deposit Coin", "Выберите монету для депозита")
                          : tr("Select Withdraw Coin", "Выберите монету для вывода")}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {tr("Choose a coin to continue", "Выберите монету для продолжения")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeSheet}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  {/* 5 Coin Options */}
                  <div className="flex flex-col gap-2.5">
                    {SUPPORTED_COINS.map((coin) => {
                      const active = selectedCoin.id === coin.id;
                      return (
                        <button
                          key={coin.id}
                          type="button"
                          onClick={() => setSelectedCoinId(coin.id)}
                          className={`flex items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-all cursor-pointer ${
                            active
                              ? "bg-[#007AFF]/12 ring-1.5 ring-[#007AFF]"
                              : "bg-white/65 hover:bg-white/90"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={coin.logo}
                              alt={coin.symbol}
                              className="h-9 w-9 shrink-0 object-contain"
                            />
                            <div>
                              <p className="text-sm font-bold text-slate-900">{coin.symbol}</p>
                              <p className="text-[11px] text-slate-500">
                                {coin.name}
                                {subView === "withdraw" && (
                                  <span className="ml-1.5 font-semibold text-amber-700">
                                    • {tr("Min Withdraw", "Мин. вывод")} {coin.minWithdraw}$
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs">
                              {coin.network}
                            </span>
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full ${
                                active ? "bg-[#007AFF] text-white" : "bg-slate-200 text-transparent"
                              }`}
                            >
                              <IconCheck className="h-3 w-3" strokeWidth={3} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* STEP 2: Auto-selected Coin & Network + QR + Address + Min Deposit 3$ */
                <div className="flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => transitionToStep(1)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        aria-label="Back to coin list"
                      >
                        <IconChevronRight className="h-4 w-4 rotate-180" />
                      </button>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-bold text-slate-900">
                            {selectedCoin.symbol}
                          </span>
                          <span className="rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#007AFF]">
                            {selectedCoin.network}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {subView === "deposit"
                            ? tr("Deposit", "Депозит")
                            : tr("Withdraw", "Вывод")}{" "}
                          • {tr("Auto Network", "Авто-сеть")}
                        </p>
                      </div>
                    </div>

                    {/* Corner Minimum badge */}
                    <span className="rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-700">
                      {subView === "deposit"
                        ? tr("Minimum Deposit 3$", "Мин. депозит 3$")
                        : `${tr("Min Withdraw", "Мин. вывод")} ${selectedCoin.minWithdraw}$`}
                    </span>
                  </div>

                  {subView === "deposit" ? (
                    <>
                      {/* Real Relay.link QR Code */}
                      <div className="flex justify-center py-2">
                        <div className="flex h-44 w-44 items-center justify-center rounded-3xl bg-slate-50 p-3 shadow-inner ring-1 ring-slate-200/80">
                          {depositLoading ? (
                            <div className="flex flex-col items-center gap-2 text-center">
                              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#007AFF] border-t-transparent" />
                              <span className="text-[11px] font-medium text-slate-500">
                                {tr("Fetching address...", "Получение адреса...")}
                              </span>
                            </div>
                          ) : depositError ? (
                            <div className="flex flex-col items-center gap-2 px-2 text-center">
                              <span className="text-[11px] font-semibold text-rose-600">
                                {depositError}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDepositRetryKey((k) => k + 1)}
                                className="rounded-full bg-[#007AFF] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                              >
                                {tr("Retry", "Повторить")}
                              </button>
                            </div>
                          ) : (
                            <img
                              src={depositQrUrl}
                              alt={`${selectedCoin.symbol} Deposit QR Code`}
                              className="h-full w-full rounded-2xl object-contain"
                            />
                          )}
                        </div>
                      </div>

                      {/* Real Relay.link Deposit Address + Copy */}
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {selectedCoin.symbol} ({selectedCoin.network}) {tr("Address", "Адрес")}
                        </p>
                        <div className="flex items-center gap-2 rounded-2xl bg-slate-100 p-3">
                          <span className="flex-1 truncate font-mono text-xs font-semibold text-slate-800">
                            {depositLoading
                              ? tr("Generating Relay.link address...", "Генерация адреса Relay.link...")
                              : depositError
                                ? tr("Unavailable", "Недоступно")
                                : depositAddress}
                          </span>
                          <button
                            type="button"
                            disabled={!depositAddress}
                            onClick={handleCopyAddress}
                            className="flex items-center gap-1 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-45 cursor-pointer"
                          >
                            {copied ? (
                              <IconCheck className="h-3.5 w-3.5" />
                            ) : (
                              <IconCopy className="h-3.5 w-3.5" />
                            )}
                            <span>{copied ? tr("Copied", "Готово") : tr("Copy", "Копия")}</span>
                          </button>
                        </div>
                        {depositAddress && !depositError && (
                          <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                depositStatus === "pending"
                                  ? "animate-ping bg-amber-500"
                                  : "animate-pulse bg-[#007AFF]"
                              }`}
                            />
                            <span>
                              {depositStatus === "pending"
                                ? tr("Confirming deposit on network...", "Подтверждение депозита в сети...")
                                : tr(
                                    "Waiting for deposit • Auto-credits on arrival",
                                    "Ожидание депозита • Авто-зачисление",
                                  )}
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <form onSubmit={handleWithdrawSubmit} className="flex flex-col gap-3.5 pt-1">
                      {/* Total Withdraw Balance Box */}
                      <div className="flex items-center justify-between rounded-2xl bg-slate-100 px-4 py-3.5">
                        <span className="text-xs font-semibold text-slate-500">
                          {tr("Total Withdraw Balance", "Доступно для вывода")}
                        </span>
                        <span className="tabular-nums text-base font-extrabold text-slate-900">
                          {formatUsdt(currentUsdt)} USDT
                        </span>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {tr("Destination Address", "Адрес получателя")}
                        </label>
                        <input
                          type="text"
                          placeholder={`${tr("Enter", "Введите адрес")} ${selectedCoin.symbol} (${selectedCoin.network})`}
                          value={withdrawAddress}
                          onChange={(e) => setWithdrawAddress(e.target.value)}
                          className="mt-1.5 w-full rounded-2xl bg-slate-100 px-4 py-3 text-xs font-mono text-slate-900 placeholder-slate-400 outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!turnstileToken}
                        className="mt-1 rounded-full bg-[#007AFF] py-3.5 text-sm font-bold text-white hover:brightness-110 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        {tr("Confirm Withdraw", "Подтвердить вывод")}
                      </button>

                      {/* Cloudflare Turnstile CAPTCHA widget below Confirm Withdraw */}
                      <div className="flex justify-center pt-1">
                        <div ref={turnstileRef} />
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {sheetStep === 1 && (
              <button
                type="button"
                onClick={() => transitionToStep(2)}
                className="mt-4 flex w-full items-center justify-center rounded-full bg-[#007AFF] py-3.5 text-sm font-bold text-white hover:brightness-110 active:scale-[0.98] cursor-pointer"
              >
                {tr("Next", "Далее")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
