import { getOrCreateDeviceId } from "../telegram/deviceId";

export class MultiAccountError extends Error {
  readonly code = "MULTI_ACCOUNT";
  readonly supportBot = "@ZORQAN_SUPPORT_BOT";
  constructor(message = "Multi-account detected") {
    super(message);
    this.name = "MultiAccountError";
  }
}

export type WithdrawGateCode = "DEPOSIT_REQUIRED" | "PLAN_2_REQUIRED" | "PURCHASE_PLAN_REQUIRED";

export class PurchasePlanRequiredError extends Error {
  readonly code: WithdrawGateCode;
  constructor(message = "Please purchase a plan", code: WithdrawGateCode = "PURCHASE_PLAN_REQUIRED") {
    super(message);
    this.name = "PurchasePlanRequiredError";
    this.code = code;
  }
}

export interface BoxReward {
  rewardType: "usdt" | "coins";
  rewardUsd: number;
  rewardCoins: number;
}

export type OpenedBoxEntry = number | BoxReward;

export interface DbUserProfile {
  telegramId: string;
  username: string | null;
  firstName: string | null;
  photoUrl: string | null;
  totalBalanceUsdt: number;
  depositBalanceUsdt: number;
  minedUsdt: number;
  miningRatePerSec: number;
  dailyYieldUsd: number;
  miningStarted: boolean;
  miningExpiresAt: string | null;
  miningCycleEndsAt: string | null;
  coins: number;
  giftBoxesAvailable: number;
  openedBoxes: Record<string, OpenedBoxEntry>;
  ownedMiners: Record<string, number>;
  referCode: string;
  referredBy: string | null;
  totalRefer: number;
  referralBonusUsdt: number;
  totalWithdrawnUsdt: number;
  hasDeposited: boolean;
  isPremium?: boolean;
  boxesOpenedCount?: number;
  dailyBoxesOpened?: number;
  withdrawCount?: number;
}

export interface DbTransactionItem {
  id: string;
  type: "deposit" | "withdraw" | "referral" | "mining" | "miner_buy" | "gift_box";
  title: string;
  amountUsdt: number;
  coinDelta: number;
  coinSymbol: string | null;
  network: string | null;
  address: string | null;
  status: string;
  createdAt: string;
}

export interface DbReferralItem {
  id: string;
  referredId: string;
  name: string;
  username: string;
  avatar: string | null;
  rewardEarned: number;
  spinsAwarded: number;
  coinsAwarded: number;
  commissionUsdt: number;
  status: string;
  createdAt: string;
}

export interface DbNotificationItem {
  id: string;
  category: "system" | "referral";
  titleEn: string;
  titleRu: string;
  bodyEn: string;
  bodyRu: string;
  unread: boolean;
  createdAt: string;
}

export interface ChannelItem {
  id: string;
  title: string;
  url: string;
  handle: string;
  joined: boolean;
  error?: string;
}

export interface ChannelStatus {
  verified: boolean;
  channels: ChannelItem[];
}

export interface HydratedUserState {
  user: DbUserProfile;
  history: DbTransactionItem[];
  referrals: DbReferralItem[];
  notifications: DbNotificationItem[];
  channelStatus?: ChannelStatus;
}

async function postApi<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const tgInitData =
    (typeof window !== "undefined" ? window.Telegram?.WebApp?.initData : undefined) || "";
  const deviceId = getOrCreateDeviceId();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tgInitData) {
    headers["X-Telegram-Init-Data"] = tgInitData;
  }
  if (deviceId) {
    headers["X-Device-Id"] = deviceId;
  }
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (
      res.status === 403 &&
      (data?.code === "DEPOSIT_REQUIRED" ||
        data?.code === "PLAN_2_REQUIRED" ||
        data?.code === "PURCHASE_PLAN_REQUIRED")
    ) {
      throw new PurchasePlanRequiredError(data?.error || "Please purchase a plan", data.code);
    }
    if (res.status === 403 && data?.code === "MULTI_ACCOUNT") {
      throw new MultiAccountError(data?.error || "Multi-account detected");
    }
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function syncUserState(payload: {
  telegramId: string;
  username?: string | null;
  firstName?: string | null;
  photoUrl?: string | null;
  startParam?: string | null;
  isPremium?: boolean;
  deviceId?: string | null;
}): Promise<HydratedUserState> {
  return postApi<HydratedUserState>("/api/user/sync", {
    ...payload,
    deviceId: payload.deviceId ?? getOrCreateDeviceId(),
  });
}

export function startMiningApi(
  telegramId: string,
  startParam?: string | null,
): Promise<{ state: HydratedUserState }> {
  return postApi("/api/mining/start", { telegramId, startParam: startParam ?? null });
}

export function collectMiningApi(
  telegramId: string,
): Promise<{ collected: number; state: HydratedUserState }> {
  return postApi("/api/mining/collect", { telegramId });
}

export function buyMinerApi(
  telegramId: string,
  machineId: string,
): Promise<{ state: HydratedUserState }> {
  return postApi("/api/miners/buy", { telegramId, machineId });
}

export function openBoxApi(
  telegramId: string,
  boxId: string,
): Promise<{
  rewardType: "usdt" | "coins";
  rewardUsd: number;
  rewardCoins: number;
  state: HydratedUserState;
}> {
  return postApi("/api/boxes/open", { telegramId, boxId });
}

export function resetBoxesApi(telegramId: string): Promise<{ state: HydratedUserState }> {
  return postApi("/api/boxes/reset", { telegramId });
}

export function creditDepositApi(payload: {
  telegramId: string;
  amountUsdt: number;
  coinSymbol: string;
  network: string;
  depositAddress?: string;
  txRef?: string;
}): Promise<{ state: HydratedUserState }> {
  return postApi("/api/wallet/deposit/credit", payload);
}

export function verifyChannelsApi(telegramId: string): Promise<ChannelStatus> {
  return postApi("/api/channels/verify", { telegramId });
}

export function prepareWithdrawApi(payload: {
  telegramId: string;
  coinSymbol: string;
  address: string;
  amount: number;
}): Promise<{ ok: boolean; amount: number; adsRequired: number }> {
  return postApi("/api/wallet/withdraw/prepare", payload);
}

export function recordWithdrawAdApi(telegramId: string): Promise<{ adsWatched: number }> {
  return postApi("/api/wallet/withdraw/ad-watched", { telegramId });
}

export function submitWithdrawApi(payload: {
  telegramId: string;
  coinSymbol: string;
  network: string;
  address: string;
  amount: number;
  minWithdraw: number;
}): Promise<{ amount: number; state: HydratedUserState }> {
  return postApi("/api/wallet/withdraw", payload);
}

export function saveDepositSessionApi(payload: {
  telegramId: string;
  coinId: string;
  depositAddress: string;
  requestId?: string;
  checkEndpoint?: string;
  quotedAmountUsd: number;
  expiresAt: number;
}): Promise<{ ok: boolean }> {
  return postApi("/api/deposit-session", payload);
}

export function expireDepositSessionApi(payload: {
  telegramId: string;
  coinId: string;
  depositAddress?: string;
}): Promise<{ ok: boolean }> {
  return postApi("/api/deposit-session/expire", payload);
}

export function markNotificationReadApi(
  telegramId: string,
  notificationId: string,
): Promise<{ state: HydratedUserState }> {
  return postApi("/api/notifications/read", { telegramId, notificationId });
}

export function markAllNotificationsReadApi(
  telegramId: string,
): Promise<{ state: HydratedUserState }> {
  return postApi("/api/notifications/read-all", { telegramId });
}

export interface LivePayoutItem {
  id: string;
  userMasked: string;
  addressMasked: string;
  amountUsdt: number;
  coinSymbol: string;
  network: string;
  txHash: string | null;
  bscScanUrl: string | null;
  createdAt: string;
}

export async function fetchLivePayoutsApi(): Promise<LivePayoutItem[]> {
  const res = await fetch("/api/payouts/live");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return Array.isArray(data?.payouts) ? (data.payouts as LivePayoutItem[]) : [];
}
