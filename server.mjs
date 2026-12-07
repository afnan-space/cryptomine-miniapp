import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { sendWithdrawalAlertToAdmins } from "./admin-notify.mjs";
import { getWebhookSecret, handleStartUpdate } from "./bot-core.mjs";
import {
  sendPayoutChannelPost,
  sendUserWithdrawalProcessing,
  sendUserWithdrawalReceipt,
} from "./receipt-generator.mjs";
import {
  assertDeviceIpAllowed,
  buyMiner,
  collectMining,
  expireDepositSessionDb,
  getRecentCompletedPayouts,
  initDb,
  markNotificationsRead,
  openGiftBox,
  pool,
  processMiningAndBalanceAlerts,
  resetOpenedBoxes,
  saveDepositSessionDb,
  startStarterMining,
  submitWithdraw,
  syncUser,
  verifyAndCreditRelayDeposit,
} from "./db.mjs";

const PORT = Number(process.env.API_PORT || 3001);

const RELAY_QUOTE_URL = "https://api.relay.link/quote/v2";
const TREASURY_EVM_ADDRESS = "0x3e7e5beeaefa098367bf2c9d6bfd03f3b14b9542";
const BASE_CHAIN_ID = 8453;
const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const RELAY_DEPOSIT_TTL_MS = 10 * 60 * 1000;

let livePayoutsCache = { data: null, fetchedAt: 0 };
const LIVE_PAYOUTS_CACHE_MS = 15_000;

async function fetchChannelLivePayouts() {
  const res = await fetch("https://t.me/s/ZORQAN_PAYOUT", {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const blocks = html.split('class="tgme_widget_message_wrap').slice(1);
  const parsed = [];
  for (const block of blocks) {
    const textMatch = block.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    if (!textMatch) continue;
    const plain = textMatch[1]
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const amtMatch = plain.match(/\+?\s*(\d+(?:\.\d+)?)\s*(USDT|BNB|TON)/i);
    if (!amtMatch) continue;
    const amountUsdt = Math.round(parseFloat(amtMatch[1]) * 100000) / 100000;
    const coinSymbol = amtMatch[2].toUpperCase();
    const userMatch = plain.match(/@([a-zA-Z0-9_*]+)/);
    const toMatch = plain.match(/Send To:\s*([0-9a-zA-Z.*_-]+)/i);
    const addrMatches = plain.match(/0x[a-fA-F0-9]{4}\.\.\.[a-fA-F0-9]{4}/g);
    const addressMasked = toMatch?.[1] || addrMatches?.[addrMatches.length - 1] || "0x****...****";
    const dt = block.match(/datetime="([^"]+)"/)?.[1] || new Date().toISOString();
    const postId = block.match(/data-post="([^"]+)"/)?.[1] || `tg-${parsed.length}`;
    const bscScanUrl = block.match(/href="(https:\/\/bscscan\.com\/tx\/[^"]+)"/)?.[1] || null;
    const txHash = bscScanUrl ? bscScanUrl.split("/tx/")[1] : null;
    parsed.push({
      id: `ch-${postId}`,
      userMasked: userMatch ? `@${userMatch[1]}` : "@miner***",
      addressMasked,
      amountUsdt,
      coinSymbol,
      network: coinSymbol === "TON" ? "TON" : "BEP20",
      txHash,
      bscScanUrl,
      createdAt: dt,
    });
  }
  return parsed.reverse();
}

const RELAY_COIN_CONFIG = {
  usdt: {
    originChainId: 56,
    originCurrency: "0x55d398326f99059ff775485246999027b3197955",
    amount: "3000000000000000000",
    originUser: TREASURY_EVM_ADDRESS,
  },
  ton: {
    originChainId: 224235520,
    originCurrency: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
    amount: "1000000000",
    originUser: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
  },
  bnb: {
    originChainId: 56,
    originCurrency: "0x0000000000000000000000000000000000000000",
    amount: "10000000000000000",
    originUser: TREASURY_EVM_ADDRESS,
  },
};

// Sliding-window in-memory rate limiters (sized for high-concurrency mobile CGNAT)
const rateBuckets = new Map();
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [k, v] of rateBuckets) {
    if (v.length === 0 || v[v.length - 1] < cutoff) rateBuckets.delete(k);
  }
}, 60_000).unref();

function checkRateLimit(key, maxHits, windowMs) {
  const now = Date.now();
  let hits = rateBuckets.get(key);
  if (!hits) {
    hits = [];
    rateBuckets.set(key, hits);
  }
  while (hits.length > 0 && now - hits[0] > windowMs) {
    hits.shift();
  }
  if (hits.length >= maxHits) return false;
  hits.push(now);
  return true;
}

function getClientIp(req) {
  const realIp = String(req.headers["cf-connecting-ip"] || req.headers["x-real-ip"] || "").trim();
  return realIp || req.socket?.remoteAddress || "unknown";
}

function isLocalLoopbackRequest(req) {
  if (process.env.NODE_ENV === "production") return false;
  if (req.headers["cf-connecting-ip"] || req.headers["x-real-ip"]) return false;
  const host = String(req.headers.host || "").toLowerCase();
  const isLocalHost =
    host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
  const ip = String(req.socket?.remoteAddress || "");
  const isLoopIp = ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
  return isLocalHost && isLoopIp;
}

function verifyTelegramInitData(initDataRaw) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !initDataRaw || typeof initDataRaw !== "string") return null;

  const params = new URLSearchParams(initDataRaw);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;

  const authDate = Number(params.get("auth_date") || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || Math.abs(nowSec - authDate) > 86400) {
    return null;
  }

  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k !== "hash") pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computedHex = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const a = Buffer.from(computedHex, "hex");
  const b = Buffer.from(hash.toLowerCase(), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  let parsedUser = null;
  try {
    parsedUser = JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
  if (!parsedUser?.id) return null;

  return {
    telegramId: String(parsedUser.id),
    username: parsedUser.username ?? null,
    firstName: parsedUser.first_name ?? null,
    photoUrl: parsedUser.photo_url ?? null,
    startParam: params.get("start_param") ?? null,
    isPremium: Boolean(parsedUser.is_premium),
  };
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Init-Data, X-Device-Id",
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 256 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      body += chunk.toString("utf8");
    });
    req.on("end", () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const SENSITIVE_PATHS = new Set([
  "/api/wallet/withdraw",
  "/api/wallet/deposit/credit",
  "/api/boxes/open",
  "/api/miners/buy",
  "/api/relay/quote",
]);

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Init-Data, X-Device-Id",
    });
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;
  const clientIp = getClientIp(req);

  if (path !== "/api/telegram/webhook" && !checkRateLimit(`ip:${clientIp}`, 600, 60_000)) {
    sendJson(res, 429, { error: "Too many requests. Please slow down." });
    return;
  }

  try {
    if (req.method === "GET" && path === "/api/health") {
      await pool.query("SELECT 1");
      sendJson(res, 200, { ok: true, database: "neon" });
      return;
    }

    if (req.method === "GET" && path === "/api/payouts/live") {
      const now = Date.now();
      if (!livePayoutsCache.data || now - livePayoutsCache.fetchedAt > LIVE_PAYOUTS_CACHE_MS) {
        const [channelPayouts, dbPayouts] = await Promise.all([
          fetchChannelLivePayouts().catch(() => []),
          getRecentCompletedPayouts(10).catch(() => []),
        ]);
        const seenTx = new Set();
        const combined = [];
        for (const item of [...dbPayouts, ...channelPayouts]) {
          const key = item.txHash || item.id;
          if (seenTx.has(key)) continue;
          seenTx.add(key);
          combined.push(item);
          if (combined.length >= 20) break;
        }
        livePayoutsCache = { data: combined, fetchedAt: now };
      }
      sendJson(res, 200, { payouts: livePayoutsCache.data });
      return;
    }

    if (req.method !== "POST") {
      sendJson(res, 404, { error: "Not found" });
      return;
    }

    const body = await readJsonBody(req);

    if (path === "/api/telegram/webhook") {
      const expectedSecret = getWebhookSecret();
      const gotSecret = String(req.headers["x-telegram-bot-api-secret-token"] || "");
      const a = Buffer.from(expectedSecret);
      const b = Buffer.from(gotSecret);
      if (!expectedSecret || a.length !== b.length || !timingSafeEqual(a, b)) {
        sendJson(res, 401, { error: "Unauthorized webhook" });
        return;
      }
      handleStartUpdate(body).catch((err) => {
        console.error("Webhook update error:", err?.message || err);
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    const initDataHeader = req.headers["x-telegram-init-data"];
    const signedUser = verifyTelegramInitData(initDataHeader);

    let authTelegramId = null;
    if (signedUser) {
      authTelegramId = signedUser.telegramId;
      if (body.telegramId && String(body.telegramId).trim() !== authTelegramId) {
        console.warn(
          `[SECURITY] Spoofed telegramId rejected: body=${body.telegramId} signed=${authTelegramId} ip=${clientIp}`,
        );
        sendJson(res, 401, { error: "Unauthorized identity mismatch" });
        return;
      }
    } else if (isLocalLoopbackRequest(req)) {
      authTelegramId = body.telegramId ? String(body.telegramId).trim() : null;
    } else {
      console.warn(`[SECURITY] Unauthenticated API request blocked path=${path} ip=${clientIp}`);
      sendJson(res, 401, { error: "Unauthorized: Open inside Telegram Mini App" });
      return;
    }

    if (!authTelegramId) {
      sendJson(res, 400, { error: "telegramId is required" });
      return;
    }

    if (!checkRateLimit(`user:${authTelegramId}`, 120, 60_000)) {
      sendJson(res, 429, { error: "Too many requests. Please slow down." });
      return;
    }

    if (SENSITIVE_PATHS.has(path)) {
      if (!checkRateLimit(`sens:${authTelegramId}`, 30, 60_000)) {
        sendJson(res, 429, { error: "Too many actions. Try again in a minute." });
        return;
      }
    }

    const deviceId = String(req.headers["x-device-id"] || body.deviceId || "").trim() || null;

    if (path === "/api/user/sync") {
      const state = await syncUser({
        telegramId: authTelegramId,
        username: signedUser ? signedUser.username : (body.username ?? null),
        firstName: signedUser ? signedUser.firstName : (body.firstName ?? null),
        photoUrl: signedUser ? signedUser.photoUrl : (body.photoUrl ?? null),
        startParam: signedUser?.startParam ?? body.startParam ?? null,
        isPremium: signedUser ? signedUser.isPremium : Boolean(body.isPremium),
        deviceId,
        clientIp,
      });
      sendJson(res, 200, state);
      return;
    }

    await assertDeviceIpAllowed(authTelegramId, { deviceId, clientIp });

    if (path === "/api/mining/start") {
      const state = await startStarterMining(authTelegramId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/mining/collect") {
      const result = await collectMining(authTelegramId);
      sendJson(res, 200, result);
      return;
    }

    if (path === "/api/miners/buy") {
      const state = await buyMiner(authTelegramId, body.machineId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/boxes/open") {
      const result = await openGiftBox(authTelegramId, body.boxId);
      sendJson(res, 200, result);
      return;
    }

    if (path === "/api/boxes/reset") {
      const state = await resetOpenedBoxes(authTelegramId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/relay/quote") {
      const coinId = String(body.coinId || "").toLowerCase();
      const cfg = RELAY_COIN_CONFIG[coinId];
      if (!cfg) {
        sendJson(res, 400, { error: "Unsupported deposit coin" });
        return;
      }
      const relayApiKey = process.env.RELAY_API_KEY;
      if (!relayApiKey) {
        sendJson(res, 500, { error: "Payment gateway not configured" });
        return;
      }

      const response = await fetch(RELAY_QUOTE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": relayApiKey,
        },
        body: JSON.stringify({
          user: cfg.originUser,
          recipient: TREASURY_EVM_ADDRESS,
          originChainId: cfg.originChainId,
          destinationChainId: BASE_CHAIN_ID,
          originCurrency: cfg.originCurrency,
          destinationCurrency: BASE_USDC_ADDRESS,
          amount: cfg.amount,
          tradeType: "EXACT_INPUT",
          useDepositAddress: true,
          refundTo: cfg.originUser,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        sendJson(res, 502, { error: data?.message || "Failed to generate deposit address" });
        return;
      }
      const depositAddress = data?.steps?.[0]?.depositAddress;
      if (!depositAddress) {
        sendJson(res, 502, { error: "Relay did not return a deposit address" });
        return;
      }
      const checkEndpoint =
        data?.steps?.[0]?.items?.[0]?.check?.endpoint ??
        (data?.requestId ? `/intents/status/v3?requestId=${data.requestId}` : undefined);
      const parsedUsd = parseFloat(data?.details?.currencyOut?.amountUsd ?? "");
      const quotedAmountUsd = Number.isFinite(parsedUsd) && parsedUsd > 0 ? parsedUsd : 3;
      const createdAt = Date.now();
      const expiresAt = createdAt + RELAY_DEPOSIT_TTL_MS;

      await saveDepositSessionDb({
        telegramId: authTelegramId,
        coinId,
        depositAddress,
        requestId: data?.requestId ?? null,
        checkEndpoint: checkEndpoint ?? null,
        quotedAmountUsd,
        expiresAt,
      });

      sendJson(res, 200, {
        depositAddress,
        requestId: data?.requestId,
        checkEndpoint,
        quotedAmountUsd,
        createdAt,
        expiresAt,
      });
      return;
    }

    if (path === "/api/relay/status") {
      const checkEndpoint = String(body.checkEndpoint || "").trim();
      if (!/^\/intents\/[a-zA-Z0-9_/?=&.-]+$/.test(checkEndpoint) || checkEndpoint.includes("..")) {
        sendJson(res, 400, { error: "Invalid checkEndpoint" });
        return;
      }
      const relayApiKey = process.env.RELAY_API_KEY;
      if (!relayApiKey) {
        sendJson(res, 500, { error: "Payment gateway not configured" });
        return;
      }
      const response = await fetch(`https://api.relay.link${checkEndpoint}`, {
        method: "GET",
        headers: { "x-api-key": relayApiKey },
      });
      if (!response.ok) {
        sendJson(res, 502, { error: "Failed to check deposit status" });
        return;
      }
      const data = await response.json();
      const rawUsd = parseFloat(
        data?.details?.currencyOut?.amountUsd ?? data?.outTxs?.[0]?.amountUsd ?? "",
      );
      sendJson(res, 200, {
        status: typeof data?.status === "string" ? data.status : "waiting",
        amountUsd: Number.isFinite(rawUsd) && rawUsd > 0 ? rawUsd : undefined,
      });
      return;
    }

    if (path === "/api/wallet/deposit/credit") {
      const state = await verifyAndCreditRelayDeposit({
        telegramId: authTelegramId,
        depositAddress: body.depositAddress,
        coinSymbol: body.coinSymbol,
        network: body.network,
      });
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/wallet/withdraw") {
      const result = await submitWithdraw({
        telegramId: authTelegramId,
        coinSymbol: body.coinSymbol,
        network: body.network,
        address: body.address,
        amount: body.amount,
      });
      if (result.notificationPayload) {
        sendWithdrawalAlertToAdmins(result.notificationPayload).catch((err) => {
          console.error("Admin withdrawal alert error:", err?.message || err);
        });
        if (
          result.status === "Completed" &&
          result.notificationPayload.txHash &&
          /^\d+$/.test(String(authTelegramId))
        ) {
          livePayoutsCache.fetchedAt = 0;
          Promise.allSettled([
            sendUserWithdrawalReceipt({
              telegramId: authTelegramId,
              amountUsdt: result.amount,
              coinSymbol: body.coinSymbol || "USDT",
              network: body.network || "BEP20",
              address: body.address,
              txHash: result.notificationPayload.txHash,
              createdAt: new Date(),
            }),
            sendPayoutChannelPost({
              telegramId: authTelegramId,
              username: result.notificationPayload.username || null,
              firstName: result.notificationPayload.firstName || null,
              amountUsdt: result.amount,
              coinSymbol: body.coinSymbol || "USDT",
              fromAddress: result.notificationPayload.fromAddress || null,
              toAddress: body.address,
              txHash: result.notificationPayload.txHash,
              bscScanUrl: result.notificationPayload.bscScanUrl || null,
              createdAt: new Date(),
            }),
          ]).catch(() => {});
        } else if (result.status === "Pending" && /^\d+$/.test(String(authTelegramId))) {
          sendUserWithdrawalProcessing({
            telegramId: authTelegramId,
            amountUsdt: result.amount,
            coinSymbol: body.coinSymbol || "USDT",
            network: body.network || "BEP20",
            address: body.address,
            txId: result.notificationPayload.txId,
          }).catch(() => {});
        }
      }
      sendJson(res, 200, {
        amount: result.amount,
        status: result.status,
        state: result.state,
      });
      return;
    }

    if (path === "/api/deposit-session") {
      // Sessions are created server-side only inside /api/relay/quote to prevent spoofed session injection
      sendJson(res, 403, { error: "Forbidden: deposit sessions are server-managed" });
      return;
    }

    if (path === "/api/deposit-session/expire") {
      await expireDepositSessionDb({
        telegramId: authTelegramId,
        coinId: body.coinId,
        depositAddress: body.depositAddress ?? null,
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (path === "/api/notifications/read") {
      const state = await markNotificationsRead(authTelegramId, body.notificationId ?? null);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/notifications/read-all") {
      const state = await markNotificationsRead(authTelegramId, null);
      sendJson(res, 200, { state });
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    if (err && typeof err === "object" && err.code === "MULTI_ACCOUNT") {
      sendJson(res, 403, {
        error: "Multi-account detected on this device or IP",
        code: "MULTI_ACCOUNT",
        supportBot: "@ZORQAN_SUPPORT_BOT",
      });
      return;
    }
    const message = err instanceof Error ? err.message : "Internal server error";
    const isForbidden = message.includes("suspended") || message.includes("Unauthorized");
    const isClientErr =
      message.includes("required") ||
      message.includes("Insufficient") ||
      message.includes("Minimum") ||
      message.includes("Daily Limit") ||
      message.includes("No Mystery") ||
      message.includes("already") ||
      message.includes("still running") ||
      message.includes("Unknown") ||
      message.includes("Unsupported") ||
      message.includes("Invalid") ||
      message.includes("not confirmed") ||
      message.includes("No active deposit");

    if (isForbidden) {
      sendJson(res, 403, { error: message });
    } else if (isClientErr) {
      sendJson(res, 400, { error: message });
    } else {
      console.error("Unhandled API error:", err);
      sendJson(res, 500, { error: "Internal server error" });
    }
  }
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.on("error", (err) => {
  console.error("HTTP server error:", err?.message || err);
  if (err?.code === "EADDRINUSE") {
    process.exit(1);
  }
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception (kept alive):", err?.message || err);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection (kept alive):", reason);
});

initDb()
  .then(() => {
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Neon DB API server listening on http://localhost:${PORT}`);
    });
    // Background sweep for 0.01$ claim ready, 24h mining stopped, and 0.10$ withdrawal ready bot SMS
    setTimeout(() => {
      processMiningAndBalanceAlerts().catch(() => {});
    }, 10_000);
    setInterval(() => {
      processMiningAndBalanceAlerts().catch(() => {});
    }, 45_000);
  })
  .catch((err) => {
    console.error("Failed to initialize Neon DB:", err);
    process.exit(1);
  });
