import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const TEMPLATE_PATH = resolve(process.cwd(), "src/assets/customer-review-template.jpg");
const FONT_PATH = resolve(process.cwd(), "src/assets/receipt-font.ttf");

let cachedTemplateDataUri = null;
function getTemplateDataUri() {
  if (!cachedTemplateDataUri) {
    const buf = readFileSync(TEMPLATE_PATH);
    cachedTemplateDataUri = `data:image/jpeg;base64,${buf.toString("base64")}`;
  }
  return cachedTemplateDataUri;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatReceiptAmount(amountUsdt, coinSymbol = "USDT") {
  const num = Number(amountUsdt) || 0;
  let numStr;
  if (num > 0 && num < 0.01) {
    numStr = num.toFixed(5).replace(/0+$/, "").replace(/\.$/, "");
  } else if (num > 0 && num < 1) {
    const four = num.toFixed(4).replace(/0+$/, "");
    numStr = four.split(".")[1]?.length < 2 ? num.toFixed(2) : four;
  } else {
    numStr = num.toFixed(2);
  }
  return `${numStr} ${String(coinSymbol || "USDT").toUpperCase()}`;
}

function formatReceiptDateTime(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const mm = String(valid.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(valid.getUTCDate()).padStart(2, "0");
  const yyyy = valid.getUTCFullYear();
  const hh = String(valid.getUTCHours()).padStart(2, "0");
  const min = String(valid.getUTCMinutes()).padStart(2, "0");
  const ss = String(valid.getUTCSeconds()).padStart(2, "0");
  return {
    dateStr: `${mm}/${dd}/${yyyy}`,
    timeStr: `${hh}:${min}:${ss}`,
  };
}

/**
 * Renders the dynamic Customer Review receipt PNG with updated withdrawal amount, date, and time.
 */
export function renderWithdrawalReceiptPng({
  amountUsdt,
  coinSymbol = "USDT",
  createdAt = new Date(),
}) {
  const amountText = formatReceiptAmount(amountUsdt, coinSymbol);
  const { dateStr, timeStr } = formatReceiptDateTime(createdAt);
  const templateUri = getTemplateDataUri();

  // Auto-scale amount font size slightly for very long strings
  const amountFontSize = amountText.length > 13 ? 40 : amountText.length > 10 ? 45 : 50;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="571" viewBox="0 0 1024 571">
  <defs>
    <linearGradient id="panelBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#04153E" stop-opacity="0"/>
      <stop offset="5%" stop-color="#04153E" stop-opacity="1"/>
      <stop offset="55%" stop-color="#031238" stop-opacity="1"/>
      <stop offset="96%" stop-color="#020E30" stop-opacity="1"/>
      <stop offset="100%" stop-color="#020E30" stop-opacity="0.85"/>
    </linearGradient>
    <linearGradient id="goldText" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFF58A"/>
      <stop offset="52%" stop-color="#FFD426"/>
      <stop offset="100%" stop-color="#F59E0B"/>
    </linearGradient>
    <linearGradient id="cyanText" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#A5F9FF"/>
      <stop offset="60%" stop-color="#38EEFF"/>
      <stop offset="100%" stop-color="#06B6D4"/>
    </linearGradient>
    <linearGradient id="lineGlow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0"/>
      <stop offset="50%" stop-color="#67E8F9" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <image href="${templateUri}" x="0" y="0" width="1024" height="571"/>

  <!-- Opaque dark navy panel patch replacing old numbers/date/time cleanly without ghosting -->
  <rect x="524" y="294" width="440" height="204" rx="16" fill="url(#panelBg)"/>

  <!-- Gold amount text shadow + foreground -->
  <text x="746" y="356" text-anchor="middle" font-family="Montserrat" font-weight="800" font-size="${amountFontSize}" fill="#000000" opacity="0.75">${escapeXml(amountText)}</text>
  <text x="744" y="353" text-anchor="middle" font-family="Montserrat" font-weight="800" font-size="${amountFontSize}" fill="url(#goldText)">${escapeXml(amountText)}</text>

  <!-- Subtle glowing divider -->
  <rect x="556" y="379" width="376" height="2" rx="1" fill="url(#lineGlow)"/>

  <!-- Date row -->
  <text x="582" y="427" text-anchor="start" font-family="Montserrat" font-weight="800" font-size="27" fill="#FFFFFF">DATE:</text>
  <text x="692" y="427" text-anchor="start" font-family="Montserrat" font-weight="800" font-size="28" fill="url(#cyanText)">${escapeXml(dateStr)}</text>

  <!-- Time row -->
  <text x="582" y="473" text-anchor="start" font-family="Montserrat" font-weight="800" font-size="27" fill="#FFFFFF">TIME:</text>
  <text x="692" y="473" text-anchor="start" font-family="Montserrat" font-weight="800" font-size="28" fill="url(#cyanText)">${escapeXml(timeStr)}</text>
</svg>`;

  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: {
      fontFiles: [FONT_PATH],
      loadSystemFonts: false,
      defaultFontFamily: "Montserrat",
    },
  });
  return resvg.render().asPng();
}

/**
 * Sends the dynamically rendered Customer Review receipt PNG with Amount, Address,
 * and Transaction ID caption to the user's Telegram bot chat.
 */
export async function sendUserWithdrawalReceipt({
  telegramId,
  amountUsdt,
  coinSymbol = "USDT",
  network = "BEP20",
  address = "-",
  txHash = null,
  createdAt = new Date(),
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const uid = String(telegramId || "").trim();
  if (!token || !/^\d+$/.test(uid)) return false;

  const amtText = formatReceiptAmount(amountUsdt, coinSymbol);
  const bscScanUrl = txHash ? `https://bscscan.com/tx/${txHash}` : null;
  const caption = [
    `✅ <b>WITHDRAWAL PAID SUCCESSFULLY!</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `💰 <b>Amount:</b> <code>${escapeXml(amtText)}</code>`,
    `🌐 <b>Network:</b> ${escapeXml(coinSymbol)} (${escapeXml(network)})`,
    `💳 <b>Address:</b>`,
    `<code>${escapeXml(address || "-")}</code>`,
    ...(txHash
      ? [``, `🔗 <b>Transaction ID:</b>`, `<code>${escapeXml(txHash)}</code>`]
      : []),
  ].join("\n");

  const replyMarkup = bscScanUrl
    ? { inline_keyboard: [[{ text: "🔍 View on BscScan", url: bscScanUrl }]] }
    : undefined;

  try {
    const pngBuffer = renderWithdrawalReceiptPng({ amountUsdt, coinSymbol, createdAt });
    const form = new FormData();
    form.append("chat_id", uid);
    form.append("photo", new Blob([pngBuffer], { type: "image/png" }), "withdrawal-receipt.png");
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
    if (replyMarkup) {
      form.append("reply_markup", JSON.stringify(replyMarkup));
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    if (data?.ok) return true;
  } catch {
    // Fallback to sendMessage below if photo upload fails
  }

  try {
    const fallbackRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: uid,
        text: caption,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    const fallbackData = await fallbackRes.json();
    return Boolean(fallbackData?.ok);
  } catch {
    return false;
  }
}

/**
 * Notifies the user via Telegram bot immediately when a manual withdrawal
 * is submitted and awaiting admin approval.
 */
export async function sendUserWithdrawalProcessing({
  telegramId,
  amountUsdt,
  coinSymbol = "USDT",
  network = "BEP20",
  address = "-",
  txId = null,
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const uid = String(telegramId || "").trim();
  if (!token || !/^\d+$/.test(uid)) return false;

  const amtText = formatReceiptAmount(amountUsdt, coinSymbol);
  const text = [
    `⏳ <b>WITHDRAWAL REQUEST PROCESSING</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `Your withdrawal request is currently processing. You will receive your payment receipt as soon as it is approved.`,
    ``,
    `💰 <b>Amount:</b> <code>${escapeXml(amtText)}</code>`,
    `🌐 <b>Network:</b> ${escapeXml(coinSymbol)} (${escapeXml(network)})`,
    `💳 <b>Address:</b>`,
    `<code>${escapeXml(address || "-")}</code>`,
    ...(txId ? [`🆔 <b>Request ID:</b> <code>tx_${escapeXml(txId)}</code>`] : []),
  ].join("\n");

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: uid,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json();
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}
