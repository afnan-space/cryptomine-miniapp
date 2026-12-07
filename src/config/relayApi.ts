import { getOrCreateDeviceId } from "../telegram/deviceId";

export type SupportedCoinId = "usdt" | "ton" | "bnb";

export const RELAY_DEPOSIT_TTL_MS = 10 * 60 * 1000; // 10 minutes

const DEPOSIT_SESSION_STORAGE_PREFIX = "cryptomine_relay_deposit_v1_";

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

function getStorageKey(coinId: SupportedCoinId): string {
  return `${DEPOSIT_SESSION_STORAGE_PREFIX}${coinId}`;
}

export function getActiveRelayDepositSession(coinId: SupportedCoinId): RelayDepositResult | null {
  try {
    const raw = window.localStorage.getItem(getStorageKey(coinId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RelayDepositResult>;
    if (
      typeof parsed?.depositAddress !== "string" ||
      !parsed.depositAddress ||
      typeof parsed?.expiresAt !== "number" ||
      Date.now() >= parsed.expiresAt
    ) {
      window.localStorage.removeItem(getStorageKey(coinId));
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

function saveRelayDepositSession(coinId: SupportedCoinId, session: RelayDepositResult): void {
  try {
    window.localStorage.setItem(getStorageKey(coinId), JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearRelayDepositSession(coinId: SupportedCoinId): void {
  try {
    window.localStorage.removeItem(getStorageKey(coinId));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchRelayDepositAddress(
  coinId: SupportedCoinId,
  signal?: AbortSignal,
  options?: { forceNew?: boolean; telegramId?: string },
): Promise<RelayDepositResult> {
  if (!options?.forceNew) {
    const existing = getActiveRelayDepositSession(coinId);
    if (existing) return existing;
  } else {
    clearRelayDepositSession(coinId);
  }

  const response = await fetch("/api/relay/quote", {
    method: "POST",
    signal,
    headers: getClientAuthHeaders(),
    body: JSON.stringify({
      telegramId: options?.telegramId || getFallbackTelegramId(),
      coinId,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || "Failed to generate deposit address");
  }

  const result: RelayDepositResult = {
    depositAddress: data.depositAddress,
    requestId: data.requestId,
    checkEndpoint: data.checkEndpoint,
    quotedAmountUsd: Number(data.quotedAmountUsd) || 3,
    createdAt: Number(data.createdAt) || Date.now(),
    expiresAt: Number(data.expiresAt) || Date.now() + RELAY_DEPOSIT_TTL_MS,
  };

  saveRelayDepositSession(coinId, result);
  return result;
}

export async function checkRelayDepositStatus(
  checkEndpoint: string,
  signal?: AbortSignal,
  expiresAt?: number,
  telegramId?: string,
): Promise<RelayStatusResult> {
  if (typeof expiresAt === "number" && Date.now() >= expiresAt) {
    return { status: "expired" };
  }

  const endpointPath = checkEndpoint.startsWith("https://api.relay.link")
    ? checkEndpoint.slice("https://api.relay.link".length)
    : checkEndpoint;

  const response = await fetch("/api/relay/status", {
    method: "POST",
    signal,
    headers: getClientAuthHeaders(),
    body: JSON.stringify({
      telegramId: telegramId || getFallbackTelegramId(),
      checkEndpoint: endpointPath,
    }),
  });

  if (!response.ok) {
    throw new Error("Failed to check deposit status");
  }

  const data = await response.json();
  return {
    status: typeof data?.status === "string" ? data.status : "waiting",
    amountUsd: typeof data?.amountUsd === "number" ? data.amountUsd : undefined,
  };
}
