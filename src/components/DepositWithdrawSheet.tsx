import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { IconCheck, IconChevronRight, IconCopy } from "./icons";
import { formatUsdt } from "../config/appData";
import {
  expireDepositSessionApi,
  prepareWithdrawApi,
  recordWithdrawAdApi,
  type HydratedUserState,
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

export interface CoinOption {
  id: "usdt" | "ton" | "bnb";
  symbol: string;
  name: string;
  network: string;
  address: string;
  logo: string;
  minWithdraw: number;
}

export const SUPPORTED_COINS: CoinOption[] = [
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

const TURNSTILE_SITEKEY = "0x4AAAAAAEb2dceWS4s_7C2G";
const ADSGRAM_BLOCK_ID = "int-65072";
const FREE_WITHDRAW_AD_COUNT = 5;

interface AdsgramAdResult {
  done?: boolean;
  description?: string;
  state?: string;
  error?: boolean;
}

interface AdsgramAdController {
  show: () => Promise<AdsgramAdResult>;
  destroy?: () => void;
}

interface AdsgramSdk {
  init: (options: { blockId: string; debug?: boolean }) => AdsgramAdController;
}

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
    Adsgram?: AdsgramSdk;
  }
}

export interface DepositWithdrawSheetProps {
  mode: "deposit" | "withdraw" | null;
  onClose: () => void;
  telegramId?: string;
  balanceUsdt: number;
  onDepositCredited?: (payload: {
    amountUsdt: number;
    coinSymbol: string;
    network: string;
    depositAddress?: string;
    state?: HydratedUserState;
  }) => Promise<void> | void;
  onWithdrawSubmitted?: (payload: {
    coinSymbol: string;
    network: string;
    address: string;
    amount: number;
    minWithdraw: number;
  }) => Promise<void> | void;
  onWithdrawDemoFallback?: (payload: {
    coinSymbol: string;
    network: string;
    amount: number;
  }) => void;
  onNotify?: (msg: string) => void;
}

export default function DepositWithdrawSheet({
  mode,
  onClose,
  telegramId,
  balanceUsdt,
  onDepositCredited,
  onWithdrawSubmitted,
  onWithdrawDemoFallback,
  onNotify,
}: DepositWithdrawSheetProps) {
  const { tr } = useLang();
  const [sheetStep, setSheetStep] = useState<1 | 2 | 3>(1);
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
  const forceNewRef = useRef(false);
  const [manualChecking, setManualChecking] = useState(false);
  const manualPollRef = useRef<(() => Promise<void>) | null>(null);
  const onDepositCreditedRef = useRef(onDepositCredited);
  const onNotifyRef = useRef(onNotify);
  const onCloseRef = useRef(onClose);
  onDepositCreditedRef.current = onDepositCredited;
  onNotifyRef.current = onNotify;
  onCloseRef.current = onClose;

  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);
  const [preparingFreeWithdraw, setPreparingFreeWithdraw] = useState(false);
  const [adTasksDone, setAdTasksDone] = useState<boolean[]>([false, false, false, false, false]);
  const [adAttempts, setAdAttempts] = useState<number[]>([0, 0, 0, 0, 0]);
  const [adPromptMsg, setAdPromptMsg] = useState<string | null>(null);
  const [activeAdIdx, setActiveAdIdx] = useState<number | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (mode) {
      setSheetStep(1);
      setSheetPhase("up");
      setWithdrawAmount("");
      setAdTasksDone([false, false, false, false, false]);
      setAdAttempts([0, 0, 0, 0, 0]);
      setAdPromptMsg(null);
      setActiveAdIdx(null);
      setPreparingFreeWithdraw(false);
      setDepositError(null);
      setDepositStatus("waiting");
      setDepositLoading(false);
      forceNewRef.current = false;
    }
  }, [mode]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  // Fetch or resume active 10-minute Relay.link deposit address & generate QR code on Deposit Step 2
  useEffect(() => {
    if (mode !== "deposit" || sheetStep !== 2) {
      return;
    }

    const controller = new AbortController();
    let autoRetryTimer: number | null = null;
    let autoRetriesLeft = 4;
    const useForceNew = forceNewRef.current;
    forceNewRef.current = false;

    setDepositLoading(true);
    setDepositError(null);
    setDepositAddress("");
    setDepositQrUrl("");
    setDepositCheckEndpoint("");
    setDepositExpiresAt(null);
    setDepositRemainingSec(0);
    setDepositStatus("waiting");

    const loadAddress = (forceNewFlag: boolean) => {
      fetchRelayDepositAddress(selectedCoin.id, controller.signal, {
        telegramId,
        forceNew: forceNewFlag,
      })
        .then(async ({ depositAddress: addr, checkEndpoint, quotedAmountUsd, expiresAt }) => {
          if (controller.signal.aborted) return;
          const remainingMs = expiresAt - Date.now();
          if (remainingMs <= 0) {
            clearRelayDepositSession(selectedCoin.id, telegramId);
            if (telegramId) {
              expireDepositSessionApi({
                telegramId,
                coinId: selectedCoin.id,
                depositAddress: addr,
              }).catch(() => {});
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
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          if (autoRetriesLeft > 0) {
            autoRetriesLeft -= 1;
            autoRetryTimer = window.setTimeout(() => {
              if (!controller.signal.aborted) {
                loadAddress(false);
              }
            }, 2200);
            return;
          }
          setDepositError(err instanceof Error ? err.message : "Failed to load deposit address");
          setDepositLoading(false);
        });
    };

    loadAddress(useForceNew);

    return () => {
      if (autoRetryTimer) window.clearTimeout(autoRetryTimer);
      controller.abort();
    };
  }, [mode, sheetStep, selectedCoin.id, depositRetryKey, telegramId]);

  // 10-minute expiry countdown
  useEffect(() => {
    if (
      mode !== "deposit" ||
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
        clearRelayDepositSession(selectedCoin.id, telegramId);
        if (telegramId) {
          expireDepositSessionApi({
            telegramId,
            coinId: selectedCoin.id,
            depositAddress: depositAddress || undefined,
          }).catch(() => {});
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
  }, [mode, sheetStep, depositExpiresAt, depositStatus, selectedCoin.id, depositAddress, telegramId]);

  // Poll Relay.link status (via server auto-reconciler) while within 10-minute window
  useEffect(() => {
    if (
      mode !== "deposit" ||
      sheetStep !== 2 ||
      !depositAddress ||
      depositExpiresAt === null ||
      depositStatus === "expired" ||
      depositStatus === "success"
    ) {
      manualPollRef.current = null;
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let credited = false;
    const controller = new AbortController();

    const closeAnimated = () => {
      setSheetPhase("down");
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        onCloseRef.current();
        setSheetStep(1);
        setSheetPhase("up");
      }, 220);
    };

    const pollStatus = async () => {
      if (cancelled || credited || inFlight) return;
      if (Date.now() >= depositExpiresAt) {
        cancelled = true;
        controller.abort();
        clearRelayDepositSession(selectedCoin.id, telegramId);
        setDepositAddress("");
        setDepositQrUrl("");
        setDepositCheckEndpoint("");
        setDepositExpiresAt(null);
        setDepositRemainingSec(0);
        setDepositStatus("expired");
        return;
      }

      inFlight = true;
      try {
        const res = await checkRelayDepositStatus(
          {
            depositAddress,
            checkEndpoint: depositCheckEndpoint || undefined,
            coinId: selectedCoin.id,
            coinSymbol: selectedCoin.symbol,
            network: selectedCoin.network,
            expiresAt: depositExpiresAt,
            telegramId,
          },
          controller.signal,
        );
        if (cancelled || credited) return;

        if (res.status === "expired") {
          cancelled = true;
          clearRelayDepositSession(selectedCoin.id, telegramId);
          setDepositAddress("");
          setDepositQrUrl("");
          setDepositCheckEndpoint("");
          setDepositExpiresAt(null);
          setDepositRemainingSec(0);
          setDepositStatus("expired");
          return;
        }

        if (res.status === "pending" || res.status === "depositing" || res.status === "submitted") {
          setDepositStatus("pending");
        } else if (res.status === "success") {
          const amountToAdd =
            Math.round((res.amountUsd ?? depositQuotedUsd) * 100000) / 100000;

          if (onDepositCreditedRef.current) {
            await onDepositCreditedRef.current({
              amountUsdt: amountToAdd,
              coinSymbol: selectedCoin.symbol,
              network: selectedCoin.network,
              depositAddress,
              state: res.state,
            });
          }
          credited = true;
          setDepositStatus("success");
          clearRelayDepositSession(selectedCoin.id, telegramId);
          onNotifyRef.current?.(`+${amountToAdd.toFixed(2)} USDT deposited!`);
          closeAnimated();
        }
      } catch {
        // Keep polling on transient errors without dropping session
      } finally {
        inFlight = false;
      }
    };

    manualPollRef.current = pollStatus;
    pollStatus();

    const onReturnCheck = () => {
      if (document.visibilityState !== "hidden") {
        pollStatus();
      }
    };
    document.addEventListener("visibilitychange", onReturnCheck);
    window.addEventListener("focus", onReturnCheck);

    const intervalId = window.setInterval(pollStatus, 3000);
    return () => {
      cancelled = true;
      manualPollRef.current = null;
      controller.abort();
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onReturnCheck);
      window.removeEventListener("focus", onReturnCheck);
    };
  }, [
    mode,
    sheetStep,
    depositCheckEndpoint,
    depositExpiresAt,
    depositStatus,
    depositQuotedUsd,
    depositAddress,
    selectedCoin.id,
    selectedCoin.symbol,
    selectedCoin.network,
    telegramId,
  ]);

  // Explicitly render Cloudflare Turnstile widget on Withdraw Step 2
  useEffect(() => {
    if (mode !== "withdraw" || sheetStep !== 2) {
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
  }, [mode, sheetStep]);

  if (!mode) return null;

  const closeSheet = () => {
    setSheetPhase("down");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      onClose();
      setSheetStep(1);
      setSheetPhase("up");
      setAdTasksDone([false, false, false, false, false]);
      setAdAttempts([0, 0, 0, 0, 0]);
      setAdPromptMsg(null);
      setActiveAdIdx(null);
    }, 220);
  };

  const transitionToStep = (nextStep: 1 | 2 | 3) => {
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
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const parsedWithdrawAmount = Number(withdrawAmount);
  const hasWithdrawInput = withdrawAmount.trim().length > 0;
  const isWithdrawAmountValid =
    hasWithdrawInput &&
    Number.isFinite(parsedWithdrawAmount) &&
    parsedWithdrawAmount >= selectedCoin.minWithdraw &&
    parsedWithdrawAmount <= balanceUsdt + 1e-9;

  const handleMaxAmount = () => {
    if (balanceUsdt <= 0) {
      setWithdrawAmount("0");
      return;
    }
    const floored = Math.floor(balanceUsdt * 100000) / 100000;
    setWithdrawAmount(String(floored));
  };

  const handlePasteAddress = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          setWithdrawAddress(text.trim());
          return;
        }
      }
      onNotify?.(tr("Clipboard is empty", "Буфер обмена пуст"));
    } catch {
      onNotify?.(tr("Please paste the address manually", "Вставьте адрес вручную"));
    }
  };

  const submitFinalWithdraw = async () => {
    if (withdrawSubmitting) return;
    const amount = Math.round(parsedWithdrawAmount * 100000) / 100000;
    const submitAmount = Math.min(amount, balanceUsdt);
    try {
      setWithdrawSubmitting(true);
      if (onWithdrawSubmitted) {
        await onWithdrawSubmitted({
          coinSymbol: selectedCoin.symbol,
          network: selectedCoin.network,
          address: withdrawAddress.trim(),
          amount: submitAmount,
          minWithdraw: selectedCoin.minWithdraw,
        });
      } else {
        onWithdrawDemoFallback?.({
          coinSymbol: selectedCoin.symbol,
          network: selectedCoin.network,
          amount: submitAmount,
        });
      }
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.reset(widgetIdRef.current);
        } catch {}
      }
      setTurnstileToken(null);
      setWithdrawAmount("");
      setWithdrawAddress("");
      setAdTasksDone([false, false, false, false, false]);
      setAdAttempts([0, 0, 0, 0, 0]);
      setAdPromptMsg(null);
      closeSheet();
      onNotify?.(
        tr(
          `Withdrawal of ${submitAmount.toFixed(2)} USDT submitted!`,
          `Заявка на вывод ${submitAmount.toFixed(2)} USDT отправлена!`,
        ),
      );
    } catch (err: unknown) {
      onNotify?.(err instanceof Error ? err.message : "Withdrawal failed");
    } finally {
      setWithdrawSubmitting(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (withdrawSubmitting || preparingFreeWithdraw) return;
    if (!hasWithdrawInput || !Number.isFinite(parsedWithdrawAmount) || parsedWithdrawAmount <= 0) {
      onNotify?.(tr("Enter a valid withdrawal amount", "Введите корректную сумму вывода"));
      return;
    }
    const amount = Math.round(parsedWithdrawAmount * 100000) / 100000;
    if (amount < selectedCoin.minWithdraw) {
      onNotify?.(`Minimum withdrawal for ${selectedCoin.symbol} is ${selectedCoin.minWithdraw}$`);
      return;
    }
    if (amount > balanceUsdt + 1e-9) {
      onNotify?.(tr("Insufficient withdraw balance", "Недостаточно средств для вывода"));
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
      setPreparingFreeWithdraw(true);
      if (telegramId) {
        await prepareWithdrawApi({
          telegramId,
          coinSymbol: selectedCoin.symbol,
          address: withdrawAddress.trim(),
          amount: Math.min(amount, balanceUsdt),
        });
      }
      setAdTasksDone([false, false, false, false, false]);
      setAdAttempts([0, 0, 0, 0, 0]);
      setAdPromptMsg(null);
      setActiveAdIdx(null);
      transitionToStep(3);
    } catch (err: unknown) {
      onNotify?.(err instanceof Error ? err.message : "Unable to start free withdrawal");
    } finally {
      setPreparingFreeWithdraw(false);
    }
  };

  const handleWatchAdTask = async (idx: number) => {
    if (activeAdIdx !== null || withdrawSubmitting || adTasksDone[idx]) return;
    const adsgram = window.Adsgram;
    if (!adsgram || typeof adsgram.init !== "function") {
      onNotify?.(
        tr(
          "Ad SDK is still loading or blocked. Please disable ad blockers and try again.",
          "Реклама загружается или заблокирована. Отключите блокировщик и повторите.",
        ),
      );
      return;
    }

    setActiveAdIdx(idx);
    const pleaseClickMsg = tr("Please click ads", "Пожалуйста, нажмите на рекламу");
    try {
      const controller = adsgram.init({ blockId: ADSGRAM_BLOCK_ID });
      const result = await controller.show();
      if (result?.error) {
        throw new Error(
          result.description ||
            tr("Please watch the complete ad", "Досмотрите рекламу до конца"),
        );
      }

      // First watch requires user to click/watch a 2nd time before completing
      if ((adAttempts[idx] ?? 0) < 1) {
        setAdAttempts((prev) => prev.map((count, i) => (i === idx ? count + 1 : count)));
        setAdPromptMsg(pleaseClickMsg);
        onNotify?.(pleaseClickMsg);
        return;
      }

      if (telegramId) {
        let recorded = false;
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            await recordWithdrawAdApi(telegramId);
            recorded = true;
            break;
          } catch (e) {
            lastErr = e;
            await new Promise((r) => setTimeout(r, 300));
          }
        }
        if (!recorded) {
          throw lastErr instanceof Error ? lastErr : new Error("Failed to verify ad view");
        }
      }

      setAdPromptMsg(null);
      const nextState = adTasksDone.map((done, i) => (i === idx ? true : done));
      setAdTasksDone(nextState);
      const completed = nextState.filter(Boolean).length;
      if (completed >= FREE_WITHDRAW_AD_COUNT) {
        setActiveAdIdx(null);
        await submitFinalWithdraw();
      }
    } catch (err: unknown) {
      const isNonErrorClose =
        typeof err === "object" &&
        err !== null &&
        "error" in err &&
        (err as { error?: boolean }).error === false;
      if (isNonErrorClose && (adAttempts[idx] ?? 0) < 1) {
        setAdAttempts((prev) => prev.map((count, i) => (i === idx ? count + 1 : count)));
        setAdPromptMsg(pleaseClickMsg);
        onNotify?.(pleaseClickMsg);
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err && "description" in err
            ? String((err as { description?: unknown }).description)
            : tr("Ad was not completed. Please try again.", "Реклама не досмотрена. Попробуйте снова.");
      onNotify?.(msg);
    } finally {
      setActiveAdIdx(null);
    }
  };

  const completedAdsCount = adTasksDone.filter(Boolean).length;

  return (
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
        key={`${mode}-${sheetStep}`}
        style={{
          animation:
            sheetPhase === "up"
              ? "sheet-slide-up 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards"
              : "sheet-slide-down 0.22s ease-in forwards",
        }}
        className="relative z-10 flex w-full max-w-md flex-col justify-between rounded-t-[32px] border-t border-white/12 bg-[#0a0d14] px-5 pb-6 pt-3.5 text-slate-100 shadow-[0_-18px_50px_rgba(0,0,0,0.75)]"
      >
        <div>
          <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-white/20" />

          {sheetStep === 1 ? (
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {mode === "deposit"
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
                            {mode === "withdraw" && (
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
          ) : sheetStep === 2 ? (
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
                      <span className="rounded-full bg-gradient-to-b from-[#2f8bff] to-[#1468e8] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-[0_2px_8px_rgba(29,123,245,0.35)]">
                        {selectedCoin.network}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {mode === "deposit"
                        ? tr("Deposit", "Депозит")
                        : tr("Withdraw", "Вывод")}{" "}
                      • {tr("Auto Network", "Авто-сеть")}
                    </p>
                  </div>
                </div>

                <span className="rounded-full bg-gradient-to-b from-amber-400 to-amber-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 shadow-[0_2px_10px_rgba(245,158,11,0.35)]">
                  {mode === "deposit"
                    ? tr("Minimum Deposit 3$", "Мин. депозит 3$")
                    : `${tr("Min Withdraw", "Мин. вывод")} ${selectedCoin.minWithdraw}$`}
                </span>
              </div>

              {mode === "deposit" ? (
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
                      onClick={() => {
                        forceNewRef.current = true;
                        setDepositRetryKey((k) => k + 1);
                      }}
                      className="mt-1 rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] px-5 py-2.5 text-xs font-bold text-white shadow-[0_4px_14px_rgba(29,123,245,0.28)] hover:brightness-110 active:scale-95 cursor-pointer"
                    >
                      {tr("Generate New Address", "Создать новый адрес")}
                    </button>
                  </div>
                ) : (
                  <>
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
                        <div className="mt-2.5 flex flex-col items-center gap-2">
                          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                depositStatus === "success"
                                  ? "bg-emerald-400"
                                  : depositStatus === "pending"
                                    ? "animate-ping bg-amber-400"
                                    : "animate-pulse bg-[#2f8bff]"
                              }`}
                            />
                            <span>
                              {depositStatus === "success"
                                ? tr("Deposit credited!", "Депозит зачислен!")
                                : depositStatus === "pending"
                                  ? tr("Confirming deposit on network...", "Подтверждение депозита в сети...")
                                  : tr(
                                      "Waiting for deposit • Auto-checks every 3s",
                                      "Ожидание депозита • Автопроверка каждые 3с",
                                    )}
                            </span>
                          </div>
                          {depositStatus !== "success" && (
                            <button
                              type="button"
                              disabled={manualChecking}
                              onClick={async () => {
                                if (!manualPollRef.current || manualChecking) return;
                                setManualChecking(true);
                                try {
                                  await manualPollRef.current();
                                } finally {
                                  setManualChecking(false);
                                }
                              }}
                              className="rounded-xl border border-white/12 bg-[#141926] px-4 py-1.5 text-[11px] font-bold text-sky-300 transition-all hover:bg-[#1c2335] active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                              {manualChecking
                                ? tr("Checking...", "Проверка...")
                                : tr("I've Sent Payment • Check Now", "Я отправил • Проверить сейчас")}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )
              ) : (
                <form onSubmit={handleWithdrawSubmit} className="flex flex-col gap-3.5 pt-1">
                  {/* Available Withdraw Balance Card */}
                  <div className="flex items-center justify-between rounded-2xl border border-white/12 bg-gradient-to-br from-[#161e31] via-[#121827] to-[#0e1320] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={selectedCoin.logo}
                        alt={selectedCoin.symbol}
                        className="h-7 w-7 shrink-0 object-contain"
                      />
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {tr("Total Withdraw Balance", "Доступно для вывода")}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {tr("Instant auto-payout", "Быстрый вывод")}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums text-base font-extrabold text-white">
                        {formatUsdt(balanceUsdt)} <span className="text-xs font-bold text-sky-400">USDT</span>
                      </p>
                    </div>
                  </div>

                  {/* Withdraw Amount Box */}
                  <div className="rounded-2xl border border-white/12 bg-[#111624] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors focus-within:border-[#2f8bff]/80">
                    <div className="mb-2 flex items-center justify-between">
                      <label
                        htmlFor="withdraw-amount-input"
                        className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                      >
                        {tr("Withdraw Amount", "Сумма вывода")}
                      </label>
                      <span className="text-[11px] font-semibold text-amber-300/90">
                        {tr("Min", "Мин")} {selectedCoin.minWithdraw}$
                      </span>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0f19] px-3 py-2 focus-within:border-[#2f8bff]">
                      <input
                        id="withdraw-amount-input"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={selectedCoin.minWithdraw}
                        placeholder={selectedCoin.minWithdraw.toFixed(2)}
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                        className="w-full bg-transparent text-sm font-bold tabular-nums text-white placeholder-slate-500 outline-none"
                      />
                      <span className="text-[11px] font-bold text-slate-400">USDT</span>
                      <button
                        type="button"
                        onClick={handleMaxAmount}
                        className="shrink-0 rounded-lg border border-[#2f8bff]/40 bg-[#2f8bff]/15 px-2.5 py-1 text-[11px] font-bold text-[#60a5fa] transition-all hover:bg-[#2f8bff]/25 active:scale-95 cursor-pointer"
                      >
                        MAX
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      {hasWithdrawInput && (!Number.isFinite(parsedWithdrawAmount) || parsedWithdrawAmount <= 0) ? (
                        <span className="font-medium text-rose-400">
                          {tr("Enter a valid amount", "Введите корректную сумму")}
                        </span>
                      ) : hasWithdrawInput && parsedWithdrawAmount < selectedCoin.minWithdraw ? (
                        <span className="font-medium text-amber-400">
                          {tr(
                            `Minimum withdrawal is ${selectedCoin.minWithdraw}$`,
                            `Минимальный вывод ${selectedCoin.minWithdraw}$`,
                          )}
                        </span>
                      ) : hasWithdrawInput && parsedWithdrawAmount > balanceUsdt + 1e-9 ? (
                        <span className="font-medium text-rose-400">
                          {tr("Exceeds available balance", "Превышает доступный баланс")}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          {tr("Zero withdrawal fee", "Без комиссии на вывод")}
                        </span>
                      )}

                      {isWithdrawAmountValid && (
                        <span className="tabular-nums font-medium text-slate-400">
                          {tr("Left:", "Остаток:")}{" "}
                          {formatUsdt(Math.max(0, balanceUsdt - parsedWithdrawAmount))} USDT
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Destination Address Box */}
                  <div className="rounded-2xl border border-white/12 bg-[#111624] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors focus-within:border-[#2f8bff]/80">
                    <div className="mb-2 flex items-center justify-between">
                      <label
                        htmlFor="withdraw-address-input"
                        className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                      >
                        {tr("Destination Address", "Адрес получателя")}
                      </label>
                      <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-slate-300">
                        {selectedCoin.symbol} • {selectedCoin.network}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0f19] px-3 py-2 focus-within:border-[#2f8bff]">
                      <input
                        id="withdraw-address-input"
                        type="text"
                        placeholder={`${tr("Enter", "Введите адрес")} ${selectedCoin.symbol} (${selectedCoin.network})`}
                        value={withdrawAddress}
                        onChange={(e) => setWithdrawAddress(e.target.value)}
                        className="w-full bg-transparent font-mono text-xs text-slate-100 placeholder-slate-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={handlePasteAddress}
                        className="shrink-0 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-bold text-slate-300 transition-all hover:bg-white/10 active:scale-95 cursor-pointer"
                      >
                        {tr("Paste", "Вставить")}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!turnstileToken || withdrawSubmitting || preparingFreeWithdraw}
                    className="mt-0.5 rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] py-3.5 text-sm font-bold text-white shadow-[0_6px_18px_rgba(29,123,245,0.32)] transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-45 cursor-pointer"
                  >
                    {preparingFreeWithdraw
                      ? tr("Checking...", "Проверка...")
                      : isWithdrawAmountValid
                        ? `${tr("Confirm Withdraw", "Подтвердить вывод")} • ${parsedWithdrawAmount.toFixed(2)} USDT`
                        : tr("Confirm Withdraw", "Подтвердить вывод")}
                  </button>

                  <div className="flex justify-center pt-0.5">
                    <div ref={turnstileRef} />
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={activeAdIdx !== null || withdrawSubmitting}
                    onClick={() => transitionToStep(2)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#141926] text-slate-200 hover:bg-[#1c2335] disabled:opacity-40 cursor-pointer"
                    aria-label="Back to withdraw details"
                  >
                    <IconChevronRight className="h-4 w-4 rotate-180" />
                  </button>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-white">
                        {tr("Free Withdraw", "Бесплатный вывод")}
                      </h3>
                      <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                        {completedAdsCount}/5 {tr("Ads", "Реклам")}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {tr(
                        "Watch 5 ads below to confirm your free withdraw request",
                        "Посмотрите 5 реклам ниже, чтобы подтвердить бесплатный вывод",
                      )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={activeAdIdx !== null || withdrawSubmitting}
                  onClick={closeSheet}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-[#141926] text-xs font-bold text-slate-200 hover:bg-[#1c2335] disabled:opacity-40 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Withdraw Summary + Progress */}
              <div className="rounded-2xl border border-white/12 bg-[#111624] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-400">
                    {tr("Withdraw Amount", "Сумма вывода")}
                  </span>
                  <span className="font-extrabold tabular-nums text-white">
                    {Number.isFinite(parsedWithdrawAmount) ? parsedWithdrawAmount.toFixed(2) : "0.00"} USDT{" "}
                    <span className="text-sky-400">({selectedCoin.symbol})</span>
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-emerald-400 to-emerald-500 transition-all duration-300"
                    style={{ width: `${(completedAdsCount / FREE_WITHDRAW_AD_COUNT) * 100}%` }}
                  />
                </div>
              </div>

              {/* 5 Ad Tasks List */}
              {adPromptMsg && (
                <div className="rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-2 text-center text-xs font-extrabold text-amber-300">
                  {adPromptMsg}
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                {adTasksDone.map((done, idx) => {
                  const isPlaying = activeAdIdx === idx;
                  const needsSecondWatch = !done && (adAttempts[idx] ?? 0) > 0;
                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-all ${
                        done
                          ? "border-emerald-400/35 bg-emerald-500/10"
                          : "border-white/10 bg-[#121622]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-extrabold shadow-sm ${
                            done
                              ? "bg-emerald-400 text-slate-950"
                              : "bg-gradient-to-br from-[#FFD75E] to-[#F0A320] text-[#0b0f1c]"
                          }`}
                        >
                          {done ? (
                            <IconCheck className="h-4 w-4" strokeWidth={3} />
                          ) : (
                            <svg
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              className="h-4 w-4"
                              aria-hidden
                            >
                              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                            </svg>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-white">
                            {tr(`Watch Ad #${idx + 1}`, `Реклама №${idx + 1}`)}
                          </p>
                          <p className={`text-[11px] ${needsSecondWatch ? "font-semibold text-amber-300" : "text-slate-400"}`}>
                            {done
                              ? tr("Completed", "Выполнено")
                              : needsSecondWatch
                                ? tr("Please click ads", "Пожалуйста, нажмите на рекламу")
                                : tr("Watch short ad task", "Посмотрите короткую рекламу")}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={done || activeAdIdx !== null || withdrawSubmitting}
                        onClick={() => handleWatchAdTask(idx)}
                        className={`shrink-0 rounded-xl px-4 py-2 text-xs font-extrabold transition-all active:scale-95 ${
                          done
                            ? "bg-emerald-400/20 text-emerald-300 cursor-default"
                            : "bg-gradient-to-b from-[#FFD75E] to-[#F0A320] text-[#0b0f1c] shadow-[0_3px_10px_rgba(240,163,32,0.3)] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                        }`}
                      >
                        {done
                          ? tr("Done", "Готово")
                          : isPlaying
                            ? tr("Loading...", "Загрузка...")
                            : tr("Watch", "Смотреть")}
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={completedAdsCount < FREE_WITHDRAW_AD_COUNT || withdrawSubmitting}
                onClick={submitFinalWithdraw}
                className="mt-1 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-sm font-extrabold text-slate-950 shadow-[0_6px_18px_rgba(16,185,129,0.3)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-45 cursor-pointer"
              >
                {withdrawSubmitting
                  ? tr("Confirming Withdraw...", "Подтверждение...")
                  : completedAdsCount >= FREE_WITHDRAW_AD_COUNT
                    ? tr("Confirm Withdraw Request", "Подтвердить вывод")
                    : tr(
                        `Watch ${FREE_WITHDRAW_AD_COUNT - completedAdsCount} More Ad${FREE_WITHDRAW_AD_COUNT - completedAdsCount === 1 ? "" : "s"}`,
                        `Осталось посмотреть: ${FREE_WITHDRAW_AD_COUNT - completedAdsCount}`,
                      )}
              </button>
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
  );
}
