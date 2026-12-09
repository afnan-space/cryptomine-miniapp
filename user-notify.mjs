const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBAPP_URL = (
  process.env.WEBAPP_URL ||
  "https://h1uee1gsi8j5xww3yx2jn4vv.201.18.210.151.sslip.io"
).replace(/\/+$/, "");

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function defaultAlertButtons(openPath = "") {
  const openUrl = openPath ? `${WEBAPP_URL}${openPath}` : WEBAPP_URL;
  return {
    inline_keyboard: [
      [
        { text: "🚀 Open Bot", web_app: { url: openUrl } },
        { text: "👥 Check Referral", web_app: { url: `${WEBAPP_URL}?tab=earn` } },
      ],
    ],
  };
}

async function sendUserBotMessage(telegramId, text, replyMarkup = undefined) {
  const uid = String(telegramId || "").trim();
  if (!BOT_TOKEN || !/^\d+$/.test(uid)) return false;
  try {
    const payload = {
      chat_id: uid,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

/**
 * Sent immediately when a referred user opens the Mini App and starts mining.
 * Intentionally has NO inline buttons as requested.
 */
export async function sendReferralJoinedSms({ referrerTelegramId, referredDisplay }) {
  const display = escapeHtml(referredDisplay || "New User");
  const text = [
    `👥 A user joined & started mining using your referral link: <b>${display}</b>`,
    ``,
    `🪙 You received <b>10 COINS</b>.`,
  ].join("\n");
  return sendUserBotMessage(referrerTelegramId, text);
}

/**
 * Sent once when user's Wallet balance reaches >= 0.10 USDT (resets if balance drops below 0.10).
 */
export async function sendWithdrawalAvailableSms({ telegramId, balanceUsdt }) {
  const bal = (Number(balanceUsdt) || 0).toFixed(4);
  const text = [
    `💸 <b>Withdrawal is available!</b>`,
    ``,
    `Your balance has reached <code>${bal} USDT</code>. You can withdraw your funds anytime!`,
  ].join("\n");
  return sendUserBotMessage(telegramId, text, defaultAlertButtons("?tab=wallet"));
}

/**
 * Sent once per cycle when active mining reaches >= 0.01 USDT.
 */
export async function sendMiningClaimAvailableSms({ telegramId, minedUsdt }) {
  const mined = (Number(minedUsdt) || 0).toFixed(4);
  const text = [
    `⛏️ <b>Mining Claim is available!</b>`,
    ``,
    `You have mined <code>${mined} USDT</code>. Open the bot to claim your reward!`,
  ].join("\n");
  return sendUserBotMessage(telegramId, text, defaultAlertButtons());
}

/**
 * Sent when the 24-hour mining session stops and awaits claim/restart.
 */
export async function sendMiningStoppedSms({ telegramId, minedUsdt }) {
  const mined = (Number(minedUsdt) || 0).toFixed(4);
  const text = [
    `⏸️ <b>Mining Stop, please claim!</b>`,
    ``,
    `Your 24-hour mining session has ended with <code>${mined} USDT</code> ready. Please claim to restart mining!`,
  ].join("\n");
  return sendUserBotMessage(telegramId, text, defaultAlertButtons());
}

/**
 * Sent immediately when a Relay deposit is confirmed and credited to the user's Deposit Balance.
 */
export async function sendDepositCreditedSms({
  telegramId,
  amountUsdt,
  coinSymbol = "USDT",
  network = "BEP20",
  depositBalanceUsdt = 0,
}) {
  const amt = (Number(amountUsdt) || 0).toFixed(2);
  const bal = (Number(depositBalanceUsdt) || 0).toFixed(2);
  const text = [
    `✅ <b>Deposit Credited!</b>`,
    ``,
    `➕ <b>+${amt} USDT</b> via <b>${escapeHtml(coinSymbol)} (${escapeHtml(network)})</b> has been added to your Deposit Balance.`,
    `💎 <b>Deposit Balance:</b> <code>${bal} USDT</code>`,
    ``,
    `Open the app to activate your miner now!`,
  ].join("\n");
  return sendUserBotMessage(telegramId, text, defaultAlertButtons("?tab=miners"));
}
