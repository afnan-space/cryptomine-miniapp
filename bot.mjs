import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { initDb, syncUser } from "./db.mjs";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) {
  throw new Error("TELEGRAM_BOT_TOKEN environment variable is required");
}
const WEBAPP_URL =
  process.env.WEBAPP_URL ||
  "https://dqqklwecvbvbg0wtnodo7sv5.179.197.255.88.sslip.io";

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

const WELCOME_CAPTION = [
  "🎉 Registration is almost complete! Open the app to launch your personal AI agent 🤖 📈",
  "",
  "💵 Top up your balance in USDT to raise the agent level and increase daily income 🚀",
  "",
  "👥 Invite partners and friends — get generous rewards for their registration and trading activity! 🎁 ✨",
].join("\n");

const WELCOME_MARKUP = {
  inline_keyboard: [
    [
      {
        text: "👉 [ Open Telegram App ] 📲",
        web_app: { url: WEBAPP_URL },
      },
    ],
  ],
};

// Preload banner once into memory; after first upload Telegram returns a reusable file_id (~10x faster JSON sends)
let bannerBuffer = null;
try {
  bannerBuffer = readFileSync(resolve("src/assets/upgrade-banner.webp"));
} catch {
  bannerBuffer = null;
}
let cachedBannerFileId = null;

// Short-lived deduplication map to prevent duplicate Neon DB syncs if a user taps /start repeatedly within 15s
const recentStartSync = new Map();

async function callTelegram(method, body) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function sendWelcome(chatId) {
  // Fast path: reuse cached Telegram file_id via tiny JSON payload
  if (cachedBannerFileId) {
    try {
      const data = await callTelegram("sendPhoto", {
        chat_id: chatId,
        photo: cachedBannerFileId,
        caption: WELCOME_CAPTION,
        reply_markup: WELCOME_MARKUP,
      });
      if (data?.ok) return;
      cachedBannerFileId = null;
    } catch {
      // Fall through to upload / text fallback
    }
  }

  // First-send multipart upload caches Telegram's file_id for all subsequent users
  if (bannerBuffer) {
    try {
      const form = new FormData();
      form.append("chat_id", String(chatId));
      form.append("photo", new Blob([bannerBuffer], { type: "image/webp" }), "banner.webp");
      form.append("caption", WELCOME_CAPTION);
      form.append("reply_markup", JSON.stringify(WELCOME_MARKUP));

      const res = await fetch(`${API_BASE}/sendPhoto`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (data?.ok) {
        if (Array.isArray(data.result?.photo) && data.result.photo.length > 0) {
          cachedBannerFileId = data.result.photo[data.result.photo.length - 1].file_id;
        }
        return;
      }
    } catch {
      // Fallback to sendMessage below
    }
  }

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: WELCOME_CAPTION,
    reply_markup: WELCOME_MARKUP,
  });
}

function syncUserInBackground(fromUser, startParam) {
  if (!fromUser?.id) return;
  const uid = String(fromUser.id);
  const now = Date.now();
  const lastSync = recentStartSync.get(uid) || 0;
  // Skip redundant DB hits if same user hit /start without a referral param within last 15s
  if (!startParam && now - lastSync < 15_000) return;

  recentStartSync.set(uid, now);
  if (recentStartSync.size > 10_000) {
    for (const [k, ts] of recentStartSync) {
      if (now - ts > 30_000) recentStartSync.delete(k);
    }
  }

  syncUser({
    telegramId: uid,
    username: fromUser.username ?? null,
    firstName: fromUser.first_name ?? null,
    startParam,
  }).catch((dbErr) => {
    console.error("Background start sync error:", dbErr?.message || dbErr);
  });
}

async function handleStartUpdate(update) {
  const msg = update?.message;
  const text = msg?.text?.trim() || "";
  if (!msg?.chat?.id || !text.startsWith("/start")) return;

  const parts = text.split(/\s+/);
  const startParam = parts.length > 1 ? parts[1] : null;

  // Send Welcome IMMEDIATELY (<50ms via file_id) while syncing DB concurrently in background
  syncUserInBackground(msg.from, startParam);
  await sendWelcome(msg.chat.id).catch((err) => {
    console.error("Welcome send error:", err?.message || err);
  });
}

async function configureBotMenu() {
  try {
    await callTelegram("setMyCommands", {
      commands: [{ command: "start", description: "Open ZORQAN Mini App" }],
    });
    await callTelegram("setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "Open",
        web_app: { url: WEBAPP_URL },
      },
    });
    console.log("Configured Telegram menu button ->", WEBAPP_URL);
  } catch (err) {
    console.error("Failed to configure menu button:", err?.message || err);
  }
}

async function pollUpdates() {
  let offset = 0;
  console.log("Telegram bot polling started for @zorqanbot (high-concurrency mode)");

  const CONCURRENCY = 30;
  while (true) {
    try {
      const res = await fetch(
        `${API_BASE}/getUpdates?timeout=25&limit=100&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(["message"]))}`,
      );
      const data = await res.json();

      if (data?.ok && Array.isArray(data.result) && data.result.length > 0) {
        offset = data.result[data.result.length - 1].update_id + 1;

        // Process updates concurrently in high-speed chunks of 30 instead of waiting one-by-one
        for (let i = 0; i < data.result.length; i += CONCURRENCY) {
          const batch = data.result.slice(i, i + CONCURRENCY);
          await Promise.allSettled(batch.map((u) => handleStartUpdate(u)));
        }
      }
    } catch (err) {
      console.error("Polling error:", err?.message || err);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

await initDb();
await configureBotMenu();
await pollUpdates();
