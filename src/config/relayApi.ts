const RELAY_API_KEY = "e116e930-b77a-40b2-bcd6-d75315f1129e";
const RELAY_QUOTE_URL = "https://api.relay.link/quote/v2";
const TREASURY_EVM_ADDRESS = "0x3e7e5beeaefa098367bf2c9d6bfd03f3b14b9542";
const BASE_CHAIN_ID = 8453;
const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export type SupportedCoinId = "usdt" | "ton" | "bnb";

interface RelayCoinConfig {
  originChainId: number;
  originCurrency: string;
  amount: string;
  originUser: string;
}

const RELAY_COIN_CONFIG: Record<SupportedCoinId, RelayCoinConfig> = {
  usdt: {
    originChainId: 56,
    originCurrency: "0x55d398326f99059ff775485246999027b3197955",
    amount: "3000000000000000000", // 3 USDT (18 decimals)
    originUser: TREASURY_EVM_ADDRESS,
  },
  ton: {
    originChainId: 224235520,
    originCurrency: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
    amount: "1000000000", // 1 TON (9 decimals)
    originUser: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
  },
  bnb: {
    originChainId: 56,
    originCurrency: "0x0000000000000000000000000000000000000000",
    amount: "10000000000000000", // 0.01 BNB (18 decimals)
    originUser: TREASURY_EVM_ADDRESS,
  },
};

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

function getStorageKey(coinId: SupportedCoinId): string {
  return `${DEPOSIT_SESSION_STORAGE_PREFIX}${coinId}`;
}

/**
 * Returns the currently active (unexpired) deposit session for a coin, or null if missing/expired.
 */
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

/**
 * Removes the cached deposit address session for a coin (on expiry or completion).
 */
export function clearRelayDepositSession(coinId: SupportedCoinId): void {
  try {
    window.localStorage.removeItem(getStorageKey(coinId));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns an active 10-minute deposit address for the selected coin, or requests
 * a fresh non-custodial deposit address from Relay.link /quote/v2 when expired/absent.
 */
export async function fetchRelayDepositAddress(
  coinId: SupportedCoinId,
  signal?: AbortSignal,
  options?: { forceNew?: boolean }
): Promise<RelayDepositResult> {
  if (!options?.forceNew) {
    const existing = getActiveRelayDepositSession(coinId);
    if (existing) {
      return existing;
    }
  } else {
    clearRelayDepositSession(coinId);
  }

  const cfg = RELAY_COIN_CONFIG[coinId];

  const response = await fetch(RELAY_QUOTE_URL, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": RELAY_API_KEY,
    },
    body: JSON.stringify({
      user: cfg.originUser,
      recipient: TREASURY_EVM_ADDRESS,
      originChainId: cfg.originChainId,
      destinationChainId: BASE_CHAIN_ID,
      originCurrency: cfg.originCurrency,
      destinationCurrency: BASE_USDC_ADDRESS,
      amount: cfg.amount,
      tradeType: "EXACT_INPUT",
      useDepositAddress: true,
      refundTo: cfg.originUser,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message || "Failed to generate Relay deposit address");
  }

  const depositAddress: string | undefined = data?.steps?.[0]?.depositAddress;
  if (!depositAddress) {
    throw new Error("Relay.link did not return a deposit address");
  }

  const checkEndpoint: string | undefined =
    data?.steps?.[0]?.items?.[0]?.check?.endpoint ??
    (data?.requestId ? `/intents/status/v3?requestId=${data.requestId}` : undefined);

  const parsedUsd = parseFloat(data?.details?.currencyOut?.amountUsd ?? "");
  const quotedAmountUsd = Number.isFinite(parsedUsd) && parsedUsd > 0 ? parsedUsd : 3;

  const createdAt = Date.now();
  const result: RelayDepositResult = {
    depositAddress,
    requestId: data?.requestId,
    checkEndpoint,
    quotedAmountUsd,
    createdAt,
    expiresAt: createdAt + RELAY_DEPOSIT_TTL_MS,
  };

  saveRelayDepositSession(coinId, result);
  return result;
}

/**
 * Polls Relay.link intent status for a pending deposit address.
 * Immediately stops without sending any network request once expiresAt has passed.
 */
export async function checkRelayDepositStatus(
  checkEndpoint: string,
  signal?: AbortSignal,
  expiresAt?: number
): Promise<RelayStatusResult> {
  if (typeof expiresAt === "number" && Date.now() >= expiresAt) {
    return { status: "expired" };
  }

  const url = checkEndpoint.startsWith("http")
    ? checkEndpoint
    : `https://api.relay.link${checkEndpoint}`;

  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: {
      "x-api-key": RELAY_API_KEY,
    },
  });

  if (!response.ok) {
    throw new Error("Failed to check deposit status");
  }

  const data = await response.json();
  const rawUsd = parseFloat(
    data?.details?.currencyOut?.amountUsd ?? data?.outTxs?.[0]?.amountUsd ?? ""
  );

  return {
    status: typeof data?.status === "string" ? data.status : "waiting",
    amountUsd: Number.isFinite(rawUsd) && rawUsd > 0 ? rawUsd : undefined,
  };
}
