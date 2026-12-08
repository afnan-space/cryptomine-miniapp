import { getOrCreateDeviceId } from "../telegram/deviceId";
import type { HydratedUserState } from "./api";

export type SupportedCoinId = "usdt" | "ton" | "bnb";

export const RELAY_DEPOSIT_TTL_MS = 10 * 60 * 1000; // 10 minutes

const DEPOSIT_SESSION_STORAGE_PREFIX = "cryptomine_relay_deposit_v2_";

export interface RelayDepositResult {
  depositAddress: string;
  requestId?: string;
  checkEndpoint?: string;
  quotedAmountUsd: number;
  createdAt: number;
  expiresAt: number;
}

export interface RelayStatusResult {
  status: string;
  amountUsd?: number;
  credited?: boolean;
  state?: HydratedUserState;
  failReason?: string;
  transientError?: boolean;
}

function getClientAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const tgInitData =
    (typeof window !== "undefined" ? window.Telegram?.WebApp?.initData : undefined) || "";
  if (tgInitData) {
    headers["X-Telegram-Init-Data"] = tgInitData;
  }
  const deviceId = getOrCreateDeviceId();
  if (deviceId) {
    headers["X-Device-Id"] = deviceId;
  }
  return headers;
}

function getFallbackTelegramId(): string {
  const tgId =
    typeof window !== "undefined"
      ? window.Telegram?.WebApp?.initDataUnsafe?.user?.id
      : undefined;
  if (tgId !== undefined && tgId !== null) return String(tgId);
  try {
    return (
      window.localStorage.getItem("cryptomine_browser_uid") ||
      window.localStorage.getItem("cryptomine_local_uid") ||
      "guest_miner"
    );
  } catch {
    return "guest_miner";
  }
}

function getStorageKey(coinId: SupportedCoinId, telegramId?: string): string {
  const uid = telegramId || getFallbackTelegramId();
  return `${DEPOSIT_SESSION_STORAGE_PREFIX}${uid}_${coinId}`;
}

export function getActiveRelayDepositSession(
  coinId: SupportedCoinId,
  telegramId?: string,
): RelayDepositResult | null {
  try {
    const raw = window.localStorage.getItem(getStorageKey(coinId, telegramId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RelayDepositResult>;
    if (
      typeof parsed?.depositAddress !== "string" ||
      !parsed.depositAddress ||
      typeof parsed?.expiresAt !== "number" ||
      Date.now() >= parsed.expiresAt
    ) {
      window.localStorage.removeItem(getStorageKey(coinId, telegramId));
      return null;
    }
    return {
      depositAddress: parsed.depositAddress,
      requestId: parsed.requestId,
      checkEndpoint: parsed.checkEndpoint,
      quotedAmountUsd:
        typeof parsed.quotedAmountUsd === "number" && parsed.quotedAmountUsd > 0
          ? parsed.quotedAmountUsd
          : 3,
      createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function saveRelayDepositSession(
  coinId: SupportedCoinId,
  session: RelayDepositResult,
  telegramId?: string,
): void {
  try {
    window.localStorage.setItem(getStorageKey(coinId, telegramId), JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearRelayDepositSession(coinId: SupportedCoinId, telegramId?: string): void {
  try {
    window.localStorage.removeItem(getStorageKey(coinId, telegramId));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchRelayDepositAddress(
  coinId: SupportedCoinId,
  signal?: AbortSignal,
  options?: { forceNew?: boolean; telegramId?: string },
): Promise<RelayDepositResult> {
  const uid = options?.telegramId || getFallbackTelegramId();
  if (!options?.forceNew) {
    const existing = getActiveRelayDepositSession(coinId, uid);
    if (existing) return existing;
  } else {
    clearRelayDepositSession(coinId, uid);
  }

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      const response = await fetch("/api/relay/quote", {
        method: "POST",
        signal,
        headers: getClientAuthHeaders(),
        body: JSON.stringify({
          telegramId: uid,
          coinId,
          forceNew: Boolean(options?.forceNew && attempt === 0),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.depositAddress) {
        const msg = data?.error || "Failed to generate deposit address";
        if ((response.status === 429 || response.status >= 500 || !data?.depositAddress) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw new Error(msg);
      }

      const result: RelayDepositResult = {
        depositAddress: data.depositAddress,
        requestId: data.requestId,
        checkEndpoint: data.checkEndpoint,
        quotedAmountUsd: Number(data.quotedAmountUsd) || 3,
        createdAt: Number(data.createdAt) || Date.now(),
        expiresAt: Number(data.expiresAt) || Date.now() + RELAY_DEPOSIT_TTL_MS,
      };

      saveRelayDepositSession(coinId, result, uid);
      return result;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      lastErr = err instanceof Error ? err : new Error("Failed to generate deposit address");
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr || new Error("Failed to generate deposit address");
}

export async function checkRelayDepositStatus(
  params: {
    depositAddress?: string;
    checkEndpoint?: string;
    coinId?: SupportedCoinId;
    coinSymbol?: string;
    network?: string;
    expiresAt?: number;
    telegramId?: string;
  },
  signal?: AbortSignal,
): Promise<RelayStatusResult> {
  if (typeof params.expiresAt === "number" && Date.now() >= params.expiresAt) {
    return { status: "expired" };
  }

  const endpointPath = params.checkEndpoint
    ? params.checkEndpoint.startsWith("https://api.relay.link")
      ? params.checkEndpoint.slice("https://api.relay.link".length)
      : params.checkEndpoint
    : undefined;

  try {
    const response = await fetch("/api/relay/status", {
      method: "POST",
      signal,
      headers: getClientAuthHeaders(),
      body: JSON.stringify({
        telegramId: params.telegramId || getFallbackTelegramId(),
        depositAddress: params.depositAddress,
        checkEndpoint: endpointPath,
        coinId: params.coinId,
        coinSymbol: params.coinSymbol,
        network: params.network,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { status: "waiting", transientError: true };
    }

    return {
      status: typeof data?.status === "string" ? data.status : "waiting",
      amountUsd: typeof data?.amountUsd === "number" ? data.amountUsd : undefined,
      credited: Boolean(data?.credited),
      state: data?.state,
      failReason: typeof data?.failReason === "string" ? data.failReason : undefined,
      transientError: Boolean(data?.transientError),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    return { status: "waiting", transientError: true };
  }
}
