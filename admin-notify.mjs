import { getAdminChatIds } from "./db.mjs";

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatFixed(num, decimals) {
  return (Number(num) || 0).toFixed(decimals);
}

export function buildWithdrawalNotificationView(p) {
  const modeHeader =
    p.status === "Completed"
      ? p.autoPay
        ? "✅ WITHDRAW CONFIRM BY ANTIGRAVITY (AUTO PAID)"
        : "✅ WITHDRAW CONFIRM BY ANTIGRAVITY (APPROVED & PAID)"
      : p.status === "Rejected"
        ? "❌ WITHDRAWAL REJECTED & REFUNDED"
        : "🚨 NEW WITHDRAWAL REQUEST (MANUAL APPROVAL)";

  const usernameDisplay = p.username ? `@${escapeHtml(p.username)}` : "<i>None</i>";
  const accountStatus = p.isBanned ? "🔴 Banned" : "🟢 Active";
  const timeStr = new Date(p.createdAt || Date.now()).toUTCString();
  const txHash = p.txHash || null;
  const bscScanUrl = p.bscScanUrl || (txHash ? `https://bscscan.com/tx/${txHash}` : null);

  const lines = [
    `<b>${modeHeader}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `💰 <b>Withdrawal Amount:</b> <code>${formatFixed(p.amountUsdt, 4)} USDT</code> (Net: <code>${formatFixed(p.amountUsdt, 4)} USDT</code>)`,
    `🌐 <b>Network:</b> ${escapeHtml(p.coinSymbol)} (${escapeHtml(p.network)})`,
    `💳 <b>Recipient Address:</b>`,
    `<code>${escapeHtml(p.address)}</code>`,
  ];

  if (p.autoPayFallbackReason && p.status === "Pending") {
    lines.push(
      ``,
      `⚠️ <b>Auto-Withdraw Note:</b> <i>${escapeHtml(p.autoPayFallbackReason)}</i>`,
    );
  }

  if (p.status === "Completed" && txHash && bscScanUrl) {
    lines.push(
      ``,
      `🔗 <b>Tx Hash:</b> <code>${escapeHtml(txHash)}</code>`,
      `🔍 <b>BscScan:</b> ${escapeHtml(bscScanUrl)}`,
    );
  }

  lines.push(
    ``,
    `👤 <b>User Details:</b>`,
    `• Name: ${escapeHtml(p.firstName)}`,
    `• Username: ${usernameDisplay}`,
    `• User UID: <code>${escapeHtml(p.telegramId)}</code>`,
    `• Account Status: ${accountStatus}`,
    ``,
    `📊 <b>Financial &amp; Daily Profit Overview:</b>`,
    `• 💵 User Balance: <code>${formatFixed(p.remainingBalanceUsdt, 4)} USDT</code>`,
    `• ⚡ User Daily Profit: <code>${formatFixed(p.dailyYieldUsd, 4)} USDT/day</code>`,
    `• 📤 Total Withdrawn: <code>${formatFixed(p.totalWithdrawnUsdt, 4)} USDT</code> (${p.withdrawCount}x)`,
    `• 💎 Total Deposited: <code>${formatFixed(p.totalDepositedUsdt, 2)} USDT</code> (${p.depositCount}x / ${p.coins} Coins)`,
    `• 👥 Total Referrals: <code>${p.totalRefer} users</code>`,
    ``,
    `🆔 <b>Request ID:</b> <code>tx_${p.txId}</code>`,
    `🕒 <b>Time:</b> ${escapeHtml(timeStr)}`,
    ``,
    `👇 <b>Admin Actions:</b>`,
  );

  const keyboard = [];
  if (p.status === "Pending") {
    keyboard.push([
      { text: "✅ Approve & Pay", callback_data: `adm:wd_approve:${p.txId}:notif` },
      { text: "❌ Reject & Refund", callback_data: `adm:wd_reject:${p.txId}:notif` },
    ]);
  } else if (p.status === "Completed" && bscScanUrl) {
    keyboard.push([{ text: "🔍 View on BscScan", url: bscScanUrl }]);
  }

  keyboard.push([
    {
      text: p.isBanned ? "✅ Unban Account" : "🚫 Ban Account",
      callback_data: `adm:u_ban:${p.telegramId}:${p.txId}`,
    },
    { text: "👤 View Profile", callback_data: `adm:inspect:${p.telegramId}` },
  ]);

  if (p.status !== "Pending") {
    keyboard.push([{ text: "⬅️ Dashboard", callback_data: "adm:refresh" }]);
  }

  return { text: lines.join("\n"), replyMarkup: { inline_keyboard: keyboard } };
}

export async function sendWithdrawalAlertToAdmins(payload) {
  const token = process.env.ADMIN_BOT_TOKEN;
  if (!token || !payload) return;
  const adminChatIds = await getAdminChatIds();
  if (adminChatIds.length === 0) return;

  const { text, replyMarkup } = buildWithdrawalNotificationView(payload);
  const apiUrl = `https://api.telegram.org/bot${token}/sendMessage`;

  await Promise.all(
    adminChatIds.map((chatId) =>
      fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: replyMarkup,
        }),
      }).catch(() => null),
    ),
  );
}
