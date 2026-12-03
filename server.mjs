import { createServer } from "node:http";
import {
  buyMiner,
  collectMining,
  creditDeposit,
  expireDepositSessionDb,
  initDb,
  markNotificationsRead,
  openGiftBox,
  pool,
  resetOpenedBoxes,
  saveDepositSessionDb,
  startStarterMining,
  submitWithdraw,
  syncUser,
} from "./db.mjs";

const PORT = Number(process.env.API_PORT || 3001);

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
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

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  try {
    if (req.method === "GET" && path === "/api/health") {
      await pool.query("SELECT 1");
      sendJson(res, 200, { ok: true, database: "neon" });
      return;
    }

    if (req.method !== "POST") {
      sendJson(res, 404, { error: "Not found" });
      return;
    }

    const body = await readJsonBody(req);

    if (path === "/api/user/sync") {
      const state = await syncUser({
        telegramId: body.telegramId,
        username: body.username ?? null,
        firstName: body.firstName ?? null,
        photoUrl: body.photoUrl ?? null,
        startParam: body.startParam ?? null,
      });
      sendJson(res, 200, state);
      return;
    }

    if (path === "/api/mining/start") {
      const state = await startStarterMining(body.telegramId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/mining/collect") {
      const result = await collectMining(body.telegramId, body.clientMinedUsdt ?? null);
      sendJson(res, 200, result);
      return;
    }

    if (path === "/api/miners/buy") {
      const state = await buyMiner(body.telegramId, body.machineId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/boxes/open") {
      const state = await openGiftBox(body.telegramId, body.boxId, body.rewardUsd);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/boxes/reset") {
      const state = await resetOpenedBoxes(body.telegramId);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/wallet/deposit/credit") {
      const state = await creditDeposit({
        telegramId: body.telegramId,
        amountUsdt: body.amountUsdt,
        coinSymbol: body.coinSymbol,
        network: body.network,
        depositAddress: body.depositAddress ?? null,
        txRef: body.txRef ?? null,
      });
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/wallet/withdraw") {
      const result = await submitWithdraw({
        telegramId: body.telegramId,
        coinSymbol: body.coinSymbol,
        network: body.network,
        address: body.address,
        minWithdraw: body.minWithdraw,
      });
      sendJson(res, 200, result);
      return;
    }

    if (path === "/api/deposit-session") {
      await saveDepositSessionDb({
        telegramId: body.telegramId,
        coinId: body.coinId,
        depositAddress: body.depositAddress,
        requestId: body.requestId ?? null,
        checkEndpoint: body.checkEndpoint ?? null,
        quotedAmountUsd: body.quotedAmountUsd ?? 3,
        expiresAt: body.expiresAt,
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (path === "/api/deposit-session/expire") {
      await expireDepositSessionDb({
        telegramId: body.telegramId,
        coinId: body.coinId,
        depositAddress: body.depositAddress ?? null,
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (path === "/api/notifications/read") {
      const state = await markNotificationsRead(body.telegramId, body.notificationId ?? null);
      sendJson(res, 200, { state });
      return;
    }

    if (path === "/api/notifications/read-all") {
      const state = await markNotificationsRead(body.telegramId, null);
      sendJson(res, 200, { state });
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    const status =
      message.includes("required") ||
      message.includes("Insufficient") ||
      message.includes("Minimum") ||
      message.includes("No Mystery") ||
      message.includes("Unknown") ||
      message.includes("Invalid")
        ? 400
        : 500;
    sendJson(res, status, { error: message });
  }
});

initDb()
  .then(() => {
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Neon DB API server listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize Neon DB:", err);
    process.exit(1);
  });
