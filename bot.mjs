import {
  WEBAPP_URL,
  callTelegramBot,
  configureBotMenu,
  getWebhookSecret,
  handleStartUpdate,
} from "./bot-core.mjs";
import { initDb } from "./db.mjs";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) {
  throw new Error("TELEGRAM_BOT_TOKEN environment variable is required");
}
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function ensureProductionWebhook() {
  const webhookUrl = `${WEBAPP_URL}/api/telegram/webhook`;
  const secretToken = getWebhookSecret();

  const apply = async () => {
    try {
      const info = await callTelegramBot("getWebhookInfo", {});
      if (info?.ok && info.result?.url === webhookUrl) return;
      const setRes = await callTelegramBot("setWebhook", {
        url: webhookUrl,
        secret_token: secretToken,
        max_connections: 100,
        allowed_updates: ["message"],
      });
      if (setRes?.ok) {
        console.log("Telegram webhook locked to ->", webhookUrl);
      } else {
        console.error("Failed to set Telegram webhook:", setRes);
      }
    } catch (err) {
      console.error("Webhook check error:", err?.message || err);
    }
  };

  await apply();
  setInterval(apply, 60_000);
}

async function pollUpdates() {
  let offset = 0;
  console.log("Telegram bot polling started for @zorqanbot (local dev mode)");

  const CONCURRENCY = 30;
  while (true) {
    try {
      const res = await fetch(
        `${API_BASE}/getUpdates?timeout=25&limit=100&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(["message"]))}`,
      );
      const data = await res.json();

      if (data?.ok && Array.isArray(data.result) && data.result.length > 0) {
        offset = data.result[data.result.length - 1].update_id + 1;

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

if (process.env.NODE_ENV === "production" && WEBAPP_URL.startsWith("https://")) {
  // Using Webhook in production guarantees no legacy server polling getUpdates can answer /start
  await ensureProductionWebhook();
} else {
  await pollUpdates();
}
