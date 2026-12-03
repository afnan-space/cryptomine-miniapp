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
import {
  expireDepositSessionApi,
  saveDepositSessionApi,
  type DbTransactionItem,
} from "../config/api";
import {
  checkRelayDepositStatus,
  clearRelayDepositSession,
  fetchRelayDepositAddress,
} from "../config/relayApi";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";
import tonLogo from "../assets/ton-logo.png";
import bnbLogo from "../assets/bnb-logo.png";
import coinBalanceImg from "../assets/coin-balance.png";
import withdrawCrystalImg from "../assets/withdraw-crystal.png";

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

function formatTxDate(iso?: string): string {
  if (!iso) return "Just now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return `Today, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

interface WalletPageProps {
  onBack: () => void;
  telegramId?: string;
  balanceUsdt?: number;
  depositBalanceUsdt?: number;
  coins?: number;
  totalWithdrawnUsdt?: number;
  historyItems?: DbTransactionItem[];
  subView?: "deposit" | "withdraw" | null;
  onSubViewChange?: (view: "deposit" | "withdraw" | null) => void;
  onDepositCredited?: (payload: {
    amountUsdt: number;
    coinSymbol: string;
    network: string;
    depositAddress?: string;
  }) => Promise<void> | void;
  onWithdrawSubmitted?: (payload: {
    coinSymbol: string;
    network: string;
    address: string;
    minWithdraw: number;
  }) => Promise<void> | void;
  onNotify?: (msg: string) => void;
}

export default function WalletPage({
  onBack,
  telegramId,
  balanceUsdt = MINING_DATA.balanceUsdt,
  depositBalanceUsdt = 0,
  coins = 0,
  totalWithdrawnUsdt = 0,
  historyItems = [],
  subView = null,
  onSubViewChange,
  onDepositCredited,
  onWithdrawSubmitted,
  onNotify,
}: WalletPageProps) {
  const { tr } = useLang();
  const [localHistory, setLocalHistory] = useState<HistoryItem[]>(INITIAL_HISTORY);
  const [localWithdrawn, setLocalWithdrawn] = useState<number>(totalWithdrawnUsdt);
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);

  const displayHistory: HistoryItem[] =
    telegramId !== undefined
      ? historyItems.map((tx) => ({
          id: tx.id,
          type:
            tx.type === "deposit" || tx.type === "withdraw" || tx.type === "referral"
              ? tx.type
              : "mining",
          title: tx.title,
          amountUsdt: tx.amountUsdt,
          date: formatTxDate(tx.createdAt),
          status: tx.status === "Pending" ? "Pending" : "Completed",
        }))
      : localHistory;
  const totalWithdrawn = telegramId !== undefined ? totalWithdrawnUsdt : localWithdrawn;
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
  const [depositExpiresAt, setDepositExpiresAt] = useState<number | null>(null);
  const [depositRemainingSec, setDepositRemainingSec] = useState<number>(0);
  const [depositStatus, setDepositStatus] = useState<
    "waiting" | "pending" | "success" | "expired"
  >("waiting");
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

  // Fetch or resume active 10-minute Relay.link deposit address & generate QR code on Deposit Step 2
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
    setDepositExpiresAt(null);
    setDepositRemainingSec(0);
    setDepositStatus("waiting");

    fetchRelayDepositAddress(selectedCoin.id, controller.signal)
      .then(async ({ depositAddress: addr, requestId, checkEndpoint, quotedAmountUsd, expiresAt }) => {
        if (controller.signal.aborted) return;
        const remainingMs = expiresAt - Date.now();
        if (remainingMs <= 0) {
          clearRelayDepositSession(selectedCoin.id);
          if (telegramId) {
            expireDepositSessionApi({ telegramId, coinId: selectedCoin.id }).catch(() => {});
          }
          setDepositStatus("expired");
          setDepositLoading(false);
          return;
        }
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
        setDepositExpiresAt(expiresAt);
        setDepositRemainingSec(Math.ceil(remainingMs / 1000));
        setDepositLoading(false);

        if (telegramId) {
          saveDepositSessionApi({
            telegramId,
            coinId: selectedCoin.id,
            depositAddress: addr,
            requestId,
            checkEndpoint,
            quotedAmountUsd,
            expiresAt,
          }).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setDepositError(err instanceof Error ? err.message : "Failed to load deposit address");
        setDepositLoading(false);
      });

    return () => controller.abort();
  }, [subView, sheetStep, selectedCoin.id, depositRetryKey]);

  // 10-minute expiry countdown: removes address & stops status requests once 10 minutes elapse
  useEffect(() => {
    if (
      subView !== "deposit" ||
      sheetStep !== 2 ||
      depositExpiresAt === null ||
      depositStatus === "expired" ||
      depositStatus === "success"
    ) {
      return;
    }

    const syncCountdown = () => {
      const remainingMs = depositExpiresAt - Date.now();
      if (remainingMs <= 0) {
        clearRelayDepositSession(selectedCoin.id);
        if (telegramId) {
          expireDepositSessionApi({ telegramId, coinId: selectedCoin.id }).catch(() => {});
        }
        setDepositAddress("");
        setDepositQrUrl("");
        setDepositCheckEndpoint("");
        setDepositExpiresAt(null);
        setDepositRemainingSec(0);
        setDepositStatus("expired");
        return false;
      }
      setDepositRemainingSec(Math.ceil(remainingMs / 1000));
      return true;
    };

    if (!syncCountdown()) return;
    const countdownId = window.setInterval(() => {
      if (!syncCountdown()) {
        window.clearInterval(countdownId);
      }
    }, 1000);

    return () => window.clearInterval(countdownId);
  }, [subView, sheetStep, depositExpiresAt, depositStatus, selectedCoin.id]);

  // Poll Relay.link status while within 10-minute window; stop automatically when expired or credited
  useEffect(() => {
    if (
      subView !== "deposit" ||
      sheetStep !== 2 ||
      !depositCheckEndpoint ||
      depositExpiresAt === null ||
      depositStatus === "expired"
    ) {
      return;
    }

    let cancelled = false;
    let credited = false;
    const controller = new AbortController();

    const pollStatus = async () => {
      if (cancelled || credited) return;
      if (Date.now() >= depositExpiresAt) {
        cancelled = true;
        controller.abort();
        clearRelayDepositSession(selectedCoin.id);
        setDepositAddress("");
        setDepositQrUrl("");
        setDepositCheckEndpoint("");
        setDepositExpiresAt(null);
        setDepositRemainingSec(0);
        setDepositStatus("expired");
        return;
      }

      try {
        const res = await checkRelayDepositStatus(
          depositCheckEndpoint,
          controller.signal,
          depositExpiresAt,
        );
        if (cancelled || credited) return;

        if (res.status === "expired") {
          cancelled = true;
          clearRelayDepositSession(selectedCoin.id);
          setDepositAddress("");
          setDepositQrUrl("");
          setDepositCheckEndpoint("");
          setDepositExpiresAt(null);
          setDepositRemainingSec(0);
          setDepositStatus("expired");
          return;
        }

        if (res.status === "pending" || res.status === "submitted") {
          setDepositStatus("pending");
        } else if (res.status === "success") {
          credited = true;
          setDepositStatus("success");
          clearRelayDepositSession(selectedCoin.id);
          const amountToAdd =
            Math.round((res.amountUsd ?? depositQuotedUsd) * 100000) / 100000;

          if (onDepositCredited) {
            await onDepositCredited({
              amountUsdt: amountToAdd,
              coinSymbol: selectedCoin.symbol,
              network: selectedCoin.network,
              depositAddress,
            });
          } else {
            setLocalHistory((prev) => [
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
          }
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
  }, [
    subView,
    sheetStep,
    depositCheckEndpoint,
    depositExpiresAt,
    depositStatus,
    depositQuotedUsd,
    selectedCoin.id,
    selectedCoin.symbol,
    selectedCoin.network,
  ]);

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
        theme: "dark",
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

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (withdrawSubmitting) return;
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

    try {
      setWithdrawSubmitting(true);
      if (onWithdrawSubmitted) {
        await onWithdrawSubmitted({
          coinSymbol: selectedCoin.symbol,
          network: selectedCoin.network,
          address: withdrawAddress.trim(),
          minWithdraw: selectedCoin.minWithdraw,
        });
      } else {
        setLocalWithdrawn((prev) => Math.round((prev + amount) * 100) / 100);
        setLocalHistory((prev) => [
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
      }
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.reset(widgetIdRef.current);
        } catch {}
      }
      setTurnstileToken(null);
      setWithdrawAddress("");
      closeSheet();
      onNotify?.(`Withdrawal of ${amount.toFixed(2)} USDT submitted!`);
    } catch (err: unknown) {
      onNotify?.(err instanceof Error ? err.message : "Withdrawal failed");
    } finally {
      setWithdrawSubmitting(false);
    }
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

      {/* Top Action Buttons: 1. Deposit (Lime-Green 3D Bevel), 2. Withdraw (Blue-Purple-Magenta 3D Bevel) */}
      <div className="grid grid-cols-2 gap-3 py-0.5">
        <button
          type="button"
          onClick={() => openSheet("deposit")}
          className="wallet-action-btn wallet-action-deposit"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="relative z-10 h-5 w-5 shrink-0"
          >
            <path d="M12 3.5v10.5" />
            <path d="m7.7 9.8 4.3 4.4 4.3-4.4" />
            <path d="M4.5 14.8v2.7a2.2 2.2 0 0 0 2.2 2.2h10.6a2.2 2.2 0 0 0 2.2-2.2v-2.7" />
          </svg>
          <span className="relative z-10 text-[15px] font-extrabold tracking-tight">
            {tr("Deposit", "Пополнить")}
          </span>
        </button>

        <button
          type="button"
          onClick={() => openSheet("withdraw")}
          className="wallet-action-btn wallet-action-withdraw"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="relative z-10 h-5 w-5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]"
          >
            <path d="M12 14.5V4" />
            <path d="m7.7 8.2 4.3-4.4 4.3 4.4" />
            <path d="M4.5 14.8v2.7a2.2 2.2 0 0 0 2.2 2.2h10.6a2.2 2.2 0 0 0 2.2-2.2v-2.7" />
          </svg>
          <span className="relative z-10 text-[15px] font-extrabold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]">
            {tr("Withdraw", "Вывод")}
          </span>
        </button>
      </div>

      {/* 2 Stat Cards: Coin Balance (Gold) & Withdraw Total (Violet) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="relative flex items-center gap-2.5 overflow-hidden rounded-2xl border border-amber-400/75 bg-[#080d21]/90 p-3 shadow-[0_0_8px_rgba(251,191,36,0.12)] backdrop-blur-xl">
          <img
            src={coinBalanceImg}
            alt="Coins"
            className="h-12 w-12 shrink-0 object-contain"
          />
          <div className="min-w-0">
            <span className="block truncate text-[11px] font-medium text-slate-300">
              {tr("Coin Balance", "Баланс монет")}
            </span>
            <p className="mt-0.5 tabular-nums text-lg font-extrabold leading-tight text-white">
              {coins}
            </p>
            <span className="text-[11px] font-bold text-amber-300">
              {coins > 0
                ? `= 0.02% (+$${(coins * 0.0002).toFixed(3)}/d)`
                : "= 0.02% / day"}
            </span>
          </div>
        </div>

        <div className="relative flex items-center gap-2.5 overflow-hidden rounded-2xl border border-violet-400/75 bg-[#080d21]/90 p-3 shadow-[0_0_8px_rgba(139,92,246,0.14)] backdrop-blur-xl">
          <img
            src={withdrawCrystalImg}
            alt="Crystal"
            className="h-12 w-12 shrink-0 object-contain"
          />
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
          {displayHistory.length === 0 ? (
            <div className="py-6 text-center text-xs font-medium text-slate-400">
              {tr("No transactions yet", "Пока нет операций")}
            </div>
          ) : (
            displayHistory.map((item) => {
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
            })
          )}
        </div>
      </div>

      {/* 2-Step Bottom Sheet Window (Black Theme) */}
      {subView && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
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
            className="relative z-10 flex w-full max-w-md flex-col justify-between rounded-t-[32px] border-t border-white/12 bg-[#0a0d14] px-5 pb-6 pt-3.5 text-slate-100 shadow-[0_-18px_50px_rgba(0,0,0,0.75)]"
          >
            <div>
              {/* Sheet Handle */}
              <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-white/20" />

              {sheetStep === 1 ? (
                /* STEP 1: Select coin & tap Next */
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-white">
                        {subView === "deposit"
                          ? tr("Select Deposit Coin", "Выберите монету для депозита")
                          : tr("Select Withdraw Coin", "Выберите монету для вывода")}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {tr("Choose a coin to continue", "Выберите монету для продолжения")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeSheet}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-[#141926] text-xs font-bold text-slate-200 hover:bg-[#1c2335] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Coin Options */}
                  <div className="flex flex-col gap-2.5">
                    {SUPPORTED_COINS.map((coin) => {
                      const active = selectedCoin.id === coin.id;
                      return (
                        <button
                          key={coin.id}
                          type="button"
                          onClick={() => setSelectedCoinId(coin.id)}
                          className={`flex items-center justify-between rounded-2xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                            active
                              ? "border-[#2f8bff] bg-[#132240]/90 shadow-[0_0_0_1px_rgba(47,139,255,0.28)]"
                              : "border-white/10 bg-[#121622] hover:bg-[#171d2c]"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={coin.logo}
                              alt={coin.symbol}
                              className="h-9 w-9 shrink-0 object-contain"
                            />
                            <div>
                              <p className="text-sm font-bold text-white">{coin.symbol}</p>
                              <p className="text-[11px] text-slate-400">
                                {coin.name}
                                {subView === "withdraw" && (
                                  <span className="ml-1.5 font-semibold text-amber-400">
                                    • {tr("Min Withdraw", "Мин. вывод")} {coin.minWithdraw}$
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-white/10 bg-[#1b2131] px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
                              {coin.network}
                            </span>
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full ${
                                active ? "bg-[#2f8bff] text-white" : "bg-white/10 text-transparent"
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
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#141926] text-slate-200 hover:bg-[#1c2335] cursor-pointer"
                        aria-label="Back to coin list"
                      >
                        <IconChevronRight className="h-4 w-4 rotate-180" />
                      </button>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-bold text-white">
                            {selectedCoin.symbol}
                          </span>
                          <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
                            {selectedCoin.network}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {subView === "deposit"
                            ? tr("Deposit", "Депозит")
                            : tr("Withdraw", "Вывод")}{" "}
                          • {tr("Auto Network", "Авто-сеть")}
                        </p>
                      </div>
                    </div>

                    {/* Corner Minimum badge */}
                    <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
                      {subView === "deposit"
                        ? tr("Minimum Deposit 3$", "Мин. депозит 3$")
                        : `${tr("Min Withdraw", "Мин. вывод")} ${selectedCoin.minWithdraw}$`}
                    </span>
                  </div>

                  {subView === "deposit" ? (
                    depositStatus === "expired" ? (
                      <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-rose-500/30 bg-[#121622] px-5 py-8 text-center">
                        <span className="rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-300">
                          {tr("Session Expired • 00:00", "Сессия истекла • 00:00")}
                        </span>
                        <p className="text-sm font-bold text-white">
                          {tr(
                            "This deposit address has expired after 10 minutes.",
                            "Срок действия адреса (10 минут) истёк.",
                          )}
                        </p>
                        <p className="text-xs text-slate-400">
                          {tr(
                            "The address was removed and status checks stopped. Generate a new address to deposit.",
                            "Адрес удалён, проверка остановлена. Создайте новый адрес для пополнения.",
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => setDepositRetryKey((k) => k + 1)}
                          className="mt-1 rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] px-5 py-2.5 text-xs font-bold text-white shadow-[0_4px_14px_rgba(29,123,245,0.28)] hover:brightness-110 active:scale-95 cursor-pointer"
                        >
                          {tr("Generate New Address", "Создать новый адрес")}
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Real Relay.link QR Code */}
                        <div className="flex flex-col items-center gap-2 py-1">
                          {depositAddress && !depositLoading && !depositError && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/12 px-3 py-1 text-[11px] font-bold tabular-nums text-sky-300">
                              <span>{tr("Active for", "Активен")}</span>
                              <span>
                                {String(Math.floor(depositRemainingSec / 60)).padStart(2, "0")}:
                                {String(depositRemainingSec % 60).padStart(2, "0")}
                              </span>
                            </span>
                          )}
                          <div className="flex h-44 w-44 items-center justify-center rounded-3xl border border-white/12 bg-[#121622] p-3 shadow-inner">
                            {depositLoading ? (
                              <div className="flex flex-col items-center gap-2 text-center">
                                <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#2f8bff] border-t-transparent" />
                                <span className="text-[11px] font-medium text-slate-400">
                                  {tr("Fetching address...", "Получение адреса...")}
                                </span>
                              </div>
                            ) : depositError ? (
                              <div className="flex flex-col items-center gap-2 px-2 text-center">
                                <span className="text-[11px] font-semibold text-rose-400">
                                  {depositError}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDepositRetryKey((k) => k + 1)}
                                  className="rounded-full bg-[#2f8bff] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                                >
                                  {tr("Retry", "Повторить")}
                                </button>
                              </div>
                            ) : (
                              <div className="h-full w-full rounded-2xl bg-white p-1.5">
                                <img
                                  src={depositQrUrl}
                                  alt={`${selectedCoin.symbol} Deposit QR Code`}
                                  className="h-full w-full rounded-xl object-contain"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Real Relay.link Deposit Address + Copy */}
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            {selectedCoin.symbol} ({selectedCoin.network}) {tr("Address", "Адрес")}
                          </p>
                          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#121622] p-2.5 pl-3.5">
                            <span className="flex-1 truncate font-mono text-xs font-semibold text-slate-100">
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
                              className="flex items-center gap-1 rounded-xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] px-4 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-45 cursor-pointer"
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
                            <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  depositStatus === "pending"
                                    ? "animate-ping bg-amber-400"
                                    : "animate-pulse bg-[#2f8bff]"
                                }`}
                              />
                              <span>
                                {depositStatus === "pending"
                                  ? tr("Confirming deposit on network...", "Подтверждение депозита в сети...")
                                  : tr(
                                      "Waiting for deposit • Auto-credits within 10 min",
                                      "Ожидание депозита • Зачисление в течение 10 мин",
                                    )}
                              </span>
                            </div>
                          )}
                        </div>
                      </>
                    )
                  ) : (
                    <form onSubmit={handleWithdrawSubmit} className="flex flex-col gap-3.5 pt-1">
                      {/* Total Withdraw Balance Box */}
                      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#121622] px-4 py-3.5">
                        <span className="text-xs font-semibold text-slate-400">
                          {tr("Total Withdraw Balance", "Доступно для вывода")}
                        </span>
                        <span className="tabular-nums text-base font-extrabold text-white">
                          {formatUsdt(currentUsdt)} USDT
                        </span>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {tr("Destination Address", "Адрес получателя")}
                        </label>
                        <input
                          type="text"
                          placeholder={`${tr("Enter", "Введите адрес")} ${selectedCoin.symbol} (${selectedCoin.network})`}
                          value={withdrawAddress}
                          onChange={(e) => setWithdrawAddress(e.target.value)}
                          className="mt-1.5 w-full rounded-2xl border border-white/12 bg-[#121622] px-4 py-3 text-xs font-mono text-slate-100 placeholder-slate-500 outline-none focus:border-[#2f8bff]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!turnstileToken}
                        className="mt-1 rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] py-3.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(29,123,245,0.28)] hover:brightness-110 active:scale-[0.98] disabled:opacity-45 cursor-pointer"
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
                className="mt-4 flex w-full items-center justify-center rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] py-3.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(29,123,245,0.28)] hover:brightness-110 active:scale-[0.98] cursor-pointer"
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
