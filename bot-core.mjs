import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { syncUser } from "./db.mjs";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
export const WEBAPP_URL = (
  process.env.WEBAPP_URL ||
  "https://h1uee1gsi8j5xww3yx2jn4vv.201.18.210.151.sslip.io"
).replace(/\/+$/, "");

const API_BASE = BOT_TOKEN ? `https://api.telegram.org/bot${BOT_TOKEN}` : "";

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
        web_app: { url: `${WEBAPP_URL}?v=7` },
      },
    ],
  ],
};

export const REQUIRED_CHANNELS = [
  {
    id: "ch1",
    chatId: "@AirdropIdentifyOfficial",
    title: "10$ Promotion",
    url: "https://t.me/AirdropIdentifyOfficial",
  },
  {
    id: "ch2",
    chatId: "@The_Royal_Crypto",
    title: "10$ Promotion",
    url: "https://t.me/The_Royal_Crypto",
  },
];

async function checkSingleChannelMember(channel, telegramId) {
  const url = `${API_BASE}/getChatMember?chat_id=${encodeURIComponent(channel.chatId)}&user_id=${encodeURIComponent(telegramId)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      const data = await res.json();
      if (!data?.ok) {
        if (res.status >= 500 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return {
          id: channel.id,
          title: channel.title,
          url: channel.url,
          handle: channel.chatId,
          joined: false,
          error: data?.description || "Not joined",
        };
      }
      const status = data.result?.status;
      const joined =
        status === "creator" ||
        status === "administrator" ||
        status === "member" ||
        (status === "restricted" && data.result?.is_member === true);
      return {
        id: channel.id,
        title: channel.title,
        url: channel.url,
        handle: channel.chatId,
        joined,
      };
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      return {
        id: channel.id,
        title: channel.title,
        url: channel.url,
        handle: channel.chatId,
        joined: false,
        error: err instanceof Error ? err.message : "Verification check failed",
      };
    }
  }
  return {
    id: channel.id,
    title: channel.title,
    url: channel.url,
    handle: channel.chatId,
    joined: false,
  };
}

export async function checkUserChannelMembership(telegramId) {
  const uid = String(telegramId || "").trim();
  if (!/^\d+$/.test(uid)) {
    const devBypass = process.env.NODE_ENV !== "production";
    return {
      verified: devBypass,
      channels: REQUIRED_CHANNELS.map((ch) => ({
        id: ch.id,
        title: ch.title,
        url: ch.url,
        handle: ch.chatId,
        joined: devBypass,
      })),
    };
  }
  if (!API_BASE) {
    return {
      verified: false,
      channels: REQUIRED_CHANNELS.map((ch) => ({
        id: ch.id,
        title: ch.title,
        url: ch.url,
        handle: ch.chatId,
        joined: false,
        error: "Bot token not configured",
      })),
    };
  }

  const channels = await Promise.all(
    REQUIRED_CHANNELS.map((ch) => checkSingleChannelMember(ch, uid)),
  );
  return {
    verified: channels.every((c) => c.joined),
    channels,
  };
}

// Preload welcome video once into memory; after first upload Telegram returns a reusable file_id (~10x faster JSON sends)
let welcomeVideoBuffer = null;
try {
  welcomeVideoBuffer = readFileSync(resolve("src/assets/bot-welcome.mp4"));
} catch {
  welcomeVideoBuffer = null;
}
let cachedVideoFileId = null;

// Short-lived deduplication map to prevent duplicate Neon DB syncs if a user taps /start repeatedly within 15s
const recentStartSync = new Map();

export function getWebhookSecret() {
  if (!BOT_TOKEN) return "";
  return createHash("sha256").update(`zorqan-wh:${BOT_TOKEN}`).digest("hex").slice(0, 48);
}

export async function callTelegramBot(method, body) {
  if (!API_BASE) throw new Error("TELEGRAM_BOT_TOKEN environment variable is required");
  const res = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function sendWelcome(chatId) {
  if (!API_BASE) return;

  // Fast path: reuse cached Telegram file_id via tiny JSON payload
  if (cachedVideoFileId) {
    try {
      const data = await callTelegramBot("sendVideo", {
        chat_id: chatId,
        video: cachedVideoFileId,
        caption: WELCOME_CAPTION,
        reply_markup: WELCOME_MARKUP,
        supports_streaming: true,
      });
      if (data?.ok) return;
      cachedVideoFileId = null;
    } catch {
      // Fall through to upload / text fallback
    }
  }

  // First-send multipart upload caches Telegram's file_id for all subsequent users
  if (welcomeVideoBuffer) {
    try {
      const form = new FormData();
      form.append("chat_id", String(chatId));
      form.append("video", new Blob([welcomeVideoBuffer], { type: "video/mp4" }), "welcome.mp4");
      form.append("caption", WELCOME_CAPTION);
      form.append("reply_markup", JSON.stringify(WELCOME_MARKUP));
      form.append("supports_streaming", "true");

      const res = await fetch(`${API_BASE}/sendVideo`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (data?.ok) {
        cachedVideoFileId =
          data.result?.video?.file_id ||
          data.result?.animation?.file_id ||
          data.result?.document?.file_id ||
          null;
        return;
      }
    } catch {
      // Fallback to sendMessage below
    }
  }

  await callTelegramBot("sendMessage", {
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
    isPremium: Boolean(fromUser.is_premium),
  }).catch((dbErr) => {
    console.error("Background start sync error:", dbErr?.message || dbErr);
  });
}

export async function handleStartUpdate(update) {
  const msg = update?.message;
  const text = msg?.text?.trim() || "";
  if (!msg?.chat?.id || !text.startsWith("/start")) return;

  const parts = text.split(/\s+/);
  const startParam = parts.length > 1 ? parts[1] : null;

  if (startParam && msg.from?.id) {
    // Save pending referral + send welcome video concurrently so pending referral is ready when user opens Mini App
    await Promise.allSettled([
      syncUser({
        telegramId: String(msg.from.id),
        username: msg.from.username ?? null,
        firstName: msg.from.first_name ?? null,
        startParam,
        isPremium: Boolean(msg.from.is_premium),
      }).catch((dbErr) => {
        console.error("Referral start sync error:", dbErr?.message || dbErr);
      }),
      sendWelcome(msg.chat.id).catch((err) => {
        console.error("Welcome send error:", err?.message || err);
      }),
    ]);
    return;
  }

  syncUserInBackground(msg.from, null);
  await sendWelcome(msg.chat.id).catch((err) => {
    console.error("Welcome send error:", err?.message || err);
  });
}

export async function configureBotMenu() {
  try {
    await callTelegramBot("setMyCommands", {
      commands: [{ command: "start", description: "Open ZORQAN Mini App" }],
    });
    await callTelegramBot("setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "Open",
        web_app: { url: `${WEBAPP_URL}?v=7` },
      },
    });
    console.log("Configured Telegram menu button ->", WEBAPP_URL);
  } catch (err) {
    console.error("Failed to configure menu button:", err?.message || err);
  }
}
