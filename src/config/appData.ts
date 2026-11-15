/**
 * Central app data / demo configuration.
 *
 * ⚠️ SAMPLE DATA FOR UI DEVELOPMENT ONLY — balances below are mock values
 * and do NOT represent real money or on-chain state. Real deposits,
 * withdrawals, mining and referrals are not implemented yet.
 */

export const MINING_DATA = {
  /** Demo coin balance shown on the Home page. */
  balanceCoins: 1248.5,
  /** Demo conversion rate: 1 coin ≈ 0.01 USDT (mock, UI only). */
  coinToUsdtRate: 0.01,
} as const;

/** Demo rank badge shown under the username. */
export const USER_RANK = "Bronze Member";

/** Demo unread notifications count for the bell indicator. */
export const UNREAD_NOTIFICATIONS = 3;

export function formatCoins(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatUsdt(value: number): string {
  // Truncate (not round) so 1248.50 coins -> 12.48 USDT, matching the spec.
  const truncated = Math.floor(value * 100) / 100;
  return truncated.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
