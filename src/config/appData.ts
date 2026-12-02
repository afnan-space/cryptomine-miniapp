/**
 * Central app data / demo configuration.
 *
 * ⚠️ SAMPLE DATA FOR UI DEVELOPMENT ONLY — balances below are mock values
 * and do NOT represent real money or on-chain state. Real deposits,
 * withdrawals, mining and referrals are not implemented yet.
 */

export const MINING_DATA = {
  /** Demo starting USDT balance shown on the Home live-mining card. */
  balanceUsdt: 0.00025,
  /** Demo starting deposit balance shown on the Miners page. */
  depositBalanceUsdt: 200,
  /** Demo starting Mystery Gift Boxes / spins available. */
  giftBoxesAvailable: 3,
} as const;

/** Demo rank badge shown under the username. */
export const USER_RANK = "Bronze Member";

/** Demo unread notifications count for the bell indicator. */
export const UNREAD_NOTIFICATIONS = 3;

export function formatUsdt(value: number, decimals = 2): string {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
