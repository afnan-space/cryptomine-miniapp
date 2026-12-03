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

async function callTelegram(method, body) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function sendWelcome(chatId) {
  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: "👉 [ Open Telegram App ] 📲",
          web_app: { url: WEBAPP_URL },
        },
      ],
    ],
  };

  try {
    const bannerPath = resolve("src/assets/upgrade-banner.webp");
    const fileBuf = readFileSync(bannerPath);
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("photo", new Blob([fileBuf], { type: "image/webp" }), "banner.webp");
    form.append("caption", WELCOME_CAPTION);
    form.append("reply_markup", JSON.stringify(replyMarkup));

    const res = await fetch(`${API_BASE}/sendPhoto`, {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    if (data?.ok) return;
  } catch {
    // Fallback to sendMessage below if photo upload fails
  }

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: WELCOME_CAPTION,
    reply_markup: replyMarkup,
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
  console.log("Telegram bot polling started for @zorqanbot");

  while (true) {
    try {
      const res = await fetch(
        `${API_BASE}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(["message"]))}`,
      );
      const data = await res.json();

      if (data?.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          offset = Math.max(offset, update.update_id + 1);
          const msg = update.message;
          const text = msg?.text?.trim() || "";
          if (msg?.chat?.id && text.startsWith("/start")) {
            const parts = text.split(/\s+/);
            const startParam = parts.length > 1 ? parts[1] : null;
            const fromUser = msg.from;
            if (fromUser?.id) {
              try {
                await syncUser({
                  telegramId: String(fromUser.id),
                  username: fromUser.username ?? null,
                  firstName: fromUser.first_name ?? null,
                  startParam,
                });
              } catch (dbErr) {
                console.error("Failed to sync user in Neon DB:", dbErr?.message || dbErr);
              }
            }
            await sendWelcome(msg.chat.id);
          }
        }
      }
    } catch (err) {
      console.error("Polling error:", err?.message || err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

await initDb();
await configureBotMenu();
await pollUpdates();
