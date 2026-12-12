import { buildWithdrawalNotificationView } from "./admin-notify.mjs";
import { sendPayoutChannelPost, sendUserWithdrawalReceipt } from "./receipt-generator.mjs";
import {
  adjustUserBalanceAdmin,
  adjustUserCoinsAdmin,
  adjustUserDepositBalanceAdmin,
  approveWithdrawalTx,
  createBroadcastJob,
  findUserForAdmin,
  getAdminDashboardStats,
  getBroadcastJobById,
  getBroadcastRecipientBatch,
  getBroadcastRecipientCount,
  getHotWalletBalances,
  getRunningBroadcastJob,
  getWithdrawalNotificationData,
  grantUserGiftBoxAdmin,
  initDb,
  listDepositsAdmin,
  listPendingWithdrawals,
  listUsersAdmin,
  listWithdrawalsAdmin,
  markBroadcastJobStatus,
  registerAdminChatId,
  rejectWithdrawalTx,
  setHotWalletAddress,
  toggleAutoPaymentEnabled,
  toggleUserBanAdmin,
  toggleUserMiningAdmin,
  toggleUserVipAdmin,
  updateBroadcastJobProgress,
} from "./db.mjs";

const ADMIN_BOT_TOKEN = process.env.ADMIN_BOT_TOKEN;
if (!ADMIN_BOT_TOKEN) {
  throw new Error("ADMIN_BOT_TOKEN environment variable is required");
}

const USER_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!USER_BOT_TOKEN) {
  throw new Error("TELEGRAM_BOT_TOKEN environment variable is required");
}

const PRIMARY_ADMIN_ID = "8829204942";
const parsedAdminIds = (process.env.ADMIN_ALLOWED_IDS || PRIMARY_ADMIN_ID)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const ADMIN_ALLOWED_IDS = new Set(parsedAdminIds.length > 0 ? parsedAdminIds : [PRIMARY_ADMIN_ID]);

const ADMIN_API = `https://api.telegram.org/bot${ADMIN_BOT_TOKEN}`;
const ADMIN_FILE_API = `https://api.telegram.org/file/bot${ADMIN_BOT_TOKEN}`;
const USER_API = `https://api.telegram.org/bot${USER_BOT_TOKEN}`;

/** Per-chat conversational state for Find User, Balance/Deposit/Coin/HotWallet edits, and Broadcast steps */
const chatStates = new Map();

/** Per-chat draft for multi-step Broadcast Builder */
const broadcastDrafts = new Map();

function isAuthorizedAdmin(userId, chatId = null, chatType = "private") {
  if (ADMIN_ALLOWED_IDS.size === 0) return false;
  if (chatType && chatType !== "private") return false;
  if (!userId || !ADMIN_ALLOWED_IDS.has(String(userId))) return false;
  if (chatId !== null && chatId !== undefined && String(chatId) !== String(userId)) return false;
  return true;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatUtcTimestamp(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "-";
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mo = String(date.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = date.getUTCFullYear();
  return `${hh}:${mm}:${ss} ${mo}/${dd}/${yyyy} UTC`;
}

function formatNum(num, decimals = 2) {
  const n = Number(num) || 0;
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatDurationMinutes(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s (${(totalSec / 60).toFixed(2)} min)`;
  return `${mins}m ${secs}s (${(totalSec / 60).toFixed(2)} min)`;
}

function buildProgressBar(percent, width = 16) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = Math.round((clamped / 100) * width);
  return `[${"█".repeat(filled)}${"░".repeat(width - filled)}] ${clamped}%`;
}

async function callAdminApi(method, body) {
  const res = await fetch(`${ADMIN_API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  return res.json();
}

async function notifyUserViaMainBot(telegramId, text, replyMarkup = undefined) {
  if (!/^\d+$/.test(String(telegramId))) return { ok: false, blocked: false };
  try {
    const payload = {
      chat_id: String(telegramId),
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    const res = await fetch(`${USER_API}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json();
    const desc = String(data?.description || "").toLowerCase();
    const blocked = /blocked|deactivated|chat not found|user is deleted|bot was blocked/.test(desc);
    const retryAfterSec =
      data?.error_code === 429 || res.status === 429
        ? Math.max(1, Number(data?.parameters?.retry_after) || 5)
        : 0;
    const transient = res.status >= 500 || Number(data?.error_code) >= 500;
    return { ok: Boolean(data?.ok), blocked, retryAfterSec, transient };
  } catch {
    return { ok: false, blocked: false, retryAfterSec: 0, transient: true };
  }
}

async function sendBroadcastPhotoToUser(telegramId, draft) {
  if (!/^\d+$/.test(String(telegramId))) return { ok: false, blocked: false };
  try {
    const replyMarkup =
      draft.buttons && draft.buttons.length > 0 ? { inline_keyboard: draft.buttons } : undefined;
    const caption = draft.text ? draft.text.slice(0, 1024) : undefined;

    if (draft.userBotPhotoFileId) {
      const payload = {
        chat_id: String(telegramId),
        photo: draft.userBotPhotoFileId,
        parse_mode: "HTML",
      };
      if (caption) payload.caption = caption;
      if (replyMarkup) payload.reply_markup = replyMarkup;
      const res = await fetch(`${USER_API}/sendPhoto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const data = await res.json();
      const desc = String(data?.description || "").toLowerCase();
      const retryAfterSec =
        data?.error_code === 429 || res.status === 429
          ? Math.max(1, Number(data?.parameters?.retry_after) || 5)
          : 0;
      const transient = res.status >= 500 || Number(data?.error_code) >= 500;
      return {
        ok: Boolean(data?.ok),
        blocked: /blocked|deactivated|chat not found|user is deleted|bot was blocked/.test(desc),
        retryAfterSec,
        transient,
      };
    }

    const form = new FormData();
    form.append("chat_id", String(telegramId));
    form.append(
      "photo",
      new Blob([draft.photoBytes], { type: draft.photoMime || "image/jpeg" }),
      draft.photoFilename || "broadcast.jpg",
    );
    if (caption) {
      form.append("caption", caption);
      form.append("parse_mode", "HTML");
    }
    if (replyMarkup) {
      form.append("reply_markup", JSON.stringify(replyMarkup));
    }

    const res = await fetch(`${USER_API}/sendPhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    const data = await res.json();
    if (data?.ok && Array.isArray(data.result?.photo) && data.result.photo.length > 0) {
      draft.userBotPhotoFileId = data.result.photo[data.result.photo.length - 1].file_id;
    }
    const desc = String(data?.description || "").toLowerCase();
    const retryAfterSec =
      data?.error_code === 429 || res.status === 429
        ? Math.max(1, Number(data?.parameters?.retry_after) || 5)
        : 0;
    const transient = res.status >= 500 || Number(data?.error_code) >= 500;
    return {
      ok: Boolean(data?.ok),
      blocked: /blocked|deactivated|chat not found|user is deleted|bot was blocked/.test(desc),
      retryAfterSec,
      transient,
    };
  } catch {
    return { ok: false, blocked: false, retryAfterSec: 0, transient: true };
  }
}

async function buildDashboardView() {
  const stats = await getAdminDashboardStats();
  const autoEmoji = stats.autoPaymentEnabled ? "🟢" : "🔴";
  const autoLabel = stats.autoPaymentEnabled
    ? "ON ($0.10–$0.15 Auto)"
    : "OFF (Manual Approval)";

  const text = [
    `👑 <b>ZORQAN — ADMIN DASHBOARD</b> 👑`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `📊 <b>System Global Overview:</b>`,
    `👥 Total Registered Users: <code>${stats.totalUsers}</code> (Telegram: <code>${stats.telegramUsers}</code>)`,
    `🛡️ Multi-Account Policy: <code>Allowed (All Users Active)</code>`,
    `💵 Total Available Balance: <code>${formatNum(stats.totalAvailableBalance, 4)}</code> USDT`,
    `📥 Total Deposited Capital: <code>${formatNum(stats.totalDepositedCapital, 2)}</code> USDT (<code>${stats.totalCoins.toLocaleString("en-US")}</code> Coins)`,
    `📤 Total Paid Out / Withdrawn: <code>${formatNum(stats.totalWithdrawn, 4)}</code> USDT`,
    ``,
    `⚡ <b>Operations &amp; Ecosystem:</b>`,
    `🤖 Auto Payment Mode: ${autoEmoji} <code>${autoLabel}</code>`,
    `⏳ Pending Withdrawal Approvals: <code>${stats.pendingWithdrawalsCount} requests waiting</code>`,
    `🎰 Total Lucky Spins Played: <code>${stats.totalBoxesPlayed}</code>`,
    `📥 Deposit Transactions: <code>${stats.creditedDeposits} credited / ${stats.totalDepositAttempts} total</code>`,
    `📤 Withdrawal Transactions: <code>${stats.totalWithdrawals}</code>`,
    ``,
    `🕒 <i>Updated: ${formatUtcTimestamp()}</i>`,
    ``,
    `👇 <b>Select an option below to manage the platform:</b>`,
  ].join("\n");

  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: `⚡ Auto Payment: ${autoEmoji} ${stats.autoPaymentEnabled ? "ON" : "OFF"}`,
          callback_data: "adm:toggle_autopay",
        },
      ],
      [
        {
          text: `🚨 Pending Approvals (${stats.pendingWithdrawalsCount})`,
          callback_data: "adm:pending:0",
        },
        {
          text: `🔍 Find User`,
          callback_data: "adm:find_user",
        },
      ],
      [
        {
          text: `👥 User List (Recent 10)`,
          callback_data: "adm:users:0",
        },
        {
          text: `📤 All Withdrawals`,
          callback_data: "adm:withdrawals:0",
        },
      ],
      [
        {
          text: `📥 Recent Deposits`,
          callback_data: "adm:deposits:0",
        },
        {
          text: `📊 Financial Analytics`,
          callback_data: "adm:analytics",
        },
      ],
      [
        {
          text: `👑 VIP Users`,
          callback_data: "adm:vip:0",
        },
        {
          text: `💰 Fund`,
          callback_data: "adm:fund",
        },
      ],
      [
        {
          text: `📢 Broadcast Message`,
          callback_data: "adm:broadcast",
        },
        {
          text: `🔄 Refresh Dashboard`,
          callback_data: "adm:refresh",
        },
      ],
    ],
  };

  return { text, replyMarkup };
}

async function sendOrEditScreen(chatId, messageId, text, replyMarkup) {
  if (messageId) {
    const res = await callAdminApi("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: replyMarkup,
    });
    if (res?.ok) return res.result;
    if (String(res?.description || "").includes("message is not modified")) return null;
  }
  const sent = await callAdminApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: replyMarkup,
  });
  return sent?.result || null;
}

async function showDashboard(chatId, messageId = null) {
  const { text, replyMarkup } = await buildDashboardView();
  await sendOrEditScreen(chatId, messageId, text, replyMarkup);
}

async function showPendingApprovals(chatId, messageId, page = 0) {
  const limit = 10;
  const offset = Math.max(0, page) * limit;
  const { items, total } = await listPendingWithdrawals(limit, offset);

  const lines = [
    `🚨 <b>PENDING WITHDRAWAL APPROVALS (${total})</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];

  const keyboard = [];
  if (items.length === 0) {
    lines.push("", "✅ <i>No pending withdrawal requests right now.</i>");
  } else {
    for (const item of items) {
      const nameStr = item.first_name ? escapeHtml(item.first_name) : "User";
      const usernameStr = item.username ? `@${escapeHtml(item.username)}` : "No Username";
      lines.push(
        "",
        `🔹 <b>#${item.id}</b> • ${nameStr} (${usernameStr})`,
        `🆔 UID: <code>${escapeHtml(item.telegram_id)}</code> • 🕒 ${formatUtcTimestamp(item.created_at)}`,
        `💵 Amount: <code>${formatNum(item.amount_usdt, 4)} USDT</code> (${escapeHtml(item.coin_symbol || "USDT")} • ${escapeHtml(item.network || "BEP20")})`,
        `📍 Address: <code>${escapeHtml(item.address || "-")}</code>`,
      );
      keyboard.push([
        { text: `✅ Approve #${item.id}`, callback_data: `adm:wd_approve:${item.id}:${page}` },
        { text: `❌ Reject #${item.id}`, callback_data: `adm:wd_reject:${item.id}:${page}` },
        { text: `👤 Profile`, callback_data: `adm:inspect:${item.telegram_id}` },
      ]);
    }
  }

  const navRow = [];
  if (page > 0) navRow.push({ text: "◀️ Prev", callback_data: `adm:pending:${page - 1}` });
  if (offset + items.length < total) navRow.push({ text: "Next ▶️", callback_data: `adm:pending:${page + 1}` });
  if (navRow.length > 0) keyboard.push(navRow);

  keyboard.push([
    { text: "🔄 Refresh", callback_data: `adm:pending:${page}` },
    { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
  ]);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showUserList(chatId, messageId, page = 0, vipOnly = false) {
  const limit = 10;
  const offset = Math.max(0, page) * limit;
  const { items, total } = await listUsersAdmin(limit, offset, vipOnly);

  const title = vipOnly
    ? `👑 <b>TOP 10 DEPOSIT VIP USERS (${total})</b>`
    : `👥 <b>RECENT 10 REGISTERED USERS (${total})</b>`;
  const lines = [title, `━━━━━━━━━━━━━━━━━━━━`];
  const keyboard = [];

  if (items.length === 0) {
    lines.push("", "<i>No users found.</i>");
  } else {
    items.forEach((u, idx) => {
      const rank = offset + idx + 1;
      const usernameTag = u.username ? `@${escapeHtml(u.username)}` : escapeHtml(u.first_name || "NoName");
      const isEffBanned = Boolean(u.is_banned);
      const statusDot = isEffBanned ? "🔴" : "🟢";
      if (vipOnly) {
        lines.push(
          `${rank}. 👑 ${usernameTag} (<code>${escapeHtml(u.telegram_id)}</code>) ${statusDot}`,
          `   💎 Dep: <code>${formatNum(u.deposit_balance_usdt, 2)} USDT</code> | 💵 Bal: <code>${formatNum(u.total_balance_usdt, 4)}</code> | 🪙 <code>${u.coins}</code>`,
        );
      } else {
        lines.push(
          `${rank}. ${u.has_deposited ? "👑" : "👤"} ${usernameTag} (<code>${escapeHtml(u.telegram_id)}</code>) ${statusDot}`,
          `   💵 Bal: <code>${formatNum(u.total_balance_usdt, 4)}</code> | 💎 Dep: <code>${formatNum(u.deposit_balance_usdt, 2)}</code> | 🪙 <code>${u.coins}</code> | 👥 <code>${u.total_refer}</code>`,
        );
      }
      keyboard.push([
        {
          text: `🔍 #${rank} ${u.username ? "@" + u.username : u.first_name || u.telegram_id}`,
          callback_data: `adm:inspect:${u.telegram_id}`,
        },
      ]);
    });
  }

  const prefix = vipOnly ? "adm:vip" : "adm:users";
  const navRow = [];
  if (page > 0) navRow.push({ text: "◀️ Prev", callback_data: `${prefix}:${page - 1}` });
  if (offset + items.length < total) navRow.push({ text: "Next ▶️", callback_data: `${prefix}:${page + 1}` });
  if (navRow.length > 0) keyboard.push(navRow);

  keyboard.push([
    { text: "🔄 Refresh", callback_data: `${prefix}:${page}` },
    { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
  ]);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showUserDetail(chatId, messageId, queryOrId) {
  const found = await findUserForAdmin(queryOrId);
  if (!found) {
    await sendOrEditScreen(
      chatId,
      messageId,
      `❌ User <code>${escapeHtml(queryOrId)}</code> not found in Neon DB.`,
      {
        inline_keyboard: [
          [{ text: "🔍 Search Again", callback_data: "adm:find_user" }],
          [{ text: "⬅️ Back to Dashboard", callback_data: "adm:refresh" }],
        ],
      },
    );
    return;
  }

  const { user: u, dailyYieldUsd, withdrawCount, depositCount, totalDepositedUsdt } = found;
  const displayName = escapeHtml(u.first_name || u.username || "User");
  const handle = u.username ? `@${escapeHtml(u.username)}` : "No Username";
  const minersCount = Object.values(u.owned_miners || {}).filter((v) => Number(v) > 0).length;
  const isManualBanned = Boolean(u.is_banned);
  const isEffectivelyBanned = isManualBanned;
  const statusText = isManualBanned ? "🔴 Banned" : "🟢 Active";
  const vipText = u.has_deposited ? "👑 VIP" : "🥉 Standard";

  const lines = [
    `👤 <b>USER PROFILE • ${escapeHtml(u.telegram_id)}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🪪 Name: <b>${displayName}</b> (${handle})`,
    `🛡️ Status: ${statusText} | ${vipText}`,
    ``,
    `💰 <b>Wallet &amp; Activity</b>`,
    `• 💵 USDT Balance: <code>${formatNum(u.total_balance_usdt, 6)} USDT</code>`,
    `• 💎 Deposit Balance: <code>${formatNum(u.deposit_balance_usdt, 2)} USDT</code>`,
    `• 🪙 Coins Balance: <code>${Number(u.coins || 0).toLocaleString("en-US")}</code> (<code>+${formatNum((Number(u.coins) || 0) * 0.00005, 4)} USDT/d</code>)`,
    `• ⛏️ Live Mined: <code>${formatNum(u.mined_usdt, 6)} USDT</code> (${u.mining_started ? `🟢 ${formatNum(dailyYieldUsd, 4)}/d` : "🔴 Stopped"})`,
    `• 🎁 Gift Boxes: <code>${u.gift_boxes_available}</code> | ⛏️ Paid Miners: <code>${minersCount}</code>`,
    `• 📅 Check-ins: <code>${u.last_checkin_day || 0}</code> | 🤝 Referrals: <code>${u.total_refer}</code> (Bonus: <code>${formatNum(u.referral_bonus_usdt, 2)} USDT</code>)`,
    ``,
    `📊 <b>Deposits &amp; Withdrawals</b>`,
    `• 📥 Total Deposits: <code>$${formatNum(totalDepositedUsdt, 2)}</code> (<code>${depositCount}x</code>)`,
    `• 📤 Total Withdrawals: <code>$${formatNum(u.total_withdrawn_usdt, 4)}</code> (<code>${withdrawCount}x</code>)`,
    ``,
    `🕒 <i>Joined: ${formatUtcTimestamp(u.created_at)}</i>`,
  ];

  const keyboard = [
    [
      { text: "➕ Add USDT Balance", callback_data: `adm:u_add_bal:${u.telegram_id}` },
      { text: "➖ Deduct USDT", callback_data: `adm:u_sub_bal:${u.telegram_id}` },
    ],
    [
      { text: "🪙 Add/Sub Coins", callback_data: `adm:u_coins:${u.telegram_id}` },
      { text: "💎 Add/Sub Deposit Bal", callback_data: `adm:u_dep_bal:${u.telegram_id}` },
    ],
    [
      { text: u.has_deposited ? "🥉 Remove VIP" : "👑 Make VIP", callback_data: `adm:u_vip:${u.telegram_id}` },
      { text: "🎁 +1 Gift Box", callback_data: `adm:u_add_box:${u.telegram_id}` },
    ],
    [
      {
        text: u.mining_started ? "⏸️ Stop Mining" : "▶️ Start Mining",
        callback_data: `adm:u_mining:${u.telegram_id}`,
      },
      {
        text: isEffectivelyBanned ? "✅ Unban User" : "🚫 Ban User",
        callback_data: `adm:u_ban:${u.telegram_id}:profile`,
      },
    ],
    [
      { text: "🔄 Refresh", callback_data: `adm:inspect:${u.telegram_id}` },
      { text: "⬅️ Back to Dashboard", callback_data: "adm:refresh" },
    ],
  ];

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showWithdrawals(chatId, messageId, page = 0, filterStatus = "Completed") {
  const limit = 10;
  const offset = Math.max(0, page) * limit;
  const dbStatus = filterStatus === "ALL" ? null : filterStatus;
  const { items, total } = await listWithdrawalsAdmin(limit, offset, dbStatus);

  const heading =
    filterStatus === "Completed"
      ? `✅ <b>RECENT APPROVED WITHDRAWALS (${total})</b>`
      : `📤 <b>ALL WITHDRAWALS (${total})</b>`;
  const lines = [heading, `━━━━━━━━━━━━━━━━━━━━`];

  const keyboard = [];
  if (items.length === 0) {
    lines.push("", "<i>No withdrawal transactions found for this filter.</i>");
  } else {
    items.forEach((tx, idx) => {
      const rank = offset + idx + 1;
      const icon = tx.status === "Completed" ? "✅" : tx.status === "Rejected" ? "❌" : "⏳";
      const tag = tx.username
        ? `@${escapeHtml(tx.username)}`
        : escapeHtml(tx.first_name || tx.telegram_id);
      lines.push(
        `${rank}. ${icon} <b>#${tx.id}</b> • ${tag} (<code>${escapeHtml(tx.telegram_id)}</code>)`,
        `   💵 <code>${formatNum(tx.amount_usdt, 4)} USDT</code> (${escapeHtml(tx.coin_symbol || "USDT")} ${escapeHtml(tx.network || "")}) • 🕒 ${formatUtcTimestamp(tx.created_at)}`,
        `   📍 <code>${escapeHtml(tx.address || "-")}</code>`,
      );
    });
  }

  const filterKey = filterStatus === "Completed" ? "Completed" : "ALL";
  const navRow = [];
  if (page > 0) navRow.push({ text: "◀️ Prev", callback_data: `adm:withdrawals:${page - 1}:${filterKey}` });
  if (offset + items.length < total) {
    navRow.push({ text: "Next ▶️", callback_data: `adm:withdrawals:${page + 1}:${filterKey}` });
  }
  if (navRow.length > 0) keyboard.push(navRow);

  keyboard.push([
    {
      text: filterStatus === "Completed" ? "📜 View All Statuses" : "✅ Approved Only (Recent 10)",
      callback_data: `adm:withdrawals:0:${filterStatus === "Completed" ? "ALL" : "Completed"}`,
    },
    { text: "🚨 Pending Only", callback_data: "adm:pending:0" },
  ]);
  keyboard.push([
    { text: "🔄 Refresh", callback_data: `adm:withdrawals:${page}:${filterKey}` },
    { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
  ]);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showDeposits(chatId, messageId, page = 0) {
  const limit = 10;
  const offset = Math.max(0, page) * limit;
  const { items, total } = await listDepositsAdmin(limit, offset);

  const lines = [`📥 <b>RECENT 10 DEPOSITS (${total})</b>`, `━━━━━━━━━━━━━━━━━━━━`];
  if (items.length === 0) {
    lines.push("", "<i>No credited deposits yet.</i>");
  } else {
    items.forEach((tx, idx) => {
      const rank = offset + idx + 1;
      const tag = tx.username
        ? `@${escapeHtml(tx.username)}`
        : escapeHtml(tx.first_name || tx.telegram_id);
      lines.push(
        `${rank}. ✅ <b>#${tx.id}</b> ${tag} (<code>${escapeHtml(tx.telegram_id)}</code>)`,
        `   💎 <code>+${formatNum(tx.amount_usdt, 2)} USDT</code> (${escapeHtml(tx.coin_symbol || "USDT")} ${escapeHtml(tx.network || "")}) • 🕒 ${formatUtcTimestamp(tx.created_at)}`,
      );
    });
  }

  const keyboard = [];
  const navRow = [];
  if (page > 0) navRow.push({ text: "◀️ Prev", callback_data: `adm:deposits:${page - 1}` });
  if (offset + items.length < total) navRow.push({ text: "Next ▶️", callback_data: `adm:deposits:${page + 1}` });
  if (navRow.length > 0) keyboard.push(navRow);

  keyboard.push([
    { text: "🔄 Refresh", callback_data: `adm:deposits:${page}` },
    { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
  ]);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showAnalytics(chatId, messageId) {
  const [s, hw] = await Promise.all([getAdminDashboardStats(), getHotWalletBalances()]);
  const netFlow = s.totalDepositedCapital - s.totalWithdrawn;

  const text = [
    `📊 <b>FINANCIAL ANALYTICS</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📥 Today Deposits: <code>${formatNum(s.todayDeposits, 2)} USDT</code>`,
    `📤 Today Withdrawals: <code>${formatNum(s.todayWithdrawals, 2)} USDT</code>`,
    ``,
    `💰 Total Deposited Capital: <code>${formatNum(s.totalDepositedCapital, 2)} USDT</code>`,
    `📤 Total Withdrawn: <code>${formatNum(s.totalWithdrawn, 4)} USDT</code>`,
    `📈 Net Platform Cashflow: <code>${formatNum(netFlow, 2)} USDT</code>`,
    `⏳ Pending Withdrawals Liability: <code>${formatNum(s.pendingWithdrawUsdt, 4)} USDT</code>`,
    ``,
    `💼 <b>Hot Wallet Balance (Payouts):</b>`,
    `• 💵 USDT Balance: <code>${formatNum(hw.usdtBalance, 4)} USDT</code>`,
    `• ⛽ BNB Gas Fee: <code>${formatNum(hw.bnbBalance, 4)} BNB</code>`,
    `• 📍 Address: <code>${hw.configured ? escapeHtml(hw.address) : "Not Configured Yet"}</code>`,
    ``,
    `👥 Total Referrals Tracked: <code>${s.totalRefers}</code>`,
    `💸 Referral Commissions Paid: <code>${formatNum(s.totalReferralBonus, 4)} USDT</code>`,
    `🪙 Total Coins Issued: <code>${s.totalCoins.toLocaleString("en-US")}</code>`,
    `⚡ Daily Coin Yield Liability: <code>${formatNum(s.dailyCoinLiability, 4)} USDT/day</code>`,
    `⛏️ Active Starters: <code>${s.activeStarters}</code> | Paid Miners Bought: <code>${s.totalMinersBought}</code>`,
    `👑 VIP Depositors: <code>${s.vipUsers}</code>`,
  ].join("\n");

  await sendOrEditScreen(chatId, messageId, text, {
    inline_keyboard: [
      [
        { text: "💰 Fund & Hot Wallet", callback_data: "adm:fund" },
        { text: "🔄 Refresh", callback_data: "adm:analytics" },
      ],
      [{ text: "⬅️ Dashboard", callback_data: "adm:refresh" }],
    ],
  });
}

async function showFund(chatId, messageId) {
  const [s, hw] = await Promise.all([getAdminDashboardStats(), getHotWalletBalances()]);
  const autoEmoji = s.autoPaymentEnabled ? "🟢" : "🔴";

  const text = [
    `💰 <b>FUND &amp; HOT WALLET STATUS</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🔑 <b>Signer Status:</b> ${hw.signerConnected ? "🟢 Connected (Auto &amp; Manual Pay Active)" : "🟡 Read-Only Address"}`,
    `💼 <b>Hot Wallet Address (BSC BEP20):</b>`,
    `<code>${hw.configured ? escapeHtml(hw.address) : "Not Configured Yet (Tap Set Hot Wallet below)"}</code>`,
    ``,
    `📊 <b>Hot Wallet Live Balances:</b>`,
    `• 💵 Hot Wallet USDT Balance: <code>${formatNum(hw.usdtBalance, 4)} USDT</code>`,
    `• ⛽ Fee Balance (BNB): <code>${formatNum(hw.bnbBalance, 4)} BNB</code>`,
    ...(hw.error ? [`• ⚠️ <i>Status: ${escapeHtml(hw.error)}</i>`] : []),
    ``,
    `📤 <b>Payout Summary:</b>`,
    `• ✅ Total Paid Out / Withdrawn: <code>${formatNum(s.totalWithdrawn, 4)} USDT</code>`,
    `• 🧾 Total Withdrawals Recorded: <code>${s.totalWithdrawals}</code>`,
    `• 🚨 Pending Withdrawals: <code>${s.pendingWithdrawalsCount} requests</code> (<code>${formatNum(s.pendingWithdrawUsdt, 4)} USDT</code>)`,
    `• 🤖 Auto Payment Mode: ${autoEmoji} <code>${s.autoPaymentEnabled ? "ON ($0.10–$0.15)" : "OFF (Manual)"}</code>`,
    ``,
    `🕒 <i>Updated: ${formatUtcTimestamp()}</i>`,
  ].join("\n");

  await sendOrEditScreen(chatId, messageId, text, {
    inline_keyboard: [
      [
        { text: "⚙️ Set / Update Hot Wallet", callback_data: "adm:set_hotwallet" },
        {
          text: `⚡ Auto Pay: ${autoEmoji} ${s.autoPaymentEnabled ? "ON" : "OFF"}`,
          callback_data: "adm:toggle_autopay_fund",
        },
      ],
      [
        { text: "🚨 Pending Approvals", callback_data: "adm:pending:0" },
        { text: "📤 Approved Withdrawals", callback_data: "adm:withdrawals:0:Completed" },
      ],
      [
        { text: "🔄 Refresh Fund", callback_data: "adm:fund" },
        { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
      ],
    ],
  });
}

function getOrCreateBroadcastDraft(chatId) {
  let draft = broadcastDrafts.get(chatId);
  if (!draft) {
    draft = {
      photoAdminFileId: null,
      photoBytes: null,
      photoMime: "image/jpeg",
      photoFilename: "broadcast.jpg",
      userBotPhotoFileId: null,
      text: "",
      buttons: [],
      pendingBtnName: null,
    };
    broadcastDrafts.set(chatId, draft);
  }
  return draft;
}

async function showBroadcastStep1(chatId, messageId, reset = false) {
  if (reset) {
    broadcastDrafts.delete(chatId);
  }
  const draft = getOrCreateBroadcastDraft(chatId);
  chatStates.set(chatId, { action: "bc_content" });

  const hasPhoto = Boolean(draft.photoAdminFileId);
  const hasText = Boolean(draft.text && draft.text.trim());
  const textSnippet = hasText
    ? escapeHtml(draft.text.trim().slice(0, 140)) + (draft.text.trim().length > 140 ? "..." : "")
    : "<i>None</i>";

  const lines = [
    `📢 <b>BROADCAST BUILDER — STEP 1</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `Send a <b>Picture</b>, an <b>SMS / Text Message</b>, or <b>both</b> (you can send a Picture with caption, or send Picture first then Text).`,
    ``,
    `🖼️ Picture: ${hasPhoto ? "✅ Ready" : "⬜ Not added"}`,
    `💬 Text: ${hasText ? "✅ Ready" : "⬜ Not added"}`,
    hasText ? `📝 Preview: <i>${textSnippet}</i>` : ``,
    ``,
    `Once ready, tap <b>Next</b> below to add buttons or preview.`,
  ].filter(Boolean);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), {
    inline_keyboard: [
      [{ text: "➡️ Next (Add Button / Preview)", callback_data: "adm:bc_next" }],
      [
        { text: "🗑️ Clear Content", callback_data: "adm:bc_reset" },
        { text: "❌ Cancel", callback_data: "adm:cancel" },
      ],
    ],
  });
}

async function showBroadcastHub(chatId, messageId) {
  const draft = getOrCreateBroadcastDraft(chatId);
  chatStates.delete(chatId);

  const hasPhoto = Boolean(draft.photoAdminFileId);
  const hasText = Boolean(draft.text && draft.text.trim());
  const btnList = (draft.buttons || []).flat();

  const lines = [
    `📢 <b>BROADCAST BUILDER — BUTTONS &amp; PREVIEW</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🖼️ Picture: ${hasPhoto ? "✅ Attached" : "⬜ None"}`,
    `💬 Text: ${hasText ? `✅ ${draft.text.trim().length} chars` : "⬜ None"}`,
    `🔗 Buttons Added: <code>${btnList.length}</code>`,
  ];

  if (btnList.length > 0) {
    lines.push("");
    btnList.forEach((b, i) => {
      lines.push(`${i + 1}. <b>${escapeHtml(b.text)}</b> → <code>${escapeHtml(b.url)}</code>`);
    });
  }

  lines.push("", `Choose an action:`);

  const keyboard = [
    [
      { text: "➕ Add Button", callback_data: "adm:bc_add_btn" },
      { text: "👁️ Preview", callback_data: "adm:bc_preview" },
    ],
  ];

  if (btnList.length > 0) {
    keyboard.push([
      { text: "🗑️ Clear Buttons", callback_data: "adm:bc_clear_btns" },
      { text: "✏️ Edit Content", callback_data: "adm:bc_edit" },
    ]);
  } else {
    keyboard.push([
      { text: "✏️ Edit Content", callback_data: "adm:bc_edit" },
      { text: "❌ Cancel", callback_data: "adm:cancel" },
    ]);
  }

  keyboard.push([
    { text: "🚀 Launch Now", callback_data: "adm:bc_launch" },
    { text: "⬅️ Dashboard", callback_data: "adm:refresh" },
  ]);

  await sendOrEditScreen(chatId, messageId, lines.join("\n"), { inline_keyboard: keyboard });
}

async function showBroadcastPreview(chatId) {
  const draft = getOrCreateBroadcastDraft(chatId);
  const hasPhoto = Boolean(draft.photoAdminFileId);
  const hasText = Boolean(draft.text && draft.text.trim());

  if (!hasPhoto && !hasText) {
    await callAdminApi("sendMessage", {
      chat_id: chatId,
      text: "⚠️ Send a Picture or Text message first before previewing.",
    });
    return;
  }

  const replyMarkup =
    draft.buttons && draft.buttons.length > 0 ? { inline_keyboard: draft.buttons } : undefined;

  if (hasPhoto) {
    const payload = {
      chat_id: chatId,
      photo: draft.photoAdminFileId,
      parse_mode: "HTML",
    };
    if (hasText) payload.caption = draft.text.slice(0, 1024);
    if (replyMarkup) payload.reply_markup = replyMarkup;
    await callAdminApi("sendPhoto", payload);
  } else {
    const payload = {
      chat_id: chatId,
      text: draft.text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    await callAdminApi("sendMessage", payload);
  }

  const recipientCount = await getBroadcastRecipientCount();
  const btnCount = (draft.buttons || []).flat().length;
  const estSeconds = Math.max(1, Math.ceil(recipientCount * 0.048));

  const launchCard = [
    `🚀 <b>READY TO LAUNCH BROADCAST</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👥 Target Users: <code>${recipientCount}</code>`,
    `🖼️ Photo: <code>${hasPhoto ? "Yes" : "No"}</code> | 💬 Text: <code>${hasText ? "Yes" : "No"}</code>`,
    `🔗 Buttons Attached: <code>${btnCount}</code>`,
    `⏱️ Estimated Time: <code>${formatDurationMinutes(estSeconds * 1000)}</code>`,
    ``,
    `Tap <b>Launch</b> below to start sending to all users:`,
  ].join("\n");

  await callAdminApi("sendMessage", {
    chat_id: chatId,
    text: launchCard,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🚀 Launch", callback_data: "adm:bc_launch" }],
        [
          { text: "➕ Add Button", callback_data: "adm:bc_add_btn" },
          { text: "✏️ Edit Content", callback_data: "adm:bc_edit" },
        ],
        [{ text: "❌ Cancel", callback_data: "adm:cancel" }],
      ],
    },
  });
}

let activeBroadcastJobId = null;
const cancelledBroadcastJobIds = new Set();

async function runBroadcastJob(jobId) {
  if (activeBroadcastJobId !== null) return;
  activeBroadcastJobId = jobId;

  try {
    const job = await getBroadcastJobById(jobId);
    if (!job || job.status !== "running") return;

    const chatId = job.admin_chat_id;
    let messageId = job.progress_message_id;
    let total = Number(job.total_users) || (await getBroadcastRecipientCount());
    let processed = Number(job.processed) || 0;
    let sent = Number(job.sent) || 0;
    let blocked = Number(job.blocked) || 0;
    let failed = Number(job.failed) || 0;
    let cursorId = String(job.last_cursor_id || "");
    const startedAt = job.started_at ? new Date(job.started_at).getTime() : Date.now();

    const draft = {
      text: job.text_content || null,
      photoBytes: job.photo_base64 ? Buffer.from(job.photo_base64, "base64") : null,
      photoFilename: job.photo_filename || "broadcast.jpg",
      photoMime: job.photo_mime || "image/jpeg",
      userBotPhotoFileId: job.user_bot_photo_file_id || null,
      buttons: Array.isArray(job.buttons_json) ? job.buttons_json : [],
    };
    const replyMarkup =
      draft.buttons && draft.buttons.length > 0 ? { inline_keyboard: draft.buttons } : undefined;

    const renderProgressText = (state = "running") => {
      const denom = Math.max(total, processed, 1);
      const pct = state === "completed" ? 100 : Math.min(99, Math.round((processed / denom) * 100));
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      const avgMsPerUser = processed > 0 ? elapsedMs / processed : 48;
      const remainingMs = state === "running" ? Math.max(0, total - processed) * avgMsPerUser : 0;

      const header =
        state === "completed"
          ? `✅ <b>BROADCAST COMPLETED!</b>`
          : state === "cancelled"
            ? `🛑 <b>BROADCAST STOPPED</b>`
            : `🚀 <b>BROADCASTING TO USERS...</b>`;

      return [
        header,
        `━━━━━━━━━━━━━━━━━━━━`,
        `<code>${buildProgressBar(pct)}</code>`,
        `📊 Progress: <code>${processed} / ${Math.max(total, processed)}</code>`,
        ``,
        `👥 Total Users: <code>${Math.max(total, processed)}</code>`,
        `✅ Delivered: <code>${sent}</code>`,
        `🚫 Blocked / Deactivated: <code>${blocked}</code>`,
        `❌ Failed (Other): <code>${failed}</code>`,
        state === "running"
          ? `⏱️ Time Remaining: <code>${formatDurationMinutes(remainingMs)}</code>`
          : `⏱️ Total Time Taken: <code>${formatDurationMinutes(elapsedMs)}</code>`,
      ].join("\n");
    };

    const safeEditProgress = async (state = "running") => {
      const markup =
        state === "running"
          ? { inline_keyboard: [[{ text: "🛑 Stop Broadcast", callback_data: `adm:bc_stop:${jobId}` }]] }
          : { inline_keyboard: [[{ text: "⬅️ Back to Dashboard", callback_data: "adm:refresh" }]] };
      try {
        const res = await sendOrEditScreen(chatId, messageId, renderProgressText(state), markup);
        if (res?.message_id && !messageId) {
          messageId = res.message_id;
          await updateBroadcastJobProgress(jobId, {
            processed,
            sent,
            blocked,
            failed,
            lastCursorId: cursorId,
            progressMessageId: messageId,
          }).catch(() => {});
        }
      } catch (editErr) {
        console.warn("Broadcast progress edit failed (ignored):", editErr?.message || editErr);
      }
    };

    await safeEditProgress("running");

    // Global pacer (~21 msgs/sec across concurrent workers) with shared 429 retry_after pause
    const TARGET_SLOT_MS = 48;
    const CONCURRENCY = 12;
    let nextDispatchAt = Date.now();
    let globalPauseUntil = 0;

    const acquireSendSlot = async () => {
      while (true) {
        const now = Date.now();
        if (now < globalPauseUntil) {
          await new Promise((r) => setTimeout(r, Math.min(globalPauseUntil - now, 60_000)));
          continue;
        }
        if (now >= nextDispatchAt) {
          nextDispatchAt = now + TARGET_SLOT_MS;
          return;
        }
        const waitMs = nextDispatchAt - now;
        nextDispatchAt += TARGET_SLOT_MS;
        await new Promise((r) => setTimeout(r, waitMs));
        if (Date.now() < globalPauseUntil) continue;
        return;
      }
    };

    const sendOneWithRetry = async (uid) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        if (cancelledBroadcastJobIds.has(jobId)) {
          return { cancelled: true };
        }
        await acquireSendSlot();
        if (cancelledBroadcastJobIds.has(jobId)) {
          return { cancelled: true };
        }

        const outcome =
          draft.photoBytes || draft.userBotPhotoFileId
            ? await sendBroadcastPhotoToUser(uid, draft)
            : await notifyUserViaMainBot(uid, draft.text, replyMarkup);

        if (outcome.retryAfterSec > 0) {
          const pauseMs = Math.min(120_000, (outcome.retryAfterSec + 1) * 1000);
          globalPauseUntil = Math.max(globalPauseUntil, Date.now() + pauseMs);
          nextDispatchAt = Math.max(nextDispatchAt, globalPauseUntil);
          continue;
        }
        if (!outcome.ok && !outcome.blocked && outcome.transient && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        return outcome;
      }
      return { ok: false, blocked: false };
    };

    let wasCancelled = false;
    while (true) {
      if (cancelledBroadcastJobIds.has(jobId)) {
        wasCancelled = true;
        break;
      }

      const batch = await getBroadcastRecipientBatch(cursorId, 500);
      if (batch.length === 0) break;

      let startIdx = 0;
      // Warm up reusable Telegram file_id on the first successful photo send before parallelizing
      if (draft.photoBytes && !draft.userBotPhotoFileId) {
        while (startIdx < batch.length && !draft.userBotPhotoFileId) {
          if (cancelledBroadcastJobIds.has(jobId)) {
            wasCancelled = true;
            break;
          }
          const uid = batch[startIdx];
          const outcome = await sendOneWithRetry(uid);
          if (outcome.cancelled) {
            wasCancelled = true;
            break;
          }
          processed += 1;
          if (outcome.ok) sent += 1;
          else if (outcome.blocked) blocked += 1;
          else failed += 1;
          cursorId = uid;
          startIdx += 1;
        }
        await updateBroadcastJobProgress(jobId, {
          processed,
          sent,
          blocked,
          failed,
          lastCursorId: cursorId,
          userBotPhotoFileId: draft.userBotPhotoFileId || undefined,
        }).catch(() => {});
        if (wasCancelled) break;
      }

      // Process remaining IDs in 100-user sub-chunks so cursor checkpoints stay strictly ordered
      for (let offset = startIdx; offset < batch.length; offset += 100) {
        if (cancelledBroadcastJobIds.has(jobId)) {
          wasCancelled = true;
          break;
        }
        const subChunk = batch.slice(offset, offset + 100);
        let subIdx = 0;
        const workerCount = Math.min(CONCURRENCY, subChunk.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (true) {
              const i = subIdx++;
              if (i >= subChunk.length) break;
              const uid = subChunk[i];
              const outcome = await sendOneWithRetry(uid);
              if (outcome.cancelled) {
                wasCancelled = true;
                break;
              }
              processed += 1;
              if (outcome.ok) sent += 1;
              else if (outcome.blocked) blocked += 1;
              else failed += 1;
            }
          }),
        );

        if (wasCancelled) {
          await updateBroadcastJobProgress(jobId, {
            processed,
            sent,
            blocked,
            failed,
            lastCursorId: cursorId,
          }).catch(() => {});
          break;
        }

        cursorId = subChunk[subChunk.length - 1];
        await updateBroadcastJobProgress(jobId, {
          processed,
          sent,
          blocked,
          failed,
          lastCursorId: cursorId,
          userBotPhotoFileId: draft.userBotPhotoFileId || undefined,
        }).catch((dbErr) => {
          console.error("Broadcast checkpoint error:", dbErr?.message || dbErr);
        });
        await safeEditProgress("running");
      }

      if (wasCancelled) break;
    }

    if (wasCancelled) {
      await markBroadcastJobStatus(jobId, "cancelled").catch(() => {});
      await safeEditProgress("cancelled");
    } else {
      total = Math.max(total, processed);
      await markBroadcastJobStatus(jobId, "completed").catch(() => {});
      await safeEditProgress("completed");
    }
  } catch (err) {
    console.error("Fatal broadcast worker error:", err?.message || err);
    await markBroadcastJobStatus(jobId, "failed").catch(() => {});
  } finally {
    cancelledBroadcastJobIds.delete(jobId);
    if (activeBroadcastJobId === jobId) {
      activeBroadcastJobId = null;
    }
  }
}

async function launchBroadcast(chatId, messageId) {
  if (activeBroadcastJobId !== null) {
    await sendOrEditScreen(
      chatId,
      messageId,
      "⚠️ Another broadcast is currently running. Wait for it to finish or stop it first.",
      {
        inline_keyboard: [
          [{ text: "🛑 Stop Active Broadcast", callback_data: `adm:bc_stop:${activeBroadcastJobId}` }],
          [{ text: "⬅️ Dashboard", callback_data: "adm:refresh" }],
        ],
      },
    );
    return;
  }

  const draft = getOrCreateBroadcastDraft(chatId);
  const hasPhoto = Boolean(draft.photoBytes || draft.photoAdminFileId);
  const hasText = Boolean(draft.text && draft.text.trim());
  if (!hasPhoto && !hasText) {
    await sendOrEditScreen(chatId, messageId, "⚠️ Nothing to broadcast. Start from Broadcast Message.", {
      inline_keyboard: [[{ text: "⬅️ Dashboard", callback_data: "adm:refresh" }]],
    });
    return;
  }

  chatStates.delete(chatId);
  const total = await getBroadcastRecipientCount();

  if (total === 0) {
    await sendOrEditScreen(
      chatId,
      messageId,
      `📢 <b>BROADCAST COMPLETED</b>\n━━━━━━━━━━━━━━━━━━━━\n${buildProgressBar(100)}\n\n👥 Total Users: <code>0</code>\n✅ Sent: <code>0</code>\n🚫 Blocked: <code>0</code>\n❌ Failed: <code>0</code>`,
      { inline_keyboard: [[{ text: "⬅️ Back to Dashboard", callback_data: "adm:refresh" }]] },
    );
    broadcastDrafts.delete(chatId);
    return;
  }

  const job = await createBroadcastJob({
    adminChatId: chatId,
    progressMessageId: messageId,
    textContent: draft.text || null,
    photoBytes: draft.photoBytes || null,
    photoFilename: draft.photoFilename || "broadcast.jpg",
    photoMime: draft.photoMime || "image/jpeg",
    userBotPhotoFileId: draft.userBotPhotoFileId || null,
    buttons: draft.buttons || [],
    totalUsers: total,
  });

  broadcastDrafts.delete(chatId);
  // Run in background so admin bot polling stays responsive and timeouts never abort delivery
  void runBroadcastJob(job.id);
}

async function handleCallbackQuery(cb) {
  const userId = cb.from?.id;
  const chatId = cb.message?.chat?.id;
  const chatType = cb.message?.chat?.type || "private";
  const messageId = cb.message?.message_id;
  const data = cb.data || "";

  if (!isAuthorizedAdmin(userId, chatId, chatType)) {
    console.warn(`[SECURITY] Blocked unauthorized callback attempt userId=${userId} chatId=${chatId} type=${chatType}`);
    await callAdminApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "⛔ Access Denied. Restricted to owner account.",
      show_alert: true,
    });
    return;
  }

  try {
    if (chatId) {
      await registerAdminChatId(chatId).catch(() => {});
    }

    if (data === "adm:cancel") {
      chatStates.delete(chatId);
      broadcastDrafts.delete(chatId);
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id, text: "Cancelled" });
      await showDashboard(chatId, messageId);
      return;
    }

    if (data === "adm:refresh") {
      chatStates.delete(chatId);
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id, text: "Dashboard refreshed" });
      await showDashboard(chatId, messageId);
      return;
    }

    if (data === "adm:toggle_autopay" || data === "adm:toggle_autopay_fund") {
      const next = await toggleAutoPaymentEnabled();
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: `Auto Payment turned ${next ? "ON 🟢" : "OFF 🔴"}`,
      });
      if (data === "adm:toggle_autopay_fund") {
        await showFund(chatId, messageId);
      } else {
        await showDashboard(chatId, messageId);
      }
      return;
    }

    if (data.startsWith("adm:pending:")) {
      const page = Number(data.split(":")[2]) || 0;
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showPendingApprovals(chatId, messageId, page);
      return;
    }

    if (data.startsWith("adm:wd_approve:")) {
      const [, , txIdStr, origin] = data.split(":");
      const txId = Number(txIdStr);
      const tx = await approveWithdrawalTx(txId, { autoPay: false });
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: `✅ Paid #${tx.id} (${tx.tx_ref ? tx.tx_ref.slice(0, 10) + "..." : "OK"})`,
      });
      await Promise.allSettled([
        sendUserWithdrawalReceipt({
          telegramId: tx.telegram_id,
          amountUsdt: tx.amount_usdt,
          coinSymbol: tx.coin_symbol || "USDT",
          network: tx.network || "BEP20",
          address: tx.address,
          txHash: tx.tx_ref,
          createdAt: new Date(),
        }),
        sendPayoutChannelPost({
          telegramId: tx.telegram_id,
          username: tx.username || null,
          firstName: tx.first_name || null,
          amountUsdt: tx.amount_usdt,
          coinSymbol: tx.coin_symbol || "USDT",
          fromAddress: tx.fromAddress || null,
          toAddress: tx.address,
          txHash: tx.tx_ref,
          bscScanUrl: tx.bscScanUrl,
          createdAt: new Date(),
        }),
      ]);
      if (origin === "notif") {
        const notifData = await getWithdrawalNotificationData(txId, { autoPay: false });
        if (notifData) {
          const view = buildWithdrawalNotificationView(notifData);
          await sendOrEditScreen(chatId, messageId, view.text, view.replyMarkup);
        }
      } else {
        const notifData = await getWithdrawalNotificationData(txId, { autoPay: false });
        if (notifData) {
          const view = buildWithdrawalNotificationView(notifData);
          await callAdminApi("sendMessage", {
            chat_id: chatId,
            text: view.text,
            parse_mode: "HTML",
            disable_web_page_preview: true,
            reply_markup: view.replyMarkup,
          });
        }
        await showPendingApprovals(chatId, messageId, Number(origin) || 0);
      }
      return;
    }

    if (data.startsWith("adm:wd_reject:")) {
      const [, , txIdStr, origin] = data.split(":");
      const txId = Number(txIdStr);
      const tx = await rejectWithdrawalTx(txId);
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: `❌ Rejected & Refunded #${tx.id}`,
      });
      await notifyUserViaMainBot(
        tx.telegram_id,
        `❌ <b>Withdrawal Declined &amp; Refunded</b>\n<code>${formatNum(tx.amount_usdt, 2)} USDT</code> has been returned to your Wallet balance.`,
      );
      if (origin === "notif") {
        const notifData = await getWithdrawalNotificationData(txId);
        if (notifData) {
          const view = buildWithdrawalNotificationView(notifData);
          await sendOrEditScreen(chatId, messageId, view.text, view.replyMarkup);
        }
      } else {
        await showPendingApprovals(chatId, messageId, Number(origin) || 0);
      }
      return;
    }

    if (data.startsWith("adm:u_ban:")) {
      const [, , uid, context] = data.split(":");
      const nextBanned = await toggleUserBanAdmin(uid);
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: nextBanned ? `🚫 Account ${uid} banned` : `✅ Account ${uid} unbanned`,
      });
      if (context && context !== "profile") {
        const notifData = await getWithdrawalNotificationData(Number(context));
        if (notifData) {
          const view = buildWithdrawalNotificationView(notifData);
          await sendOrEditScreen(chatId, messageId, view.text, view.replyMarkup);
          return;
        }
      }
      await showUserDetail(chatId, messageId, uid);
      return;
    }

    if (data === "adm:find_user") {
      chatStates.set(chatId, { action: "find_user" });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `🔍 <b>Find User</b>\n━━━━━━━━━━━━━━━━━━━━\n\nSend the user's <b>Telegram ID</b> (e.g. <code>6754160773</code>) or <b>@username</b>.\nSend /cancel to go back.`,
        { inline_keyboard: [[{ text: "⬅️ Back to Dashboard", callback_data: "adm:cancel" }]] },
      );
      return;
    }

    if (data.startsWith("adm:inspect:")) {
      const uid = data.slice("adm:inspect:".length);
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showUserDetail(chatId, messageId, uid);
      return;
    }

    if (data.startsWith("adm:u_add_bal:") || data.startsWith("adm:u_sub_bal:")) {
      const isAdd = data.startsWith("adm:u_add_bal:");
      const uid = data.split(":")[2];
      chatStates.set(chatId, { action: isAdd ? "add_bal" : "sub_bal", targetId: uid });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `${isAdd ? "➕ <b>ADD USDT BALANCE</b>" : "➖ <b>DEDUCT USDT BALANCE</b>"} for <code>${escapeHtml(uid)}</code>\n\nSend USDT amount (e.g. <code>5</code> or <code>12.5</code>):`,
        { inline_keyboard: [[{ text: "❌ Cancel", callback_data: `adm:inspect:${uid}` }]] },
      );
      return;
    }

    if (data.startsWith("adm:u_dep_bal:")) {
      const uid = data.split(":")[2];
      chatStates.set(chatId, { action: "adj_dep_bal", targetId: uid });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `💎 <b>ADJUST DEPOSIT BALANCE</b> for <code>${escapeHtml(uid)}</code>\n\nSend USDT delta (e.g. <code>10</code> to add, or <code>-5</code> to deduct):`,
        { inline_keyboard: [[{ text: "❌ Cancel", callback_data: `adm:inspect:${uid}` }]] },
      );
      return;
    }

    if (data.startsWith("adm:u_coins:")) {
      const uid = data.split(":")[2];
      chatStates.set(chatId, { action: "adj_coins", targetId: uid });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `🪙 <b>ADJUST COINS</b> for <code>${escapeHtml(uid)}</code>\n\nSend coin delta (e.g. <code>10</code> or <code>-10</code>):`,
        { inline_keyboard: [[{ text: "❌ Cancel", callback_data: `adm:inspect:${uid}` }]] },
      );
      return;
    }

    if (data.startsWith("adm:u_add_box:")) {
      const uid = data.split(":")[2];
      const nextBoxes = await grantUserGiftBoxAdmin(uid, 1);
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: `🎁 Added +1 Box (Total: ${nextBoxes})`,
      });
      await showUserDetail(chatId, messageId, uid);
      return;
    }

    if (data.startsWith("adm:u_vip:")) {
      const uid = data.split(":")[2];
      const isVip = await toggleUserVipAdmin(uid);
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: isVip ? "👑 User promoted to VIP" : "🥉 VIP status removed",
      });
      await showUserDetail(chatId, messageId, uid);
      return;
    }

    if (data.startsWith("adm:u_mining:")) {
      const uid = data.split(":")[2];
      const { miningStarted } = await toggleUserMiningAdmin(uid);
      await callAdminApi("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: miningStarted ? "▶️ Starter Mining Enabled" : "⏸️ Starter Mining Paused",
      });
      await showUserDetail(chatId, messageId, uid);
      return;
    }

    if (data.startsWith("adm:users:")) {
      const page = Number(data.split(":")[2]) || 0;
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showUserList(chatId, messageId, page, false);
      return;
    }

    if (data.startsWith("adm:vip:")) {
      const page = Number(data.split(":")[2]) || 0;
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showUserList(chatId, messageId, page, true);
      return;
    }

    if (data.startsWith("adm:withdrawals:")) {
      const parts = data.split(":");
      const page = Number(parts[2]) || 0;
      const filterStatus = parts[3] || "Completed";
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showWithdrawals(chatId, messageId, page, filterStatus);
      return;
    }

    if (data.startsWith("adm:deposits:")) {
      const page = Number(data.split(":")[2]) || 0;
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showDeposits(chatId, messageId, page);
      return;
    }

    if (data === "adm:analytics") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showAnalytics(chatId, messageId);
      return;
    }

    if (data === "adm:fund" || data === "adm:treasury") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showFund(chatId, messageId);
      return;
    }

    if (data === "adm:set_hotwallet") {
      chatStates.set(chatId, { action: "set_hotwallet" });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `💼 <b>SET HOT WALLET ADDRESS (BSC BEP20)</b>\n━━━━━━━━━━━━━━━━━━━━\nSend your <code>0x...</code> hot wallet address (42 characters).\nSend <code>clear</code> to remove it, or /cancel to go back.`,
        { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:fund" }]] },
      );
      return;
    }

    if (data === "adm:broadcast" || data === "adm:bc_reset") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showBroadcastStep1(chatId, messageId, true);
      return;
    }

    if (data === "adm:bc_edit") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showBroadcastStep1(chatId, messageId, false);
      return;
    }

    if (data === "adm:bc_next") {
      const draft = getOrCreateBroadcastDraft(chatId);
      if (!draft.photoAdminFileId && (!draft.text || !draft.text.trim())) {
        await callAdminApi("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: "⚠️ Please send a Picture or Text message first!",
          show_alert: true,
        });
        return;
      }
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showBroadcastHub(chatId, messageId);
      return;
    }

    if (data === "adm:bc_add_btn") {
      chatStates.set(chatId, { action: "bc_btn_name" });
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await sendOrEditScreen(
        chatId,
        messageId,
        `🔗 <b>ADD INLINE BUTTON — STEP 1/2</b>\n\nSend the <b>Button Name</b> (e.g. <code>🚀 Open App</code> or <code>📢 Join Channel</code>):`,
        { inline_keyboard: [[{ text: "❌ Back", callback_data: "adm:bc_next" }]] },
      );
      return;
    }

    if (data === "adm:bc_clear_btns") {
      const draft = getOrCreateBroadcastDraft(chatId);
      draft.buttons = [];
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id, text: "Buttons cleared" });
      await showBroadcastHub(chatId, messageId);
      return;
    }

    if (data === "adm:bc_preview") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
      await showBroadcastPreview(chatId);
      return;
    }

    if (data === "adm:bc_launch") {
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id, text: "🚀 Launching broadcast..." });
      await launchBroadcast(chatId, messageId);
      return;
    }

    if (data.startsWith("adm:bc_stop:")) {
      const stopJobId = Number(data.split(":")[2]);
      if (Number.isFinite(stopJobId)) {
        cancelledBroadcastJobIds.add(stopJobId);
        await markBroadcastJobStatus(stopJobId, "cancelled").catch(() => {});
      }
      await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id, text: "🛑 Stopping broadcast..." });
      return;
    }

    await callAdminApi("answerCallbackQuery", { callback_query_id: cb.id });
  } catch (err) {
    await callAdminApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: `⚠️ ${err?.message || "Action failed"}`,
      show_alert: true,
    }).catch(() => {});
  }
}

async function fetchTelegramAdminPhoto(fileId) {
  const fileInfo = await callAdminApi("getFile", { file_id: fileId });
  const filePath = fileInfo?.result?.file_path;
  if (!filePath) throw new Error("Failed to read photo file from Telegram");
  const resp = await fetch(`${ADMIN_FILE_API}/${filePath}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!resp.ok) throw new Error("Failed to download photo bytes");
  const arrayBuf = await resp.arrayBuffer();
  const ext = filePath.split(".").pop()?.toLowerCase() || "jpg";
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return {
    bytes: Buffer.from(arrayBuf),
    filename: `broadcast.${ext}`,
    mime,
  };
}

async function handleMessage(msg) {
  const chatId = msg.chat?.id;
  const chatType = msg.chat?.type || "private";
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  if (!chatId || (!text && !hasPhoto)) return;

  if (!isAuthorizedAdmin(userId, chatId, chatType)) {
    console.warn(`[SECURITY] Blocked unauthorized message attempt userId=${userId} chatId=${chatId} type=${chatType}`);
    if (chatType === "private") {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⛔ Access Denied. This Admin Bot is locked to the owner account.",
      });
    }
    return;
  }

  await registerAdminChatId(chatId).catch(() => {});

  if (text.startsWith("/start") || text === "/admin" || text === "/dashboard") {
    chatStates.delete(chatId);
    await showDashboard(chatId, null);
    return;
  }

  if (text === "/cancel") {
    chatStates.delete(chatId);
    broadcastDrafts.delete(chatId);
    await showDashboard(chatId, null);
    return;
  }

  const pendingState = chatStates.get(chatId);
  if (!pendingState) {
    await showDashboard(chatId, null);
    return;
  }

  if (pendingState.action === "bc_content") {
    const draft = getOrCreateBroadcastDraft(chatId);
    if (hasPhoto) {
      const largest = msg.photo[msg.photo.length - 1];
      draft.photoAdminFileId = largest.file_id;
      draft.userBotPhotoFileId = null;
      const downloaded = await fetchTelegramAdminPhoto(largest.file_id);
      draft.photoBytes = downloaded.bytes;
      draft.photoFilename = downloaded.filename;
      draft.photoMime = downloaded.mime;
      if (msg.caption && msg.caption.trim()) {
        draft.text = msg.caption.trim();
      }
    } else if (text) {
      draft.text = text;
    }
    await showBroadcastStep1(chatId, null, false);
    return;
  }

  if (pendingState.action === "bc_btn_name") {
    if (!text || text.length > 64) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⚠️ Send a button label between 1 and 64 characters.",
      });
      return;
    }
    const draft = getOrCreateBroadcastDraft(chatId);
    draft.pendingBtnName = text;
    chatStates.set(chatId, { action: "bc_btn_url" });
    await callAdminApi("sendMessage", {
      chat_id: chatId,
      text: `🔗 <b>ADD INLINE BUTTON — STEP 2/2</b>\n\nButton Name: <b>${escapeHtml(text)}</b>\n\nNow send the <b>Button URL</b> (e.g. <code>https://t.me/YourBot</code>):`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:bc_next" }]] },
    });
    return;
  }

  if (pendingState.action === "bc_btn_url") {
    let cleanUrl = text.trim();
    if (/^t\.me\//i.test(cleanUrl)) cleanUrl = `https://${cleanUrl}`;
    if (!/^https?:\/\/\S+|^tg:\/\/\S+/i.test(cleanUrl)) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⚠️ Invalid URL. Send a valid link starting with https://, http://, t.me/ or tg://",
      });
      return;
    }
    const draft = getOrCreateBroadcastDraft(chatId);
    const btnName = draft.pendingBtnName || "Open Link";
    draft.pendingBtnName = null;
    draft.buttons.push([{ text: btnName, url: cleanUrl }]);
    chatStates.delete(chatId);

    await callAdminApi("sendMessage", {
      chat_id: chatId,
      text: `✅ <b>Button Added!</b>\n<b>${escapeHtml(btnName)}</b> → <code>${escapeHtml(cleanUrl)}</code>\n\nTotal Buttons: <code>${draft.buttons.length}</code>`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "➕ Add Another Button", callback_data: "adm:bc_add_btn" },
            { text: "👁️ Preview", callback_data: "adm:bc_preview" },
          ],
          [
            { text: "🗑️ Clear Buttons", callback_data: "adm:bc_clear_btns" },
            { text: "❌ Cancel", callback_data: "adm:cancel" },
          ],
        ],
      },
    });
    return;
  }

  if (pendingState.action === "find_user") {
    chatStates.delete(chatId);
    await showUserDetail(chatId, null, text);
    return;
  }

  if (pendingState.action === "set_hotwallet") {
    try {
      const nextAddr = await setHotWalletAddress(text.toLowerCase() === "clear" ? "" : text);
      chatStates.delete(chatId);
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: nextAddr
          ? `✅ Hot Wallet Address saved: <code>${escapeHtml(nextAddr)}</code>`
          : "✅ Hot Wallet Address cleared.",
        parse_mode: "HTML",
      });
      await showFund(chatId, null);
    } catch (err) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: `⚠️ ${escapeHtml(err?.message || "Invalid wallet address")}`,
      });
    }
    return;
  }

  if (pendingState.action === "add_bal" || pendingState.action === "sub_bal") {
    const amount = parseFloat(text);
    if (!Number.isFinite(amount) || amount <= 0) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⚠️ Send a valid positive number (e.g. 5 or 12.5).",
      });
      return;
    }
    const delta = pendingState.action === "add_bal" ? amount : -amount;
    const uid = pendingState.targetId;
    chatStates.delete(chatId);
    await adjustUserBalanceAdmin(uid, delta);
    await showUserDetail(chatId, null, uid);
    return;
  }

  if (pendingState.action === "adj_dep_bal") {
    const delta = parseFloat(text);
    if (!Number.isFinite(delta) || delta === 0) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⚠️ Send a valid non-zero number (e.g. 10 or -5).",
      });
      return;
    }
    const uid = pendingState.targetId;
    chatStates.delete(chatId);
    await adjustUserDepositBalanceAdmin(uid, delta);
    await showUserDetail(chatId, null, uid);
    return;
  }

  if (pendingState.action === "adj_coins") {
    const delta = parseInt(text, 10);
    if (!Number.isFinite(delta) || delta === 0) {
      await callAdminApi("sendMessage", {
        chat_id: chatId,
        text: "⚠️ Send a valid integer delta (e.g. 10 or -10).",
      });
      return;
    }
    const uid = pendingState.targetId;
    chatStates.delete(chatId);
    await adjustUserCoinsAdmin(uid, delta);
    await showUserDetail(chatId, null, uid);
    return;
  }
}

async function startAdminBot() {
  await initDb();
  await callAdminApi("deleteWebhook", { drop_pending_updates: false }).catch(() => {});
  await callAdminApi("setMyCommands", {
    commands: [{ command: "start", description: "Open ZORQAN Admin Dashboard" }],
  }).catch(() => {});

  const me = await callAdminApi("getMe", {}).catch(() => null);
  console.log(
    `Admin Bot started: @${me?.result?.username || "admin_bot"} (id=${me?.result?.id || "?"})`,
  );

  // Resume any unfinished broadcast job that was interrupted by a restart/redeploy
  const pendingJob = await getRunningBroadcastJob().catch(() => null);
  if (pendingJob) {
    console.log(`Resuming interrupted broadcast job #${pendingJob.id} from cursor=${pendingJob.last_cursor_id}`);
    void runBroadcastJob(pendingJob.id);
  }

  let offset = 0;
  while (true) {
    try {
      const res = await fetch(
        `${ADMIN_API}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${encodeURIComponent(
          JSON.stringify(["message", "callback_query"]),
        )}`,
        { signal: AbortSignal.timeout(35_000) },
      );
      const data = await res.json();
      if (data?.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          offset = Math.max(offset, update.update_id + 1);
          try {
            if (update.callback_query) {
              await handleCallbackQuery(update.callback_query);
            } else if (update.message) {
              await handleMessage(update.message);
            }
          } catch (updErr) {
            console.error("Admin Bot update handler error:", updErr?.message || updErr);
          }
        }
      } else {
        if (data && data.ok === false) {
          console.warn("Admin Bot getUpdates non-ok:", data.error_code, data.description);
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    } catch (err) {
      if (err?.name !== "TimeoutError" && err?.name !== "AbortError") {
        console.error("Admin Bot poll error:", err?.message || err);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

process.on("uncaughtException", (err) => {
  console.error("Admin Bot uncaught exception (kept alive):", err?.message || err);
});

process.on("unhandledRejection", (reason) => {
  console.error("Admin Bot unhandled rejection (kept alive):", reason);
});

startAdminBot().catch((err) => {
  console.error("Fatal Admin Bot startup error:", err);
  process.exit(1);
});
