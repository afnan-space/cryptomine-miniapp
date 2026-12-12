import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import {
  executeHotWalletPayout,
  getConnectedHotWalletAddress,
  getHotWalletBalancesRpc,
} from "./hot-wallet.mjs";
import {
  sendDepositCreditedSms,
  sendMiningClaimAvailableSms,
  sendMiningStoppedSms,
  sendReferralJoinedSms,
  sendWithdrawalAvailableSms,
} from "./user-notify.mjs";

function loadEnvFile() {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore .env read errors
  }
}

loadEnvFile();

function getConnectionString() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("DATABASE_URL environment variable is not set");
  }
  // Use verify-full when sslmode=require is present to match pg v9 / Neon TLS
  return raw.replace("sslmode=require", "sslmode=verify-full");
}

export const pool = new Pool({
  connectionString: getConnectionString(),
  max: 45,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 5_000,
  keepAlive: true,
});

// Prevent Neon serverless/PgBouncer idle connection drops from crashing Node
pool.on("error", (err) => {
  console.error("Postgres pool background client error:", err?.message || err);
});

export const MINER_CATALOG = {
  m5: { id: "m5", name: "Stone Miner", priceNum: 3, dailyYield: 0.2 },
  m10: { id: "m10", name: "Coal Miner", priceNum: 5, dailyYield: 0.35 },
  m6: { id: "m6", name: "Steam Miner", priceNum: 8, dailyYield: 0.6 },
  m4: { id: "m4", name: "Frost Miner", priceNum: 13, dailyYield: 1 },
  m3: { id: "m3", name: "Plasma Miner", priceNum: 20, dailyYield: 1.6 },
  m1: { id: "m1", name: "Crystal Miner", priceNum: 30, dailyYield: 2.5 },
  m8: { id: "m8", name: "Gold Miner", priceNum: 50, dailyYield: 4.5 },
  m7: { id: "m7", name: "Magma Miner", priceNum: 100, dailyYield: 10 },
  m2: { id: "m2", name: "Lava Miner", priceNum: 200, dailyYield: 22 },
  m9: { id: "m9", name: "Quantum Miner", priceNum: 500, dailyYield: 60 },
};

export const REFERRAL_REWARDS = {
  spinsPerInvite: 1,
  coinsPerInvite: 10,
  commissionRate: 0.08,
  minDepositUsd: 3,
};

export const STARTER_PLAN = {
  dailyYieldUsd: 0.01,
  durationDays: 20,
};

export const COIN_DAILY_RATE = 0.00005; // 0.005% per day (1 Coin = $1 -> 10 Coins = $0.0005/day)

let initPromise = null;

export async function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      const ddlClient = await pool.connect();
      try {
        await ddlClient.query("BEGIN");
        // Serialize concurrent container startups (server + bot + admin-bot) so DDL never deadlocks
        await ddlClient.query("SELECT pg_advisory_xact_lock(74839201)");
        await ddlClient.query(`
        CREATE TABLE IF NOT EXISTS users (
          telegram_id TEXT PRIMARY KEY,
          username TEXT,
          first_name TEXT,
          photo_url TEXT,
          total_balance_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          deposit_balance_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          mined_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          mining_rate_per_sec DOUBLE PRECISION NOT NULL DEFAULT 0,
          mining_started BOOLEAN NOT NULL DEFAULT FALSE,
          mining_started_at TIMESTAMPTZ,
          mining_expires_at TIMESTAMPTZ,
          last_mined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          coins INTEGER NOT NULL DEFAULT 0,
          gift_boxes_available INTEGER NOT NULL DEFAULT 3,
          opened_boxes JSONB NOT NULL DEFAULT '{}'::jsonb,
          owned_miners JSONB NOT NULL DEFAULT '{}'::jsonb,
          refer_code TEXT UNIQUE,
          referred_by TEXT REFERENCES users(telegram_id) ON DELETE SET NULL,
          pending_referred_by TEXT REFERENCES users(telegram_id) ON DELETE SET NULL,
          total_refer INTEGER NOT NULL DEFAULT 0,
          referral_bonus_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          total_withdrawn_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          has_deposited BOOLEAN NOT NULL DEFAULT FALSE,
          is_telegram_premium BOOLEAN NOT NULL DEFAULT FALSE,
          boxes_opened_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS referrals (
          id SERIAL PRIMARY KEY,
          referrer_id TEXT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
          referred_id TEXT NOT NULL UNIQUE REFERENCES users(telegram_id) ON DELETE CASCADE,
          referred_username TEXT,
          referred_name TEXT,
          referred_avatar TEXT,
          reward_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          spins_awarded INTEGER NOT NULL DEFAULT 1,
          coins_awarded INTEGER NOT NULL DEFAULT 10,
          commission_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS transactions (
          id SERIAL PRIMARY KEY,
          telegram_id TEXT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          amount_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          coin_delta INTEGER NOT NULL DEFAULT 0,
          coin_symbol TEXT,
          network TEXT,
          address TEXT,
          tx_ref TEXT,
          status TEXT NOT NULL DEFAULT 'Completed',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS deposit_sessions (
          id SERIAL PRIMARY KEY,
          telegram_id TEXT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
          coin_id TEXT NOT NULL,
          deposit_address TEXT NOT NULL,
          request_id TEXT,
          check_endpoint TEXT,
          quoted_amount_usd DOUBLE PRECISION NOT NULL DEFAULT 3,
          status TEXT NOT NULL DEFAULT 'waiting',
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          telegram_id TEXT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
          category TEXT NOT NULL DEFAULT 'system',
          title_en TEXT NOT NULL,
          title_ru TEXT NOT NULL,
          body_en TEXT NOT NULL,
          body_ru TEXT NOT NULL,
          unread BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS device_ip_locks (
          lock_key TEXT PRIMARY KEY,
          owner_telegram_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_device_ip_locks_owner ON device_ip_locks(owner_telegram_id);

        CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(telegram_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_transactions_user_type_created ON transactions(telegram_id, type, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_transactions_pending_wd ON transactions(created_at ASC) WHERE type = 'withdraw' AND status = 'Pending';
        CREATE INDEX IF NOT EXISTS idx_transactions_completed_wd ON transactions(created_at DESC) WHERE type = 'withdraw' AND status = 'Completed';
        CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_tx_ref_unique ON transactions(tx_ref) WHERE tx_ref IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_deposit_sessions_user ON deposit_sessions(telegram_id, coin_id, expires_at DESC);
        CREATE INDEX IF NOT EXISTS idx_deposit_sessions_reconcile
          ON deposit_sessions(status, created_at DESC)
          WHERE status IN ('waiting', 'pending', 'expired');
        CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(telegram_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_users_created_desc ON users(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));
        CREATE INDEX IF NOT EXISTS idx_users_vip_deposit ON users(deposit_balance_usdt DESC, created_at DESC) WHERE deposit_balance_usdt > 0 OR has_deposited = TRUE;

        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_started BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_started_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_expires_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_cycle_ends_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS multi_banned BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS multi_unbanned BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS is_telegram_premium BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS boxes_opened_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS device_id TEXT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_ip TEXT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS wd_available_notified BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS claim_available_notified BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_stopped_notified BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_referred_by TEXT REFERENCES users(telegram_id) ON DELETE SET NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS withdraw_ads_watched INTEGER NOT NULL DEFAULT 0;

        CREATE TABLE IF NOT EXISTS broadcast_jobs (
          id SERIAL PRIMARY KEY,
          admin_chat_id TEXT NOT NULL,
          progress_message_id INTEGER,
          text_content TEXT,
          photo_base64 TEXT,
          photo_filename TEXT,
          photo_mime TEXT,
          user_bot_photo_file_id TEXT,
          buttons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          status TEXT NOT NULL DEFAULT 'running',
          total_users INTEGER NOT NULL DEFAULT 0,
          processed INTEGER NOT NULL DEFAULT 0,
          sent INTEGER NOT NULL DEFAULT 0,
          blocked INTEGER NOT NULL DEFAULT 0,
          failed INTEGER NOT NULL DEFAULT 0,
          last_cursor_id TEXT NOT NULL DEFAULT '',
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          finished_at TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS idx_users_multi_banned ON users (telegram_id) WHERE multi_banned = TRUE AND multi_unbanned = FALSE;
        CREATE INDEX IF NOT EXISTS idx_users_active_mining_alerts
          ON users (mining_cycle_ends_at)
          WHERE (mining_started = TRUE OR owned_miners != '{}'::jsonb) AND is_banned = FALSE;
        ALTER TABLE users ALTER COLUMN mined_usdt SET DEFAULT 0;
        ALTER TABLE users ALTER COLUMN mining_rate_per_sec SET DEFAULT 0;
        ALTER TABLE users ALTER COLUMN owned_miners SET DEFAULT '{}'::jsonb;

        UPDATE users
        SET mining_cycle_ends_at = COALESCE(mining_started_at, last_mined_at, NOW()) + INTERVAL '24 hours'
        WHERE mining_started = TRUE AND mining_cycle_ends_at IS NULL;
      `);
        const seedRes = await ddlClient.query(
          `SELECT value FROM app_settings WHERE key = 'alert_flags_seeded_done_v1'`,
        );
        if (seedRes.rows.length === 0) {
          await ddlClient.query(`
          UPDATE users
          SET mining_stopped_notified = TRUE
          WHERE mining_cycle_ends_at IS NOT NULL
            AND mining_cycle_ends_at < NOW() - INTERVAL '15 minutes'
            AND mining_stopped_notified = FALSE;
          UPDATE users
          SET wd_available_notified = TRUE
          WHERE total_balance_usdt >= 0.1
            AND wd_available_notified = FALSE;
          INSERT INTO app_settings (key, value)
          VALUES ('alert_flags_seeded_done_v1', '{"done":true}'::jsonb)
          ON CONFLICT (key) DO NOTHING;
        `);
        }
        const promoBoxRes = await ddlClient.query(
          `SELECT value FROM app_settings WHERE key = 'gift_box_bonus_grant_v1'`,
        );
        if (promoBoxRes.rows.length === 0) {
          await ddlClient.query(`
          UPDATE users
          SET gift_boxes_available = gift_boxes_available + 1,
              opened_boxes = '{}'::jsonb,
              updated_at = NOW();
          INSERT INTO app_settings (key, value)
          VALUES ('gift_box_bonus_grant_v1', '{"done":true}'::jsonb)
          ON CONFLICT (key) DO NOTHING;
        `);
        }
        await ddlClient.query("COMMIT");
      } catch (err) {
        await ddlClient.query("ROLLBACK").catch(() => {});
        initPromise = null;
        throw err;
      } finally {
        ddlClient.release();
      }
    })();
  }
  return initPromise;
}

function computeDailyYieldUsd(ownedMiners, miningStarted = false, miningExpiresAt = null, coins = 0) {
  let daily = 0;
  const hasPaid = Object.values(ownedMiners || {}).some((v) => Number(v) > 0);
  const starterActive =
    Boolean(miningStarted) &&
    (!miningExpiresAt || Date.now() < new Date(miningExpiresAt).getTime());
  if (starterActive) {
    daily += STARTER_PLAN.dailyYieldUsd;
  }
  if (Boolean(miningStarted) || hasPaid) {
    daily += (Number(coins) || 0) * COIN_DAILY_RATE;
  }
  if (ownedMiners && typeof ownedMiners === "object") {
    for (const [id, lvl] of Object.entries(ownedMiners)) {
      const levelNum = Number(lvl) || 0;
      if (levelNum <= 0) continue;
      const machine = MINER_CATALOG[id];
      if (machine) {
        daily += machine.dailyYield * levelNum;
      }
    }
  }
  return Math.round(daily * 100000) / 100000;
}

function computeMiningRate(ownedMiners, miningStarted = false, miningExpiresAt = null, coins = 0) {
  const daily = computeDailyYieldUsd(ownedMiners, miningStarted, miningExpiresAt, coins);
  return daily > 0 ? daily / 86400 : 0;
}

/**
 * Computes mined USDT accrued up to min(now, cycleEnd), extending cycleEnd if needed
 * so a cycle never stops before reaching the full daily yield (e.g. 0.01$).
 */
function roundMinedPrecision(val) {
  return Math.round((Number(val) || 0) * 10000000000) / 10000000000;
}

function computeCycleAccrual(row, nowMs = Date.now()) {
  const hasPaid = Object.values(row.owned_miners || {}).some((v) => Number(v) > 0);
  const isActive = Boolean(row.mining_started) || hasPaid;
  const daily = computeDailyYieldUsd(
    row.owned_miners,
    row.mining_started,
    row.mining_expires_at,
    row.coins,
  );
  const rate = daily > 0 ? daily / 86400 : 0;
  const baseMined = Math.max(0, Number(row.mined_usdt) || 0);
  if (!isActive || rate <= 0) {
    return {
      accrued: roundMinedPrecision(baseMined),
      rate,
      daily,
      cycleEndsMs: null,
      cycleCompleted: false,
    };
  }
  const lastMs = new Date(row.last_mined_at || nowMs).getTime();
  const rawCycleEndsMs = row.mining_cycle_ends_at
    ? new Date(row.mining_cycle_ends_at).getTime()
    : nowMs + 86400 * 1000;
  const msToReachDaily = daily > baseMined ? ((daily - baseMined) / rate) * 1000 : 0;
  const cycleEndsMs = Math.max(rawCycleEndsMs, lastMs + msToReachDaily);
  const effectiveEndMs = Math.min(nowMs, cycleEndsMs);
  const elapsedSec = Math.max(0, (effectiveEndMs - lastMs) / 1000);
  let accrued = baseMined + elapsedSec * rate;
  const cycleCompleted = nowMs >= cycleEndsMs;
  if (cycleCompleted && accrued < daily) {
    accrued = daily;
  }
  return {
    accrued: roundMinedPrecision(accrued),
    rate,
    daily,
    cycleEndsMs,
    cycleCompleted,
  };
}

function normalizeHandle(username) {
  if (!username) return null;
  const clean = String(username).trim().replace(/^@+/, "");
  return clean || null;
}

function roundUsdt(val) {
  return Math.round((Number(val) || 0) * 100000) / 100000;
}

function roundMined(val) {
  return Math.round((Number(val) || 0) * 100000000) / 100000000;
}

async function findReferrer(client, cleanCode, { forUpdate = false } = {}) {
  // Fast indexed lookup stages avoid slow multi-column OR scans at 100k+ users
  const cols = forUpdate ? "*" : "telegram_id";
  const lock = forUpdate ? " FOR UPDATE" : "";

  const byId = await client.query(
    `SELECT ${cols} FROM users WHERE telegram_id = $1 LIMIT 1${lock}`,
    [cleanCode],
  );
  if (byId.rows.length > 0) return byId.rows[0];

  const byCode = await client.query(
    `SELECT ${cols} FROM users WHERE refer_code = $1 OR refer_code = $2 LIMIT 1${lock}`,
    [cleanCode, `ref_${cleanCode}`],
  );
  if (byCode.rows.length > 0) return byCode.rows[0];

  const cleanHandle = cleanCode.replace(/^@+/, "");
  if (!cleanHandle) return null;
  const byUsername = await client.query(
    `SELECT ${cols} FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1${lock}`,
    [cleanHandle],
  );
  return byUsername.rows[0] || null;
}

async function savePendingReferral(client, userRow, rawRefParam) {
  if (!rawRefParam || userRow.referred_by || userRow.pending_referred_by) return null;
  const hasPaid = Object.values(userRow.owned_miners || {}).some((v) => Number(v) > 0);
  if (userRow.mining_started || hasPaid) return null;

  const cleanCode = String(rawRefParam).trim().replace(/^ref_/i, "");
  if (!cleanCode) return null;

  const referrer = await findReferrer(client, cleanCode);
  if (!referrer || referrer.telegram_id === userRow.telegram_id) return null;

  await client.query(
    `UPDATE users
     SET pending_referred_by = $1,
         updated_at = NOW()
     WHERE telegram_id = $2
       AND referred_by IS NULL
       AND pending_referred_by IS NULL
       AND mining_started = FALSE`,
    [referrer.telegram_id, userRow.telegram_id],
  );
  return referrer.telegram_id;
}

async function creditPendingReferralOnMiningStart(client, userRow, fallbackStartParam = null) {
  const hasPaidBefore = Object.values(userRow.owned_miners || {}).some((v) => Number(v) > 0);
  if (userRow.mining_started || hasPaidBefore || userRow.referred_by) return null;

  const refToApply = userRow.pending_referred_by || fallbackStartParam || null;
  if (!refToApply) return null;

  const referralEvent = await applyReferralAttribution(client, userRow, refToApply);
  if (!referralEvent && userRow.pending_referred_by) {
    await client.query(`UPDATE users SET pending_referred_by = NULL WHERE telegram_id = $1`, [
      userRow.telegram_id,
    ]);
  }
  return referralEvent;
}

async function applyReferralAttribution(client, userRow, rawRefParam) {
  if (!rawRefParam || userRow.referred_by) return null;
  const cleanCode = String(rawRefParam).trim().replace(/^ref_/i, "");
  if (!cleanCode) return null;

  const referrer = await findReferrer(client, cleanCode, { forUpdate: true });
  if (!referrer) return null;
  if (referrer.telegram_id === userRow.telegram_id) return null;

  const insertRef = await client.query(
    `INSERT INTO referrals (
       referrer_id, referred_id, referred_username, referred_name, referred_avatar,
       reward_usdt, spins_awarded, coins_awarded, status
     )
     VALUES ($1, $2, $3, $4, $5, 0, $6, $7, 'active')
     ON CONFLICT (referred_id) DO NOTHING
     RETURNING id`,
    [
      referrer.telegram_id,
      userRow.telegram_id,
      userRow.username ? `@${userRow.username}` : `@user_${userRow.telegram_id}`,
      userRow.first_name || (userRow.username ? `@${userRow.username}` : `User ${userRow.telegram_id}`),
      userRow.photo_url || null,
      REFERRAL_REWARDS.spinsPerInvite,
      REFERRAL_REWARDS.coinsPerInvite,
    ],
  );

  if (insertRef.rows.length === 0) return null;

  await client.query(
    `UPDATE users SET referred_by = $1, pending_referred_by = NULL, updated_at = NOW() WHERE telegram_id = $2`,
    [referrer.telegram_id, userRow.telegram_id],
  );

  // Accrue referrer's mined USDT up to min(now, cycleEnd) before applying the new coin-boosted rate
  const { accrued } = computeCycleAccrual(referrer);
  const newCoins = (Number(referrer.coins) || 0) + REFERRAL_REWARDS.coinsPerInvite;
  const newRate = computeMiningRate(
    referrer.owned_miners,
    referrer.mining_started,
    referrer.mining_expires_at,
    newCoins,
  );

  await client.query(
    `UPDATE users
     SET total_refer = GREATEST(total_refer + 1, (SELECT COUNT(*)::int FROM referrals WHERE referrer_id = $5)),
         gift_boxes_available = gift_boxes_available + $1,
         coins = $2,
         mined_usdt = $3,
         mining_rate_per_sec = $4,
         last_mined_at = NOW(),
         updated_at = NOW()
     WHERE telegram_id = $5`,
    [REFERRAL_REWARDS.spinsPerInvite, newCoins, accrued, newRate, referrer.telegram_id],
  );

  const friendDisplay = userRow.username
    ? `@${userRow.username}`
    : userRow.first_name || userRow.telegram_id;

  await client.query(
    `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_delta, status)
     VALUES ($1, 'referral', $2, 0, $3, 'Completed')`,
    [
      referrer.telegram_id,
      `Referral Invite (${friendDisplay})`,
      REFERRAL_REWARDS.coinsPerInvite,
    ],
  );

  await client.query(
    `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
     VALUES ($1, 'referral', $2, $3, $4, $5)`,
    [
      referrer.telegram_id,
      "New Referral Joined!",
      "Новый реферал!",
      `${friendDisplay} joined via your link and started mining. +${REFERRAL_REWARDS.spinsPerInvite} Spin & +${REFERRAL_REWARDS.coinsPerInvite} Coins credited!`,
      `${friendDisplay} присоединился по вашей ссылке и запустил майнинг. Начислено +${REFERRAL_REWARDS.spinsPerInvite} спин и +${REFERRAL_REWARDS.coinsPerInvite} монет!`,
    ],
  );

  return {
    referrerTelegramId: referrer.telegram_id,
    referredDisplay: friendDisplay,
  };
}

async function maybeNotifyWithdrawalAvailable(telegramId) {
  const uid = String(telegramId || "").trim();
  if (!/^\d+$/.test(uid)) return;
  try {
    const res = await pool.query(
      `UPDATE users
       SET wd_available_notified = TRUE
       WHERE telegram_id = $1
         AND total_balance_usdt >= 0.1
         AND wd_available_notified = FALSE
         AND is_banned = FALSE
       RETURNING total_balance_usdt`,
      [uid],
    );
    if (res.rows.length > 0) {
      await sendWithdrawalAvailableSms({
        telegramId: uid,
        balanceUsdt: res.rows[0].total_balance_usdt,
      });
    }
  } catch {
    // non-fatal alert failure
  }
}

async function maybeNotifyUserMiningStatus(userRow) {
  const uid = String(userRow?.telegram_id || "").trim();
  if (!/^\d+$/.test(uid) || userRow?.is_banned) return;
  try {
    const { accrued, rate, cycleCompleted } = computeCycleAccrual(userRow);
    if (rate <= 0) return;

    if (cycleCompleted && !userRow.mining_stopped_notified) {
      const res = await pool.query(
        `UPDATE users
         SET mining_stopped_notified = TRUE
         WHERE telegram_id = $1
           AND mining_stopped_notified = FALSE
           AND is_banned = FALSE
         RETURNING telegram_id`,
        [uid],
      );
      if (res.rows.length > 0) {
        await sendMiningStoppedSms({ telegramId: uid, minedUsdt: accrued });
      }
      return;
    }

    if (!cycleCompleted && accrued >= 0.01 && !userRow.claim_available_notified) {
      const res = await pool.query(
        `UPDATE users
         SET claim_available_notified = TRUE
         WHERE telegram_id = $1
           AND claim_available_notified = FALSE
           AND is_banned = FALSE
         RETURNING telegram_id`,
        [uid],
      );
      if (res.rows.length > 0) {
        await sendMiningClaimAvailableSms({ telegramId: uid, minedUsdt: accrued });
      }
    }
  } catch {
    // non-fatal alert failure
  }
}

function buildDeviceIpLockKeys({ deviceId = null, clientIp = null }) {
  const keys = [];
  const cleanDev = String(deviceId || "").trim();
  if (/^[a-zA-Z0-9_-]{8,96}$/.test(cleanDev)) {
    keys.push({ key: `dev:${cleanDev}`, cleanDev });
  }
  const cleanIp = String(clientIp || "").trim();
  if (cleanIp && cleanIp !== "unknown" && cleanIp.length <= 80) {
    keys.push({ key: `ip:${cleanIp}`, cleanIp });
  }
  return {
    lockKeys: keys.map((k) => k.key),
    cleanDev: /^[a-zA-Z0-9_-]{8,96}$/.test(cleanDev) ? cleanDev : null,
    cleanIp: cleanIp && cleanIp !== "unknown" && cleanIp.length <= 80 ? cleanIp : null,
  };
}

export async function assertDeviceIpAllowed() {
  // Multiple accounts per device/IP are allowed; never block or ban users.
  return;
}

/**
 * Ensures a user exists in Neon DB, updates profile info, accrues offline mining,
 * and attributes referral if startParam is provided. Multiple accounts per device/IP are allowed.
 */
export async function syncUser({
  telegramId,
  username = null,
  firstName = null,
  photoUrl = null,
  startParam = null,
  isPremium = false,
  deviceId = null,
  clientIp = null,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  if (!uid) throw new Error("telegramId is required");

  const cleanUsername = normalizeHandle(username);
  const referCode = uid;
  const { cleanDev, cleanIp } = buildDeviceIpLockKeys({ deviceId, clientIp });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let existing = await client.query(
      `SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`,
      [uid],
    );

    let userRow;
    let justCreated = false;
    if (existing.rows.length === 0) {
      let inserted = await client.query(
        `INSERT INTO users (
           telegram_id, username, first_name, photo_url, refer_code,
           mined_usdt, mining_rate_per_sec, mining_started, owned_miners, is_telegram_premium
         )
         VALUES ($1, $2, $3, $4, $5, 0, 0, FALSE, '{}'::jsonb, $6)
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [uid, cleanUsername, firstName, photoUrl, referCode, Boolean(isPremium)],
      );
      if (inserted.rows.length === 0) {
        existing = await client.query(
          `SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`,
          [uid],
        );
        if (existing.rows.length === 0) {
          // Unique conflict was on refer_code — insert cleanly with a disambiguated refer_code
          const uniqueRef = `${uid}_${Math.random().toString(36).slice(2, 6)}`;
          inserted = await client.query(
            `INSERT INTO users (
               telegram_id, username, first_name, photo_url, refer_code,
               mined_usdt, mining_rate_per_sec, mining_started, owned_miners, is_telegram_premium
             )
             VALUES ($1, $2, $3, $4, $5, 0, 0, FALSE, '{}'::jsonb, $6)
             ON CONFLICT (telegram_id) DO NOTHING
             RETURNING *`,
            [uid, cleanUsername, firstName, photoUrl, uniqueRef, Boolean(isPremium)],
          );
          if (inserted.rows.length === 0) {
            existing = await client.query(
              `SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`,
              [uid],
            );
          }
        }
      }
      if (inserted.rows.length > 0) {
        userRow = inserted.rows[0];
        justCreated = true;

        // Seed welcome notification for new users
        await client.query(
          `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
           VALUES
             ($1, 'system', 'Start Your 20-Day Mining Plan', 'Запустите майнинг на 20 дней',
              'Tap "Start Mining" on Home to begin earning 0.01$ USDT per day.',
              'Нажмите «Start Mining» на главной, чтобы получать 0.01$ USDT в день.')`,
          [uid],
        );
      }
    }

    if (!justCreated) {
      const row = existing.rows[0];
      const nowMs = Date.now();
      const { accrued, rate, cycleEndsMs } = computeCycleAccrual(row, nowMs);

      const updated = await client.query(
        `UPDATE users
         SET username = COALESCE($1, username),
             first_name = COALESCE($2, first_name),
             photo_url = COALESCE($3, photo_url),
             mined_usdt = $4,
             mining_rate_per_sec = $5,
             mining_cycle_ends_at = CASE
               WHEN $11::double precision IS NOT NULL THEN to_timestamp($11::double precision / 1000.0)
               WHEN (mining_started = TRUE OR owned_miners != '{}'::jsonb) AND mining_cycle_ends_at IS NULL
                 THEN to_timestamp(($10::double precision + 86400000.0) / 1000.0)
               ELSE mining_cycle_ends_at
             END,
             is_telegram_premium = CASE WHEN $7::boolean IS TRUE THEN TRUE ELSE is_telegram_premium END,
             device_id = COALESCE($8, device_id),
             last_ip = COALESCE($9, last_ip),
             last_mined_at = to_timestamp($10::double precision / 1000.0),
             updated_at = NOW()
         WHERE telegram_id = $6
         RETURNING *`,
        [
          cleanUsername,
          firstName,
          photoUrl,
          accrued,
          rate,
          uid,
          Boolean(isPremium),
          cleanDev,
          cleanIp,
          nowMs,
          cycleEndsMs,
        ],
      );
      userRow = updated.rows[0];
    }

    if (startParam) {
      await savePendingReferral(client, userRow, startParam);
    }

    await client.query("COMMIT");

    if (!userRow.wd_available_notified && Number(userRow.total_balance_usdt) >= 0.1) {
      maybeNotifyWithdrawalAvailable(uid).catch(() => {});
    }
    if (!justCreated) {
      maybeNotifyUserMiningStatus(userRow).catch(() => {});
    }
    await reconcileUserRecentDeposits(uid).catch(() => {});

    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getHydratedUserState(telegramId, preloadedUserRow = null) {
  await initDb();
  const uid = String(telegramId).trim();

  const res = await pool.query(
    `SELECT
       ${preloadedUserRow ? "NULL::jsonb AS user_row," : "(SELECT to_jsonb(u) FROM users u WHERE u.telegram_id = $1) AS user_row,"}
       COALESCE(
         (SELECT json_agg(t) FROM (
           SELECT id, type, title, amount_usdt, coin_delta, coin_symbol, network, address, status, created_at
           FROM transactions
           WHERE telegram_id = $1
           ORDER BY created_at DESC
           LIMIT 50
         ) t),
         '[]'::json
       ) AS tx_rows,
       COALESCE(
         (SELECT json_agg(rf) FROM (
           SELECT r.id, r.referred_id, r.referred_username, r.referred_name, r.referred_avatar,
                  r.reward_usdt, r.spins_awarded, r.coins_awarded, r.commission_usdt, r.status, r.created_at,
                  u2.has_deposited
           FROM referrals r
           LEFT JOIN users u2 ON u2.telegram_id = r.referred_id
           WHERE r.referrer_id = $1
           ORDER BY r.created_at DESC
           LIMIT 50
         ) rf),
         '[]'::json
       ) AS ref_rows,
       COALESCE(
         (SELECT json_agg(nf) FROM (
           SELECT id, category, title_en, title_ru, body_en, body_ru, unread, created_at
           FROM notifications
           WHERE telegram_id = $1
           ORDER BY created_at DESC
           LIMIT 30
         ) nf),
         '[]'::json
       ) AS notif_rows,
       (SELECT COUNT(*)::int
        FROM transactions
        WHERE telegram_id = $1
          AND type = 'gift_box'
          AND created_at >= DATE_TRUNC('day', NOW())) AS daily_boxes_opened,
       (SELECT COUNT(*)::int
        FROM transactions
        WHERE telegram_id = $1
          AND type = 'withdraw'
          AND status != 'Rejected') AS withdraw_count`,
    [uid],
  );

  const bundle = res.rows[0] || {};
  const u = preloadedUserRow || bundle.user_row;
  if (!u) return null;

  const txRes = { rows: Array.isArray(bundle.tx_rows) ? bundle.tx_rows : [] };
  const refRes = { rows: Array.isArray(bundle.ref_rows) ? bundle.ref_rows : [] };
  const notifRes = { rows: Array.isArray(bundle.notif_rows) ? bundle.notif_rows : [] };

  const dailyYieldUsd = computeDailyYieldUsd(
    u.owned_miners || {},
    u.mining_started,
    u.mining_expires_at,
    u.coins,
  );
  const accrualPreview = computeCycleAccrual(u);

  return {
    user: {
      telegramId: u.telegram_id,
      username: u.username,
      firstName: u.first_name,
      photoUrl: u.photo_url,
      totalBalanceUsdt: roundUsdt(u.total_balance_usdt),
      depositBalanceUsdt: roundUsdt(u.deposit_balance_usdt),
      minedUsdt: roundMined(accrualPreview.accrued),
      miningRatePerSec: dailyYieldUsd > 0 ? dailyYieldUsd / 86400 : 0,
      dailyYieldUsd,
      miningStarted: Boolean(u.mining_started) || Object.values(u.owned_miners || {}).some((v) => Number(v) > 0),
      miningExpiresAt: u.mining_expires_at || null,
      miningCycleEndsAt: accrualPreview.cycleEndsMs
        ? new Date(accrualPreview.cycleEndsMs).toISOString()
        : u.mining_cycle_ends_at || null,
      coins: Number(u.coins) || 0,
      giftBoxesAvailable: Number(u.gift_boxes_available) || 0,
      openedBoxes: u.opened_boxes || {},
      ownedMiners: u.owned_miners || {},
      referCode: u.refer_code || u.telegram_id,
      referredBy: u.referred_by || null,
      totalRefer: Number(u.total_refer) || 0,
      referralBonusUsdt: roundUsdt(u.referral_bonus_usdt),
      totalWithdrawnUsdt: roundUsdt(u.total_withdrawn_usdt),
      hasDeposited: Boolean(u.has_deposited),
      isPremium: Boolean(u.is_telegram_premium),
      boxesOpenedCount: Number(u.boxes_opened_count) || 0,
      dailyBoxesOpened: Number(bundle.daily_boxes_opened) || 0,
      withdrawCount: Number(bundle.withdraw_count) || 0,
    },
    history: txRes.rows.map((row) => ({
      id: `tx-${row.id}`,
      type: row.type,
      title: row.title,
      amountUsdt: roundUsdt(row.amount_usdt),
      coinDelta: Number(row.coin_delta) || 0,
      coinSymbol: row.coin_symbol,
      network: row.network,
      address: row.address,
      status: row.status,
      createdAt: row.created_at,
    })),
    referrals: refRes.rows.map((row) => ({
      id: `ref-${row.id}`,
      referredId: row.referred_id,
      name: row.referred_name || row.referred_username || `User ${row.referred_id}`,
      username: row.referred_username || `@user_${row.referred_id}`,
      avatar: row.referred_avatar || null,
      rewardEarned: roundUsdt(row.reward_usdt),
      spinsAwarded: Number(row.spins_awarded) || 1,
      coinsAwarded: Number(row.coins_awarded) || 10,
      commissionUsdt: roundUsdt(row.commission_usdt),
      status: row.has_deposited ? "mining" : row.status || "active",
      createdAt: row.created_at,
    })),
    notifications: notifRes.rows.map((row) => ({
      id: `n-${row.id}`,
      category: row.category,
      titleEn: row.title_en,
      titleRu: row.title_ru,
      bodyEn: row.body_en,
      bodyRu: row.body_ru,
      unread: Boolean(row.unread),
      createdAt: row.created_at,
    })),
  };
}

export async function startStarterMining(telegramId, startParam = null) {
  await initDb();
  const uid = String(telegramId).trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) throw new Error("Account is suspended. Contact support.");

    // Already started? Never reset/interrupt an active 24h cycle.
    if (row.mining_started && row.mining_cycle_ends_at) {
      await client.query("COMMIT");
      return await getHydratedUserState(uid);
    }

    const expiresAt = row.mining_expires_at
      ? new Date(row.mining_expires_at)
      : new Date(Date.now() + STARTER_PLAN.durationDays * 86400 * 1000);
    const rate = computeMiningRate(row.owned_miners, true, expiresAt, row.coins);
    const { accrued } = computeCycleAccrual(row);

    await client.query(
      `UPDATE users
       SET mining_started = TRUE,
           mining_started_at = COALESCE(mining_started_at, NOW()),
           mining_expires_at = COALESCE(mining_expires_at, NOW() + INTERVAL '20 days'),
           mining_cycle_ends_at = COALESCE(mining_cycle_ends_at, NOW() + INTERVAL '24 hours'),
           claim_available_notified = CASE WHEN mining_cycle_ends_at IS NULL THEN FALSE ELSE claim_available_notified END,
           mining_stopped_notified = CASE WHEN mining_cycle_ends_at IS NULL THEN FALSE ELSE mining_stopped_notified END,
           mined_usdt = $1,
           mining_rate_per_sec = $2,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $3`,
      [accrued, rate, uid],
    );

    const referralEvent = await creditPendingReferralOnMiningStart(client, row, startParam);

    await client.query("COMMIT");
    if (referralEvent?.referrerTelegramId) {
      sendReferralJoinedSms(referralEvent).catch(() => {});
    }
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function collectMining(telegramId) {
  await initDb();
  const uid = String(telegramId).trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) throw new Error("Account is suspended. Contact support.");

    const nowMs = Date.now();
    const { accrued } = computeCycleAccrual(row, nowMs);
    let collected = roundMined(accrued);
    if (collected + 1e-8 >= 0.01 && collected < 0.01) {
      collected = 0.01;
    }
    if (collected < 0.01) {
      throw new Error("Minimum claim is 0.01$");
    }

    const newBalance = roundUsdt(Number(row.total_balance_usdt) + collected);
    const nextRate = computeMiningRate(
      row.owned_miners,
      true,
      row.mining_expires_at,
      row.coins,
    );

    await client.query(
      `UPDATE users
       SET total_balance_usdt = $1,
           mined_usdt = 0,
           mining_started = TRUE,
           mining_rate_per_sec = $2,
           mining_cycle_ends_at = to_timestamp(($4::double precision + 86400000.0) / 1000.0),
           claim_available_notified = FALSE,
           mining_stopped_notified = FALSE,
           last_mined_at = to_timestamp($4::double precision / 1000.0),
           updated_at = NOW()
       WHERE telegram_id = $3`,
      [newBalance, nextRate, uid, nowMs],
    );

    if (collected > 0) {
      await client.query(
        `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
         VALUES ($1, 'mining', '24h Mining Claimed', $2, 'Completed')`,
        [uid, collected],
      );
    }

    await client.query("COMMIT");
    if (newBalance >= 0.1) {
      maybeNotifyWithdrawalAvailable(uid).catch(() => {});
    }
    return { collected, state: await getHydratedUserState(uid) };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function buyMiner(telegramId, machineId) {
  await initDb();
  const uid = String(telegramId).trim();
  const machine = MINER_CATALOG[machineId];
  if (!machine) throw new Error("Unknown miner machine");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) throw new Error("Account is suspended. Contact support.");

    if ((Number(row.owned_miners?.[machineId]) || 0) > 0) {
      throw new Error(`${machine.name} is already owned`);
    }

    const depositBal = roundUsdt(row.deposit_balance_usdt);
    if (depositBal < machine.priceNum) {
      throw new Error("Insufficient deposit balance");
    }

    const nowMs = Date.now();
    const { accrued } = computeCycleAccrual(row, nowMs);

    const owned = { ...(row.owned_miners || {}), [machineId]: 1 };
    const newRate = computeMiningRate(owned, true, row.mining_expires_at, row.coins);
    const newDepositBal = roundUsdt(depositBal - machine.priceNum);

    // Keep current 24h cycle if still active; otherwise start a fresh 24h cycle
    const hasActiveCycle =
      row.mining_cycle_ends_at && new Date(row.mining_cycle_ends_at).getTime() > nowMs;
    const cycleExpr = hasActiveCycle
      ? row.mining_cycle_ends_at
      : new Date(nowMs + 86400 * 1000);

    await client.query(
      `UPDATE users
       SET deposit_balance_usdt = $1,
           owned_miners = $2::jsonb,
           mined_usdt = $3,
           mining_rate_per_sec = $4,
           mining_started = TRUE,
           mining_cycle_ends_at = $5,
           claim_available_notified = CASE WHEN $7 THEN claim_available_notified ELSE FALSE END,
           mining_stopped_notified = CASE WHEN $7 THEN mining_stopped_notified ELSE FALSE END,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $6`,
      [newDepositBal, JSON.stringify(owned), accrued, newRate, cycleExpr, uid, Boolean(hasActiveCycle)],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
       VALUES ($1, 'miner_buy', $2, $3, 'Completed')`,
      [uid, `Activated ${machine.name}`, machine.priceNum],
    );

    const referralEvent = await creditPendingReferralOnMiningStart(client, row);

    await client.query("COMMIT");
    if (referralEvent?.referrerTelegramId) {
      sendReferralJoinedSms(referralEvent).catch(() => {});
    }
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function openGiftBox(telegramId, boxId) {
  await initDb();
  const uid = String(telegramId).trim();
  const safeBoxId = String(boxId || "main-box").trim().slice(0, 64);
  if (!safeBoxId) throw new Error("Invalid box ID");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) throw new Error("Account is suspended. Contact support.");

    if ((Number(row.gift_boxes_available) || 0) <= 0) {
      throw new Error("No Mystery Gift Boxes remaining");
    }

    const dailyBoxRes = await client.query(
      `SELECT COUNT(*)::int AS today_count
       FROM transactions
       WHERE telegram_id = $1
         AND type = 'gift_box'
         AND created_at >= DATE_TRUNC('day', NOW())`,
      [uid],
    );
    if ((Number(dailyBoxRes.rows[0]?.today_count) || 0) >= 10) {
      throw new Error("Daily Limit Reached: 10 Gift Box opens per day.");
    }

    let openedCount = Number(row.boxes_opened_count) || 0;
    if (openedCount === 0) {
      const cntRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM transactions WHERE telegram_id = $1 AND type = 'gift_box'`,
        [uid],
      );
      openedCount = Number(cntRes.rows[0]?.cnt) || 0;
    }

    const rewardType = "usdt";
    // 1st box ever: $5.00–$8.00 USDT; all subsequent boxes: $0.01–$0.02 USDT
    const rewardUsd =
      openedCount === 0
        ? Math.round((randomInt(500, 801) / 100) * 100) / 100
        : Math.round((randomInt(1, 3) / 100) * 100) / 100;
    const rewardCoins = 0;

    const rewardPayload = { rewardType, rewardUsd, rewardCoins };
    const opened = { ...(row.opened_boxes || {}), [safeBoxId]: rewardPayload };
    const newBoxes = Math.max(0, (Number(row.gift_boxes_available) || 0) - 1);
    const nextOpenedCount = openedCount + 1;

    let updatedUserRow;
    if (rewardType === "coins") {
      const { accrued } = computeCycleAccrual(row);
      const newCoins = (Number(row.coins) || 0) + rewardCoins;
      const newRate = computeMiningRate(
        row.owned_miners,
        row.mining_started,
        row.mining_expires_at,
        newCoins,
      );

      const updRes = await client.query(
        `UPDATE users
         SET coins = $1,
             mined_usdt = $2,
             mining_rate_per_sec = $3,
             gift_boxes_available = $4,
             opened_boxes = $5::jsonb,
             boxes_opened_count = $6,
             last_mined_at = NOW(),
             updated_at = NOW()
         WHERE telegram_id = $7
         RETURNING *`,
        [newCoins, accrued, newRate, newBoxes, JSON.stringify(opened), nextOpenedCount, uid],
      );
      updatedUserRow = updRes.rows[0];

      await client.query(
        `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_delta, status)
         VALUES ($1, 'gift_box', 'Mystery Gift Box Coins', 0, $2, 'Completed')`,
        [uid, rewardCoins],
      );
    } else {
      const newBalance = roundUsdt(Number(row.total_balance_usdt) + rewardUsd);

      const updRes = await client.query(
        `UPDATE users
         SET total_balance_usdt = $1,
             gift_boxes_available = $2,
             opened_boxes = $3::jsonb,
             boxes_opened_count = $4,
             updated_at = NOW()
         WHERE telegram_id = $5
         RETURNING *`,
        [newBalance, newBoxes, JSON.stringify(opened), nextOpenedCount, uid],
      );
      updatedUserRow = updRes.rows[0];

      await client.query(
        `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_delta, status)
         VALUES ($1, 'gift_box', 'Mystery Gift Box Reward', $2, 0, 'Completed')`,
        [uid, rewardUsd],
      );
    }

    await client.query("COMMIT");
    if (rewardType === "usdt" && Number(updatedUserRow?.total_balance_usdt) >= 0.1) {
      maybeNotifyWithdrawalAvailable(uid).catch(() => {});
    }
    return {
      rewardType,
      rewardUsd,
      rewardCoins,
      state: await getHydratedUserState(uid, updatedUserRow),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function resetOpenedBoxes(telegramId) {
  await initDb();
  const uid = String(telegramId).trim();
  await pool.query(
    `UPDATE users SET opened_boxes = '{}'::jsonb, updated_at = NOW() WHERE telegram_id = $1`,
    [uid],
  );
  return await getHydratedUserState(uid);
}

export const TREASURY_EVM_ADDRESS = "0x3e7e5beeaefa098367bf2c9d6bfd03f3b14b9542";

export const RELAY_COIN_META = {
  usdt: { coinSymbol: "USDT", network: "BEP20" },
  ton: { coinSymbol: "TON", network: "TON Network" },
  bnb: { coinSymbol: "BNB", network: "BEP20" },
};

/**
 * Calls Relay API with automatic timeout, safe JSON parsing, and retries on transient 429/5xx/network errors.
 */
export async function fetchRelayJson(url, options = {}, retries = 3) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(15_000),
      });
      const rawText = await resp.text();
      let data = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      const isTransient = resp.status === 429 || resp.status >= 500;
      if (isTransient && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      return { ok: resp.ok, status: resp.status, data, rawText };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr || new Error("Relay network request failed");
}

function extractVerifiedUsdFromRelayRequest(req, fallbackUsd = 3) {
  const originInput =
    req?.data?.route?.actual?.origin?.inputCurrency ??
    req?.data?.route?.quoted?.origin?.inputCurrency;
  const destOutput =
    req?.data?.route?.actual?.destination?.outputCurrency ??
    req?.data?.route?.quoted?.destination?.outputCurrency;

  const originUsd = parseFloat(originInput?.amountUsd ?? "");
  const destUsd = parseFloat(destOutput?.amountUsd ?? "");
  const originFormatted = parseFloat(originInput?.amountFormatted ?? "");
  const originSymbol = String(originInput?.currency?.symbol || "").toUpperCase();

  if (
    (originSymbol === "USDT" || originSymbol === "USDC") &&
    Number.isFinite(originFormatted) &&
    originFormatted > 0
  ) {
    if (!Number.isFinite(originUsd) || Math.abs(originUsd - originFormatted) / originFormatted <= 0.05) {
      return roundUsdt(originFormatted);
    }
    return roundUsdt(originUsd);
  }

  if (Number.isFinite(originUsd) && originUsd > 0 && Number.isFinite(destUsd) && destUsd > 0) {
    return roundUsdt(Math.max(originUsd, destUsd));
  }
  if (Number.isFinite(originUsd) && originUsd > 0) return roundUsdt(originUsd);
  if (Number.isFinite(destUsd) && destUsd > 0) return roundUsdt(destUsd);

  const fallback = roundUsdt(fallbackUsd);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 3;
}

export async function creditDeposit({
  telegramId,
  amountUsdt,
  coinSymbol = "USDT",
  network = "BEP20",
  depositAddress = null,
  txRef = null,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const amount = roundUsdt(amountUsdt);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    throw new Error("Invalid deposit amount");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) throw new Error("Account is suspended. Contact support.");

    if (txRef) {
      const existingTx = await client.query(
        `SELECT id FROM transactions WHERE tx_ref = $1 LIMIT 1`,
        [String(txRef)],
      );
      if (existingTx.rows.length > 0) {
        if (depositAddress) {
          await client.query(
            `UPDATE deposit_sessions SET status = 'success' WHERE telegram_id = $1 AND deposit_address = $2 AND status != 'success'`,
            [uid, depositAddress],
          );
        }
        await client.query("COMMIT");
        return await getHydratedUserState(uid);
      }
    }

    if (depositAddress && (!txRef || txRef === depositAddress)) {
      const sessionLock = await client.query(
        `SELECT id, status FROM deposit_sessions
         WHERE telegram_id = $1 AND deposit_address = $2
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [uid, depositAddress],
      );
      if (sessionLock.rows[0]?.status === "success") {
        await client.query("COMMIT");
        return await getHydratedUserState(uid);
      }
    }

    const newDepositBal = roundUsdt(Number(row.deposit_balance_usdt) + amount);
    await client.query(
      `UPDATE users
       SET deposit_balance_usdt = $1,
           has_deposited = TRUE,
           updated_at = NOW()
       WHERE telegram_id = $2`,
      [newDepositBal, uid],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_symbol, network, address, tx_ref, status)
       VALUES ($1, 'deposit', $2, $3, $4, $5, $6, $7, 'Completed')`,
      [uid, `${coinSymbol} (${network}) Deposit`, amount, coinSymbol, network, depositAddress, txRef],
    );

    await client.query(
      `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
       VALUES ($1, 'system', 'Deposit Credited!', 'Депозит зачислен!', $2, $3)`,
      [
        uid,
        `+${amount.toFixed(2)} USDT (${coinSymbol} • ${network}) has been credited to your Deposit Balance.`,
        `+${amount.toFixed(2)} USDT (${coinSymbol} • ${network}) зачислено на ваш депозитный баланс.`,
      ],
    );

    if (depositAddress) {
      await client.query(
        `UPDATE deposit_sessions SET status = 'success' WHERE telegram_id = $1 AND deposit_address = $2`,
        [uid, depositAddress],
      );
    }

    let creditedReferrerId = null;
    // Award 8% referral commission on 3$+ deposits
    if (row.referred_by && amount >= REFERRAL_REWARDS.minDepositUsd) {
      const commission = roundUsdt(amount * REFERRAL_REWARDS.commissionRate);
      if (commission > 0) {
        creditedReferrerId = row.referred_by;
        await client.query(
          `UPDATE users
           SET total_balance_usdt = total_balance_usdt + $1,
               referral_bonus_usdt = referral_bonus_usdt + $1,
               updated_at = NOW()
           WHERE telegram_id = $2`,
          [commission, row.referred_by],
        );

        await client.query(
          `UPDATE referrals
           SET commission_usdt = commission_usdt + $1,
               reward_usdt = reward_usdt + $1,
               status = 'mining'
           WHERE referrer_id = $2 AND referred_id = $3`,
          [commission, row.referred_by, uid],
        );

        await client.query(
          `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
           VALUES ($1, 'referral', '8% Deposit Commission', $2, 'Completed')`,
          [row.referred_by, commission],
        );

        await client.query(
          `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
           VALUES ($1, 'referral', '8% Deposit Commission', 'Комиссия 8% с депозита', $2, $3)`,
          [
            row.referred_by,
            `You earned +${commission.toFixed(2)} USDT commission from your referral's ${amount.toFixed(2)}$ deposit.`,
            `Вы получили +${commission.toFixed(2)} USDT комиссии с депозита реферала (${amount.toFixed(2)}$).`,
          ],
        );
      }
    }

    await client.query("COMMIT");
    sendDepositCreditedSms({
      telegramId: uid,
      amountUsdt: amount,
      coinSymbol,
      network,
      depositBalanceUsdt: newDepositBal,
    }).catch(() => {});
    if (creditedReferrerId) {
      maybeNotifyWithdrawalAvailable(creditedReferrerId).catch(() => {});
    }
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

const SERVER_MIN_WITHDRAW = {
  USDT: 0.1,
  TON: 3,
  BNB: 3,
};

export const AUTO_PAY_LIMITS = {
  minUsd: 0.1,
  maxUsd: 0.15,
};

const DEPOSIT_RECONCILE_LAST_CHECK = new Map();
let isDepositSweepRunning = false;

async function queryRelayDepositStatus({ depositAddress, checkEndpoint }) {
  const relayApiKey = process.env.RELAY_API_KEY;
  if (!relayApiKey) throw new Error("RELAY_API_KEY is not configured");

  let requests = [];
  let transientError = false;

  if (depositAddress) {
    try {
      const reqRes = await fetchRelayJson(
        `https://api.relay.link/requests/v3?depositAddress=${encodeURIComponent(depositAddress)}`,
        { method: "GET", headers: { "x-api-key": relayApiKey } },
      );
      if (reqRes.ok && Array.isArray(reqRes.data?.requests)) {
        requests = reqRes.data.requests.filter((r) => {
          const rec = String(r?.recipient ?? "").trim().toLowerCase();
          return !rec || rec === TREASURY_EVM_ADDRESS;
        });
      } else if (!reqRes.ok) {
        transientError = true;
      }
    } catch {
      transientError = true;
    }
  }

  let intentData = null;
  const hasValidEndpoint =
    checkEndpoint &&
    /^\/intents\/[a-zA-Z0-9_/?=&.-]+$/.test(checkEndpoint) &&
    !checkEndpoint.includes("..");

  if (requests.length === 0 && hasValidEndpoint) {
    try {
      const intentRes = await fetchRelayJson(`https://api.relay.link${checkEndpoint}`, {
        method: "GET",
        headers: { "x-api-key": relayApiKey },
      });
      if (intentRes.ok && intentRes.data) {
        intentData = intentRes.data;
        transientError = false;
      } else if (!intentRes.ok) {
        transientError = true;
      }
    } catch {
      transientError = true;
    }
  }

  const succeededRequests = requests.filter((r) => r?.status === "success");
  if (succeededRequests.length > 0) {
    return { status: "success", succeededRequests, requests, intentData, transientError: false };
  }

  const activeStatuses = new Set(["depositing", "pending", "submitted"]);
  if (requests.some((r) => activeStatuses.has(r?.status))) {
    return { status: "pending", succeededRequests: [], requests, intentData, transientError: false };
  }

  const intentStatus = typeof intentData?.status === "string" ? intentData.status : "";
  if (intentStatus === "success") {
    const actualRecipient = String(
      intentData?.details?.recipient ?? intentData?.metadata?.recipient ?? "",
    )
      .trim()
      .toLowerCase();
    if (actualRecipient && actualRecipient !== TREASURY_EVM_ADDRESS) {
      throw new Error("Deposit recipient mismatch");
    }
    return { status: "success", succeededRequests: [], requests, intentData, transientError: false };
  }
  if (activeStatuses.has(intentStatus)) {
    return { status: "pending", succeededRequests: [], requests, intentData, transientError: false };
  }

  const refunded = requests.find((r) => r?.status === "refund") || (intentStatus === "refund" ? intentData : null);
  if (refunded) {
    return {
      status: "refund",
      succeededRequests: [],
      requests,
      intentData,
      failReason: refunded?.data?.failReason || refunded?.failReason || "Deposit refunded",
      transientError: false,
    };
  }

  const failedPerm = requests.find(
    (r) =>
      r?.status === "failure" &&
      r?.data?.refundFailReason &&
      r.data.refundFailReason !== "N/A",
  );
  if (failedPerm) {
    return {
      status: "failure",
      succeededRequests: [],
      requests,
      intentData,
      failReason: failedPerm?.data?.failReason || "Deposit failed",
      transientError: false,
    };
  }

  return { status: "waiting", succeededRequests: [], requests, intentData, transientError };
}

export async function reconcileDepositSessionRow(sess, overrides = {}) {
  const uid = String(sess.telegram_id).trim();
  const addr = String(sess.deposit_address || "").trim();
  const meta = RELAY_COIN_META[String(sess.coin_id || "").toLowerCase()] || RELAY_COIN_META.usdt;
  const coinSymbol = overrides.coinSymbol || meta.coinSymbol;
  const network = overrides.network || meta.network;

  const relayState = await queryRelayDepositStatus({
    depositAddress: addr,
    checkEndpoint: sess.check_endpoint,
  });

  if (relayState.status === "success") {
    let latestState = null;
    let totalCreditedUsd = 0;

    if (relayState.succeededRequests.length > 0) {
      // Check legacy single-deposit tx_ref = depositAddress so old sessions aren't double-credited
      const legacyCheck =
        relayState.succeededRequests.length === 1
          ? await pool.query(
              `SELECT id FROM transactions WHERE telegram_id = $1 AND address = $2 AND tx_ref = $2 AND type = 'deposit' LIMIT 1`,
              [uid, addr],
            )
          : { rows: [] };

      if (legacyCheck.rows.length > 0) {
        await pool.query(
          `UPDATE deposit_sessions SET status = 'success' WHERE telegram_id = $1 AND deposit_address = $2 AND status != 'success'`,
          [uid, addr],
        );
        latestState = await getHydratedUserState(uid);
      } else {
        for (const req of relayState.succeededRequests) {
          const verifiedUsd = extractVerifiedUsdFromRelayRequest(req, sess.quoted_amount_usd);
          const txRef =
            req?.id ||
            req?.depositAddress?.depositTxHash ||
            req?.data?.inTxs?.[0]?.txHash ||
            sess.request_id ||
            addr;
          latestState = await creditDeposit({
            telegramId: uid,
            amountUsdt: verifiedUsd,
            coinSymbol,
            network,
            depositAddress: addr,
            txRef,
          });
          totalCreditedUsd = roundUsdt(totalCreditedUsd + verifiedUsd);
        }
      }
    } else {
      const rawUsd = parseFloat(
        relayState.intentData?.details?.currencyOut?.amountUsd ??
          relayState.intentData?.outTxs?.[0]?.amountUsd ??
          "",
      );
      const verifiedUsd =
        Number.isFinite(rawUsd) && rawUsd > 0
          ? roundUsdt(rawUsd)
          : roundUsdt(sess.quoted_amount_usd);
      latestState = await creditDeposit({
        telegramId: uid,
        amountUsdt: verifiedUsd,
        coinSymbol,
        network,
        depositAddress: addr,
        txRef: sess.request_id || addr,
      });
      totalCreditedUsd = verifiedUsd;
    }

    return {
      status: "success",
      credited: true,
      amountUsd: totalCreditedUsd || roundUsdt(sess.quoted_amount_usd),
      state: latestState,
      transientError: false,
    };
  }

  if (relayState.status === "pending" && sess.status === "waiting") {
    await pool.query(
      `UPDATE deposit_sessions SET status = 'pending' WHERE id = $1 AND status = 'waiting'`,
      [sess.id],
    ).catch(() => {});
  }

  return {
    status: relayState.status,
    credited: false,
    failReason: relayState.failReason,
    transientError: Boolean(relayState.transientError),
  };
}

export async function checkAndCreditRelaySession({
  telegramId,
  depositAddress = null,
  checkEndpoint = null,
  coinId = null,
  coinSymbol = null,
  network = null,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const addr = String(depositAddress || "").trim();
  const ep = String(checkEndpoint || "").trim();

  let sess = null;
  if (addr) {
    const res = await pool.query(
      `SELECT * FROM deposit_sessions
       WHERE telegram_id = $1 AND deposit_address = $2
       ORDER BY created_at DESC LIMIT 1`,
      [uid, addr],
    );
    sess = res.rows[0] || null;
  }
  if (!sess && ep) {
    const res = await pool.query(
      `SELECT * FROM deposit_sessions
       WHERE telegram_id = $1 AND check_endpoint = $2
       ORDER BY created_at DESC LIMIT 1`,
      [uid, ep],
    );
    sess = res.rows[0] || null;
  }
  if (!sess && coinId) {
    const res = await pool.query(
      `SELECT * FROM deposit_sessions
       WHERE telegram_id = $1 AND coin_id = $2
       ORDER BY created_at DESC LIMIT 1`,
      [uid, String(coinId).toLowerCase()],
    );
    sess = res.rows[0] || null;
  }

  if (!sess) {
    if (!ep && !addr) {
      return { status: "waiting", credited: false, transientError: false };
    }
    const relayState = await queryRelayDepositStatus({
      depositAddress: addr || null,
      checkEndpoint: ep || null,
    });
    return {
      status: relayState.status,
      credited: false,
      failReason: relayState.failReason,
      transientError: relayState.transientError,
    };
  }

  if (sess.status === "success") {
    return {
      status: "success",
      credited: true,
      amountUsd: roundUsdt(sess.quoted_amount_usd),
      state: await getHydratedUserState(uid),
      transientError: false,
    };
  }

  return await reconcileDepositSessionRow(sess, { coinSymbol, network });
}

export async function getActiveDepositSessionDb({ telegramId, coinId }) {
  await initDb();
  const uid = String(telegramId).trim();
  const res = await pool.query(
    `SELECT deposit_address, request_id, check_endpoint, quoted_amount_usd, expires_at, created_at
     FROM deposit_sessions
     WHERE telegram_id = $1
       AND coin_id = $2
       AND status IN ('waiting', 'pending')
       AND expires_at > NOW() + INTERVAL '60 seconds'
     ORDER BY created_at DESC
     LIMIT 1`,
    [uid, String(coinId).toLowerCase()],
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    depositAddress: r.deposit_address,
    requestId: r.request_id,
    checkEndpoint: r.check_endpoint,
    quotedAmountUsd: Number(r.quoted_amount_usd) || 3,
    createdAt: new Date(r.created_at).getTime(),
    expiresAt: new Date(r.expires_at).getTime(),
  };
}

export async function reactivateLatestDepositSessionDb({ telegramId, coinId, ttlMs = 10 * 60 * 1000 }) {
  await initDb();
  const uid = String(telegramId).trim();
  const cid = String(coinId).toLowerCase();
  const now = Date.now();
  const nextExpires = now + ttlMs;
  const res = await pool.query(
    `UPDATE deposit_sessions
     SET status = 'waiting',
         expires_at = to_timestamp($3::double precision / 1000.0)
     WHERE id = (
       SELECT id FROM deposit_sessions
       WHERE telegram_id = $1
         AND coin_id = $2
         AND status IN ('waiting', 'pending', 'expired')
         AND created_at > NOW() - INTERVAL '48 hours'
       ORDER BY created_at DESC
       LIMIT 1
     )
     RETURNING deposit_address, request_id, check_endpoint, quoted_amount_usd, expires_at, created_at`,
    [uid, cid, nextExpires],
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    depositAddress: r.deposit_address,
    requestId: r.request_id,
    checkEndpoint: r.check_endpoint,
    quotedAmountUsd: Number(r.quoted_amount_usd) || 3,
    createdAt: now,
    expiresAt: nextExpires,
  };
}

export async function reconcileUserRecentDeposits(telegramId) {
  await initDb();
  if (!process.env.RELAY_API_KEY) return;
  const uid = String(telegramId).trim();
  const res = await pool.query(
    `SELECT ds.*
     FROM deposit_sessions ds
     WHERE ds.telegram_id = $1
       AND ds.status IN ('waiting', 'pending', 'expired')
       AND ds.created_at > NOW() - INTERVAL '24 hours'
     ORDER BY ds.created_at DESC
     LIMIT 5`,
    [uid],
  );
  if (res.rows.length === 0) return;

  const seenAddresses = new Set();
  for (const sess of res.rows) {
    if (seenAddresses.has(sess.deposit_address)) continue;
    seenAddresses.add(sess.deposit_address);
    try {
      await reconcileDepositSessionRow(sess);
    } catch {
      // non-fatal
    }
  }
}

export async function reconcilePendingDepositsSweep() {
  await initDb();
  if (!process.env.RELAY_API_KEY || isDepositSweepRunning) return;
  isDepositSweepRunning = true;
  try {
    const res = await pool.query(
      `SELECT ds.*
       FROM deposit_sessions ds
       JOIN users u ON u.telegram_id = ds.telegram_id
       WHERE ds.status IN ('waiting', 'pending', 'expired')
         AND ds.created_at > NOW() - INTERVAL '48 hours'
         AND u.is_banned = FALSE
       ORDER BY ds.created_at DESC
       LIMIT 100`,
    );

    const now = Date.now();
    // Prune stale cache entries
    for (const [k, ts] of DEPOSIT_RECONCILE_LAST_CHECK) {
      if (now - ts > 60 * 60 * 1000) DEPOSIT_RECONCILE_LAST_CHECK.delete(k);
    }

    const seenAddresses = new Set();
    const dueSessions = [];
    for (const sess of res.rows) {
      if (seenAddresses.has(sess.deposit_address)) continue;
      seenAddresses.add(sess.deposit_address);

      const ageMs = now - new Date(sess.created_at).getTime();
      const minIntervalMs =
        ageMs <= 20 * 60 * 1000
          ? 8_000
          : ageMs <= 2 * 60 * 60 * 1000
            ? 60_000
            : 10 * 60 * 1000;
      const lastCheck = DEPOSIT_RECONCILE_LAST_CHECK.get(sess.deposit_address) || 0;
      if (now - lastCheck < minIntervalMs) continue;

      DEPOSIT_RECONCILE_LAST_CHECK.set(sess.deposit_address, now);
      dueSessions.push(sess);
    }

    const BATCH = 5;
    for (let i = 0; i < dueSessions.length; i += BATCH) {
      const slice = dueSessions.slice(i, i + BATCH);
      await Promise.allSettled(slice.map((s) => reconcileDepositSessionRow(s)));
    }
  } finally {
    isDepositSweepRunning = false;
  }
}

export async function verifyAndCreditRelayDeposit({
  telegramId,
  depositAddress,
  coinSymbol = "USDT",
  network = "BEP20",
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const addr = String(depositAddress || "").trim();
  if (!addr) throw new Error("Deposit address is required for verification");

  const sessRes = await pool.query(
    `SELECT * FROM deposit_sessions
     WHERE telegram_id = $1 AND deposit_address = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [uid, addr],
  );
  if (sessRes.rows.length === 0) {
    throw new Error("No active deposit session found for this address");
  }
  const sess = sessRes.rows[0];
  if (sess.status === "success") {
    return await getHydratedUserState(uid);
  }

  const result = await reconcileDepositSessionRow(sess, { coinSymbol, network });
  if (result.status !== "success" || !result.state) {
    throw new Error(`Deposit not confirmed yet (status: ${result.status || "waiting"})`);
  }
  return result.state;
}

export async function prepareWithdrawCheck({
  telegramId,
  coinSymbol,
  address,
  amount,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const sym = String(coinSymbol || "").trim().toUpperCase();
  const serverMin = SERVER_MIN_WITHDRAW[sym];
  if (!serverMin) throw new Error(`Unsupported withdrawal currency: ${sym || "unknown"}`);
  const dest = String(address || "").trim();
  if (dest.length < 10 || dest.length > 160) {
    throw new Error("Invalid destination address");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) {
      throw new Error("Account is suspended. Contact support.");
    }

    const available = roundUsdt(row.total_balance_usdt);
    let withdrawAmount = available;
    if (amount !== undefined && amount !== null && String(amount).trim() !== "") {
      const requested = Number(amount);
      if (!Number.isFinite(requested) || requested <= 0) {
        throw new Error("Invalid withdrawal amount");
      }
      withdrawAmount = roundUsdt(requested);
    }

    if (withdrawAmount < serverMin) {
      throw new Error(`Minimum withdrawal for ${sym} is ${serverMin}$`);
    }
    if (withdrawAmount > available) {
      throw new Error("Insufficient balance for withdrawal");
    }

    const limitRes = await client.query(
      `SELECT COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::int AS today_count
       FROM transactions
       WHERE telegram_id = $1
         AND type = 'withdraw'
         AND status != 'Rejected'`,
      [uid],
    );
    const todayWithdrawCount = Number(limitRes.rows[0]?.today_count) || 0;
    if (todayWithdrawCount >= 2) {
      throw new Error("Daily Limit Reached (2/2): Please try again tomorrow.");
    }

    await client.query(
      `UPDATE users SET withdraw_ads_watched = 0, updated_at = NOW() WHERE telegram_id = $1`,
      [uid],
    );
    await client.query("COMMIT");
    return { ok: true, amount: withdrawAmount, adsRequired: 5 };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function recordWithdrawAdWatched(telegramId) {
  await initDb();
  const uid = String(telegramId).trim();
  const res = await pool.query(
    `UPDATE users
     SET withdraw_ads_watched = LEAST(5, COALESCE(withdraw_ads_watched, 0) + 1),
         updated_at = NOW()
     WHERE telegram_id = $1
     RETURNING withdraw_ads_watched`,
    [uid],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  return { adsWatched: Number(res.rows[0].withdraw_ads_watched) || 0 };
}

export async function submitWithdraw({
  telegramId,
  coinSymbol,
  network,
  address,
  amount,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const sym = String(coinSymbol || "").trim().toUpperCase();
  const serverMin = SERVER_MIN_WITHDRAW[sym];
  if (!serverMin) throw new Error(`Unsupported withdrawal currency: ${sym || "unknown"}`);
  const dest = String(address || "").trim();
  if (dest.length < 10 || dest.length > 160) {
    throw new Error("Invalid destination address");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    if (row.is_banned) {
      throw new Error("Account is suspended. Contact support.");
    }

    const available = roundUsdt(row.total_balance_usdt);
    let withdrawAmount = available;
    if (amount !== undefined && amount !== null && String(amount).trim() !== "") {
      const requested = Number(amount);
      if (!Number.isFinite(requested) || requested <= 0) {
        throw new Error("Invalid withdrawal amount");
      }
      withdrawAmount = roundUsdt(requested);
    }

    if (withdrawAmount < serverMin) {
      throw new Error(`Minimum withdrawal for ${sym} is ${serverMin}$`);
    }
    if (withdrawAmount > available) {
      throw new Error("Insufficient balance for withdrawal");
    }

    const limitRes = await client.query(
      `SELECT COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::int AS today_count
       FROM transactions
       WHERE telegram_id = $1
         AND type = 'withdraw'
         AND status != 'Rejected'`,
      [uid],
    );
    const todayWithdrawCount = Number(limitRes.rows[0]?.today_count) || 0;

    if (todayWithdrawCount >= 2) {
      throw new Error("Daily Limit Reached (2/2): Please try again tomorrow.");
    }

    const adsWatched = Number(row.withdraw_ads_watched) || 0;
    if (adsWatched < 5) {
      throw new Error(`Please watch all 5 ads to confirm your free withdrawal (${adsWatched}/5).`);
    }

    const settingRes = await client.query(
      `SELECT value FROM app_settings WHERE key = 'auto_payment_enabled'`,
    );
    const autoPay = Boolean(settingRes.rows[0]?.value?.enabled);

    const remainingBalance = roundUsdt(Math.max(0, available - withdrawAmount));
    const newWithdrawn = roundUsdt(Number(row.total_withdrawn_usdt) + withdrawAmount);
    await client.query(
      `UPDATE users
       SET total_balance_usdt = $1::double precision,
           total_withdrawn_usdt = $2::double precision,
           withdraw_ads_watched = 0,
           wd_available_notified = CASE WHEN $1::double precision < 0.1 THEN FALSE ELSE wd_available_notified END,
           updated_at = NOW()
       WHERE telegram_id = $3`,
      [remainingBalance, newWithdrawn, uid],
    );

    const txInsert = await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_symbol, network, address, status)
       VALUES ($1, 'withdraw', $2, $3, $4, $5, $6, 'Pending')
       RETURNING id, created_at`,
      [uid, `${coinSymbol} (${network}) Withdraw`, withdrawAmount, coinSymbol, network, dest],
    );
    const txRow = txInsert.rows[0];

    const statsRes = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE type = 'withdraw')::int AS withdraw_count,
         COUNT(*) FILTER (WHERE type = 'deposit' AND status = 'Completed')::int AS deposit_count,
         COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'deposit' AND status = 'Completed'), 0) AS total_deposited
       FROM transactions
       WHERE telegram_id = $1`,
      [uid],
    );
    const st = statsRes.rows[0];
    const dailyYieldUsd = computeDailyYieldUsd(
      row.owned_miners || {},
      row.mining_started,
      row.mining_expires_at,
      row.coins,
    );

    await client.query("COMMIT");

    let finalStatus = "Pending";
    let txHash = null;
    let bscScanUrl = null;
    let fromAddress = null;
    let paidAmount = null;
    let paidCoin = null;
    let autoPayFallbackReason = null;

    if (autoPay) {
      if (withdrawAmount < AUTO_PAY_LIMITS.minUsd || withdrawAmount > AUTO_PAY_LIMITS.maxUsd) {
        finalStatus = "Pending";
        autoPayFallbackReason = `Auto-pay applies only to $${AUTO_PAY_LIMITS.minUsd.toFixed(2)}–$${AUTO_PAY_LIMITS.maxUsd.toFixed(2)} withdrawals (requested $${withdrawAmount.toFixed(4)} awaits manual approval).`;
      } else {
        try {
          const paidTx = await approveWithdrawalTx(txRow.id, { autoPay: true });
          finalStatus = "Completed";
          txHash = paidTx.tx_ref || null;
          bscScanUrl = paidTx.bscScanUrl || (txHash ? `https://bscscan.com/tx/${txHash}` : null);
          fromAddress = paidTx.fromAddress || null;
          paidAmount = paidTx.paidAmount ?? withdrawAmount;
          paidCoin = paidTx.paidCoin ?? coinSymbol;
        } catch (autoErr) {
          finalStatus = "Pending";
          autoPayFallbackReason = autoErr instanceof Error ? autoErr.message : String(autoErr);
        }
      }
    }

    return {
      amount: withdrawAmount,
      status: finalStatus,
      notificationPayload: {
        txId: txRow.id,
        createdAt: txRow.created_at,
        status: finalStatus,
        autoPay: autoPay && finalStatus === "Completed",
        autoPayFallbackReason,
        txHash,
        bscScanUrl,
        fromAddress,
        paidAmount,
        paidCoin,
        amountUsdt: withdrawAmount,
        coinSymbol,
        network,
        address: dest,
        telegramId: row.telegram_id,
        firstName: row.first_name || row.username || `User ${row.telegram_id}`,
        username: row.username || null,
        isBanned: Boolean(row.is_banned),
        remainingBalanceUsdt: remainingBalance,
        dailyYieldUsd,
        totalWithdrawnUsdt: newWithdrawn,
        withdrawCount: Number(st.withdraw_count) || 1,
        totalDepositedUsdt: roundUsdt(Math.max(Number(st.total_deposited) || 0, Number(row.deposit_balance_usdt) || 0)),
        depositCount: Number(st.deposit_count) || 0,
        coins: Number(row.coins) || 0,
        totalRefer: Number(row.total_refer) || 0,
      },
      state: await getHydratedUserState(uid),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function saveDepositSessionDb({
  telegramId,
  coinId,
  depositAddress,
  requestId = null,
  checkEndpoint = null,
  quotedAmountUsd = 3,
  expiresAt,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  if (!uid) throw new Error("telegramId is required");
  await pool.query(
    `INSERT INTO users (telegram_id, refer_code)
     VALUES ($1, $1)
     ON CONFLICT DO NOTHING`,
    [uid],
  );
  await pool.query(
    `INSERT INTO deposit_sessions (
       telegram_id, coin_id, deposit_address, request_id, check_endpoint, quoted_amount_usd, status, expires_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'waiting', to_timestamp($7 / 1000.0))`,
    [
      uid,
      coinId,
      depositAddress,
      requestId,
      checkEndpoint,
      quotedAmountUsd,
      expiresAt,
    ],
  );
}

export async function expireDepositSessionDb({ telegramId, coinId, depositAddress = null }) {
  await initDb();
  if (depositAddress) {
    await pool.query(
      `UPDATE deposit_sessions SET status = 'expired'
       WHERE telegram_id = $1 AND coin_id = $2 AND deposit_address = $3 AND status IN ('waiting', 'pending')`,
      [String(telegramId).trim(), coinId, depositAddress],
    );
  } else {
    await pool.query(
      `UPDATE deposit_sessions SET status = 'expired'
       WHERE telegram_id = $1 AND coin_id = $2 AND status IN ('waiting', 'pending')`,
      [String(telegramId).trim(), coinId],
    );
  }
}

export async function markNotificationsRead(telegramId, notificationId = null) {
  await initDb();
  const uid = String(telegramId).trim();
  if (notificationId) {
    const numericId = Number(String(notificationId).replace(/^n-/, ""));
    if (Number.isFinite(numericId)) {
      await pool.query(
        `UPDATE notifications SET unread = FALSE WHERE telegram_id = $1 AND id = $2`,
        [uid, numericId],
      );
    }
  } else {
    await pool.query(
      `UPDATE notifications SET unread = FALSE WHERE telegram_id = $1`,
      [uid],
    );
  }
  return await getHydratedUserState(uid);
}

/* ==================== ADMIN PANEL QUERIES & ACTIONS ==================== */

export async function getAutoPaymentEnabled() {
  await initDb();
  const res = await pool.query(`SELECT value FROM app_settings WHERE key = 'auto_payment_enabled'`);
  return Boolean(res.rows[0]?.value?.enabled);
}

export async function toggleAutoPaymentEnabled() {
  await initDb();
  const current = await getAutoPaymentEnabled();
  const next = !current;
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('auto_payment_enabled', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
     SET value = $1::jsonb, updated_at = NOW()`,
    [JSON.stringify({ enabled: next })],
  );
  return next;
}

export async function getAdminDashboardStats() {
  await initDb();
  const [
    userAgg,
    txAgg,
    sessionAgg,
    autoPay,
  ] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE telegram_id ~ '^[0-9]+$')::int AS telegram_users,
        COALESCE(SUM(total_balance_usdt), 0) AS total_available_balance,
        COALESCE(SUM(deposit_balance_usdt), 0) AS total_deposit_balance,
        COALESCE(SUM(coins), 0)::bigint AS total_coins,
        COALESCE(SUM(total_withdrawn_usdt), 0) AS total_withdrawn,
        COALESCE(SUM(referral_bonus_usdt), 0) AS total_referral_bonus,
        COUNT(*) FILTER (WHERE mining_started = TRUE)::int AS active_starters,
        COUNT(*) FILTER (WHERE has_deposited = TRUE)::int AS vip_users,
        COUNT(*) FILTER (WHERE is_banned = TRUE)::int AS manual_banned_users,
        COALESCE(SUM(total_refer), 0)::bigint AS total_refers
      FROM users
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE type = 'withdraw' AND status = 'Pending')::int AS pending_withdrawals,
        COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'withdraw' AND status = 'Pending'), 0) AS pending_withdraw_usdt,
        COUNT(*) FILTER (WHERE type = 'withdraw')::int AS total_withdrawals,
        COUNT(*) FILTER (WHERE type = 'deposit' AND status = 'Completed')::int AS credited_deposits,
        COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'deposit' AND status = 'Completed'), 0) AS total_deposited_capital,
        COUNT(*) FILTER (WHERE type = 'gift_box')::int AS total_boxes_played,
        COUNT(*) FILTER (WHERE type = 'miner_buy')::int AS total_miners_bought,
        COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'deposit' AND status = 'Completed' AND created_at >= DATE_TRUNC('day', NOW())), 0) AS today_deposits,
        COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'withdraw' AND created_at >= DATE_TRUNC('day', NOW())), 0) AS today_withdrawals
      FROM transactions
    `),
    pool.query(`
      SELECT
        COUNT(*)::int AS total_deposit_sessions,
        COUNT(*) FILTER (WHERE status IN ('waiting', 'pending') AND expires_at > NOW())::int AS active_deposit_sessions
      FROM deposit_sessions
    `),
    getAutoPaymentEnabled(),
  ]);

  const u = userAgg.rows[0];
  const t = txAgg.rows[0];
  const s = sessionAgg.rows[0];

  const totalDepositAttempts = Math.max(Number(t.credited_deposits) || 0, Number(s.total_deposit_sessions) || 0);
  const totalDepositedCapital = Math.max(
    Number(t.total_deposited_capital) || 0,
    Number(u.total_deposit_balance) || 0,
  );

  return {
    totalUsers: Number(u.total_users) || 0,
    telegramUsers: Number(u.telegram_users) || 0,
    totalAvailableBalance: roundUsdt(u.total_available_balance),
    totalDepositedCapital: roundUsdt(totalDepositedCapital),
    totalCoins: Number(u.total_coins) || 0,
    totalWithdrawn: roundUsdt(u.total_withdrawn),
    totalReferralBonus: roundUsdt(u.total_referral_bonus),
    activeStarters: Number(u.active_starters) || 0,
    vipUsers: Number(u.vip_users) || 0,
    multiBannedUsers: 0,
    manualBannedUsers: Number(u.manual_banned_users) || 0,
    totalRefers: Number(u.total_refers) || 0,
    autoPaymentEnabled: autoPay,
    pendingWithdrawalsCount: Number(t.pending_withdrawals) || 0,
    pendingWithdrawUsdt: roundUsdt(t.pending_withdraw_usdt),
    totalWithdrawals: Number(t.total_withdrawals) || 0,
    creditedDeposits: Number(t.credited_deposits) || 0,
    totalDepositAttempts,
    totalBoxesPlayed: Number(t.total_boxes_played) || 0,
    totalMinersBought: Number(t.total_miners_bought) || 0,
    todayDeposits: roundUsdt(t.today_deposits),
    todayWithdrawals: roundUsdt(t.today_withdrawals),
    activeDepositSessions: Number(s.active_deposit_sessions) || 0,
    dailyCoinLiability: roundUsdt((Number(u.total_coins) || 0) * COIN_DAILY_RATE),
  };
}

export async function listPendingWithdrawals(limit = 5, offset = 0) {
  await initDb();
  const [rowsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT t.id, t.telegram_id, t.amount_usdt, t.coin_symbol, t.network, t.address, t.created_at,
              u.username, u.first_name
       FROM transactions t
       LEFT JOIN users u ON u.telegram_id = t.telegram_id
       WHERE t.type = 'withdraw' AND t.status = 'Pending'
       ORDER BY t.created_at ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total FROM transactions WHERE type = 'withdraw' AND status = 'Pending'`,
    ),
  ]);
  return { items: rowsRes.rows, total: Number(countRes.rows[0]?.total) || 0 };
}

export async function approveWithdrawalTx(txId, options = {}) {
  await initDb();
  const numericId = Number(txId);
  const isAuto = Boolean(options?.autoPay);
  let lockedTx = null;

  // Step 1: Atomically claim transaction ('Pending' -> 'Processing') so concurrent clicks cannot double-pay
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `SELECT * FROM transactions WHERE id = $1 AND type = 'withdraw' FOR UPDATE`,
      [numericId],
    );
    if (res.rows.length === 0) throw new Error("Withdrawal request not found");
    const tx = res.rows[0];
    if (tx.status !== "Pending" || tx.tx_ref) {
      throw new Error(`Already ${tx.status}`);
    }
    if (isAuto) {
      const txAmt = roundUsdt(tx.amount_usdt);
      if (txAmt < AUTO_PAY_LIMITS.minUsd || txAmt > AUTO_PAY_LIMITS.maxUsd) {
        throw new Error(
          `Auto-pay applies only to $${AUTO_PAY_LIMITS.minUsd.toFixed(2)}–$${AUTO_PAY_LIMITS.maxUsd.toFixed(2)} withdrawals.`,
        );
      }
    }
    await client.query(`UPDATE transactions SET status = 'Processing' WHERE id = $1`, [numericId]);
    await client.query("COMMIT");
    lockedTx = tx;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Step 2: Execute real BSC Hot Wallet on-chain transfer
  let payout;
  try {
    payout = await executeHotWalletPayout({
      coinSymbol: lockedTx.coin_symbol || "USDT",
      network: lockedTx.network || "BEP20",
      toAddress: lockedTx.address,
      amountUsdt: lockedTx.amount_usdt,
    });
  } catch (err) {
    // Revert back to Pending safely if hot wallet transfer failed
    await pool.query(
      `UPDATE transactions SET status = 'Pending' WHERE id = $1 AND status = 'Processing'`,
      [numericId],
    );
    throw err;
  }

  // Step 3: Mark Completed with on-chain tx_hash and notify user
  let userRow = null;
  const finClient = await pool.connect();
  try {
    await finClient.query("BEGIN");
    await finClient.query(
      `UPDATE transactions SET status = 'Completed', tx_ref = $1 WHERE id = $2`,
      [payout.txHash, numericId],
    );
    await finClient.query(
      `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
       VALUES ($1, 'system', 'Withdrawal Paid', 'Вывод выплачен', $2, $3)`,
      [
        lockedTx.telegram_id,
        `Your withdrawal of ${Number(lockedTx.amount_usdt).toFixed(2)} USDT (${lockedTx.coin_symbol || "USDT"}) was paid. Tx: ${payout.txHash}`,
        `Ваш вывод ${Number(lockedTx.amount_usdt).toFixed(2)} USDT (${lockedTx.coin_symbol || "USDT"}) выплачен. Tx: ${payout.txHash}`,
      ],
    );
    const uRes = await finClient.query(
      `SELECT username, first_name FROM users WHERE telegram_id = $1`,
      [lockedTx.telegram_id],
    );
    userRow = uRes.rows[0] || null;
    await finClient.query("COMMIT");
  } catch (err) {
    await finClient.query("ROLLBACK");
    throw err;
  } finally {
    finClient.release();
  }

  return {
    ...lockedTx,
    status: "Completed",
    tx_ref: payout.txHash,
    bscScanUrl: payout.bscScanUrl,
    fromAddress: payout.fromAddress || null,
    username: userRow?.username || null,
    first_name: userRow?.first_name || null,
    paidAmount: payout.paidAmount,
    paidCoin: payout.coinSymbol,
    autoPay: isAuto,
  };
}

export async function rejectWithdrawalTx(txId) {
  await initDb();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `SELECT * FROM transactions WHERE id = $1 AND type = 'withdraw' FOR UPDATE`,
      [txId],
    );
    if (res.rows.length === 0) throw new Error("Withdrawal request not found");
    const tx = res.rows[0];
    if (tx.status !== "Pending") throw new Error(`Already ${tx.status}`);

    const refundAmount = roundUsdt(tx.amount_usdt);
    await client.query(`UPDATE transactions SET status = 'Rejected' WHERE id = $1`, [txId]);
    await client.query(
      `UPDATE users
       SET total_balance_usdt = total_balance_usdt + $1,
           total_withdrawn_usdt = GREATEST(0, total_withdrawn_usdt - $1),
           updated_at = NOW()
       WHERE telegram_id = $2`,
      [refundAmount, tx.telegram_id],
    );
    await client.query(
      `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
       VALUES ($1, 'system', 'Withdrawal Refunded', 'Вывод отклонён и возвращён', $2, $3)`,
      [
        tx.telegram_id,
        `Your withdrawal of ${refundAmount.toFixed(2)} USDT was declined and refunded to your balance.`,
        `Ваш вывод ${refundAmount.toFixed(2)} USDT отклонён, средства возвращены на баланс.`,
      ],
    );
    await client.query("COMMIT");
    maybeNotifyWithdrawalAvailable(tx.telegram_id).catch(() => {});
    return tx;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function findUserForAdmin(query) {
  await initDb();
  const clean = String(query || "").trim().replace(/^@+/, "");
  if (!clean) return null;
  const userRes = await pool.query(
    `SELECT * FROM users
     WHERE telegram_id = $1
        OR refer_code = $1
        OR LOWER(username) = LOWER($1)
     LIMIT 1`,
    [clean],
  );
  if (userRes.rows.length === 0) return null;
  const u = userRes.rows[0];
  const aggRes = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE type = 'withdraw')::int AS withdraw_count,
       COUNT(*) FILTER (WHERE type = 'deposit' AND status = 'Completed')::int AS deposit_count,
       COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'deposit' AND status = 'Completed'), 0) AS total_deposited
     FROM transactions
     WHERE telegram_id = $1`,
    [u.telegram_id],
  );
  const agg = aggRes.rows[0];
  const dailyYieldUsd = computeDailyYieldUsd(
    u.owned_miners || {},
    u.mining_started,
    u.mining_expires_at,
    u.coins,
  );
  return {
    user: u,
    dailyYieldUsd,
    withdrawCount: Number(agg.withdraw_count) || 0,
    depositCount: Number(agg.deposit_count) || 0,
    totalDepositedUsdt: roundUsdt(Math.max(Number(agg.total_deposited) || 0, Number(u.deposit_balance_usdt) || 0)),
  };
}

export async function adjustUserBalanceAdmin(telegramId, deltaUsdt) {
  await initDb();
  const delta = roundUsdt(deltaUsdt);
  const res = await pool.query(
    `UPDATE users
     SET total_balance_usdt = GREATEST(0, total_balance_usdt + $1),
         wd_available_notified = CASE
           WHEN GREATEST(0, total_balance_usdt + $1) < 0.1 THEN FALSE
           ELSE wd_available_notified
         END,
         updated_at = NOW()
     WHERE telegram_id = $2
     RETURNING total_balance_usdt`,
    [delta, String(telegramId)],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  const nextBal = roundUsdt(res.rows[0].total_balance_usdt);
  await pool.query(
    `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
     VALUES ($1, $2, $3, $4, 'Completed')`,
    [
      String(telegramId),
      delta >= 0 ? "referral" : "withdraw",
      delta >= 0 ? "Admin Bonus Credit" : "Admin Balance Adjustment",
      Math.abs(delta),
    ],
  );
  if (nextBal >= 0.1) {
    maybeNotifyWithdrawalAvailable(telegramId).catch(() => {});
  }
  return nextBal;
}

export async function adjustUserCoinsAdmin(telegramId, deltaCoins) {
  await initDb();
  const delta = Math.trunc(Number(deltaCoins) || 0);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [
      String(telegramId),
    ]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    const nextCoins = Math.max(0, (Number(row.coins) || 0) + delta);
    const { accrued } = computeCycleAccrual(row);
    const newRate = computeMiningRate(
      row.owned_miners,
      row.mining_started,
      row.mining_expires_at,
      nextCoins,
    );
    await client.query(
      `UPDATE users
       SET coins = $1,
           mined_usdt = $2,
           mining_rate_per_sec = $3,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $4`,
      [nextCoins, accrued, newRate, String(telegramId)],
    );
    await client.query("COMMIT");
    return nextCoins;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function grantUserGiftBoxAdmin(telegramId, count = 1) {
  await initDb();
  const res = await pool.query(
    `UPDATE users
     SET gift_boxes_available = GREATEST(0, gift_boxes_available + $1),
         updated_at = NOW()
     WHERE telegram_id = $2
     RETURNING gift_boxes_available`,
    [Math.trunc(Number(count) || 1), String(telegramId)],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  return Number(res.rows[0].gift_boxes_available);
}

export async function adjustUserDepositBalanceAdmin(telegramId, deltaUsdt) {
  await initDb();
  const delta = roundUsdt(deltaUsdt);
  const res = await pool.query(
    `UPDATE users
     SET deposit_balance_usdt = GREATEST(0, deposit_balance_usdt + $1),
         has_deposited = CASE WHEN GREATEST(0, deposit_balance_usdt + $1) > 0 THEN TRUE ELSE has_deposited END,
         updated_at = NOW()
     WHERE telegram_id = $2
     RETURNING deposit_balance_usdt`,
    [delta, String(telegramId)],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  if (delta !== 0) {
    await pool.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
       VALUES ($1, 'deposit', $2, $3, 'Completed')`,
      [
        String(telegramId),
        delta > 0 ? "Admin Deposit Credit" : "Admin Deposit Adjustment",
        Math.abs(delta),
      ],
    );
  }
  return roundUsdt(res.rows[0].deposit_balance_usdt);
}

export async function toggleUserVipAdmin(telegramId) {
  await initDb();
  const res = await pool.query(
    `UPDATE users
     SET has_deposited = NOT has_deposited,
         updated_at = NOW()
     WHERE telegram_id = $1
     RETURNING has_deposited`,
    [String(telegramId)],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  return Boolean(res.rows[0].has_deposited);
}

export async function toggleUserMiningAdmin(telegramId) {
  await initDb();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [
      String(telegramId),
    ]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];
    const nextStarted = !Boolean(row.mining_started);
    let expiresAt = row.mining_expires_at;
    if (nextStarted && (!expiresAt || new Date(expiresAt).getTime() <= Date.now())) {
      expiresAt = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    }
    const newRate = computeMiningRate(row.owned_miners, nextStarted, expiresAt, row.coins);
    const dailyYieldUsd = computeDailyYieldUsd(row.owned_miners, nextStarted, expiresAt, row.coins);
    await client.query(
      `UPDATE users
       SET mining_started = $1,
           mining_expires_at = $2,
           mining_cycle_ends_at = CASE
             WHEN $1 THEN COALESCE(mining_cycle_ends_at, NOW() + INTERVAL '24 hours')
             ELSE mining_cycle_ends_at
           END,
           mining_rate_per_sec = $3,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $4`,
      [nextStarted, expiresAt, newRate, String(telegramId)],
    );
    await client.query("COMMIT");
    return { miningStarted: nextStarted, dailyYieldUsd };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listUsersAdmin(limit = 10, offset = 0, vipOnly = false) {
  await initDb();
  const where = vipOnly ? `WHERE deposit_balance_usdt > 0 OR has_deposited = TRUE` : "";
  const orderBy = vipOnly
    ? `ORDER BY deposit_balance_usdt DESC, has_deposited DESC, created_at DESC`
    : `ORDER BY created_at DESC`;
  const [rowsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT telegram_id, username, first_name, total_balance_usdt, deposit_balance_usdt,
              coins, total_refer, total_withdrawn_usdt, has_deposited, mining_started,
              is_banned, multi_banned, multi_unbanned, created_at
       FROM users
       ${where}
       ${orderBy}
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM users ${where}`),
  ]);
  return { items: rowsRes.rows, total: Number(countRes.rows[0]?.total) || 0 };
}

export async function listWithdrawalsAdmin(limit = 10, offset = 0, status = "Completed") {
  await initDb();
  const params = status ? [limit, offset, status] : [limit, offset];
  const where = status
    ? `WHERE t.type = 'withdraw' AND t.status = $3`
    : `WHERE t.type = 'withdraw'`;
  const countWhere = status
    ? `WHERE type = 'withdraw' AND status = $1`
    : `WHERE type = 'withdraw'`;
  const countParams = status ? [status] : [];
  const [rowsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT t.id, t.telegram_id, t.amount_usdt, t.coin_symbol, t.network, t.address, t.status, t.created_at,
              u.username, u.first_name
       FROM transactions t
       LEFT JOIN users u ON u.telegram_id = t.telegram_id
       ${where}
       ORDER BY t.created_at DESC
       LIMIT $1 OFFSET $2`,
      params,
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM transactions ${countWhere}`, countParams),
  ]);
  return { items: rowsRes.rows, total: Number(countRes.rows[0]?.total) || 0 };
}

export async function listDepositsAdmin(limit = 10, offset = 0) {
  await initDb();
  const [rowsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT t.id, t.telegram_id, t.amount_usdt, t.coin_symbol, t.network, t.address, t.status, t.created_at,
              u.username, u.first_name
       FROM transactions t
       LEFT JOIN users u ON u.telegram_id = t.telegram_id
       WHERE t.type = 'deposit'
       ORDER BY t.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM transactions WHERE type = 'deposit'`),
  ]);
  return { items: rowsRes.rows, total: Number(countRes.rows[0]?.total) || 0 };
}

export async function getAllBroadcastRecipientIds() {
  await initDb();
  const res = await pool.query(
    `SELECT telegram_id FROM users WHERE telegram_id ~ '^[0-9]+$' ORDER BY telegram_id ASC`,
  );
  return res.rows.map((r) => r.telegram_id);
}

export async function getBroadcastRecipientCount() {
  await initDb();
  const res = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM users WHERE telegram_id ~ '^[0-9]+$'`,
  );
  return Number(res.rows[0]?.cnt) || 0;
}

export async function getBroadcastRecipientBatch(afterTelegramId = "", limit = 1000) {
  await initDb();
  const cursor = String(afterTelegramId || "");
  const batchSize = Math.max(1, Math.min(5000, Number(limit) || 1000));
  const res = await pool.query(
    `SELECT telegram_id
     FROM users
     WHERE telegram_id ~ '^[0-9]+$'
       AND ($1 = '' OR telegram_id > $1)
     ORDER BY telegram_id ASC
     LIMIT $2`,
    [cursor, batchSize],
  );
  return res.rows.map((r) => r.telegram_id);
}

export async function createBroadcastJob({
  adminChatId,
  progressMessageId = null,
  textContent = null,
  photoBytes = null,
  photoFilename = null,
  photoMime = null,
  userBotPhotoFileId = null,
  buttons = [],
  totalUsers = 0,
}) {
  await initDb();
  const photoBase64 = photoBytes ? Buffer.from(photoBytes).toString("base64") : null;
  const res = await pool.query(
    `INSERT INTO broadcast_jobs (
       admin_chat_id, progress_message_id, text_content, photo_base64,
       photo_filename, photo_mime, user_bot_photo_file_id, buttons_json,
       status, total_users
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'running', $9)
     RETURNING *`,
    [
      String(adminChatId),
      progressMessageId,
      textContent,
      photoBase64,
      photoFilename,
      photoMime,
      userBotPhotoFileId,
      JSON.stringify(buttons || []),
      Number(totalUsers) || 0,
    ],
  );
  return res.rows[0];
}

export async function getRunningBroadcastJob() {
  await initDb();
  const res = await pool.query(
    `SELECT * FROM broadcast_jobs WHERE status = 'running' ORDER BY id DESC LIMIT 1`,
  );
  return res.rows[0] || null;
}

export async function getBroadcastJobById(jobId) {
  await initDb();
  const res = await pool.query(`SELECT * FROM broadcast_jobs WHERE id = $1`, [Number(jobId)]);
  return res.rows[0] || null;
}

export async function updateBroadcastJobProgress(
  jobId,
  {
    processed,
    sent,
    blocked,
    failed,
    lastCursorId,
    userBotPhotoFileId = undefined,
    progressMessageId = undefined,
  },
) {
  await initDb();
  await pool.query(
    `UPDATE broadcast_jobs
     SET processed = $2,
         sent = $3,
         blocked = $4,
         failed = $5,
         last_cursor_id = $6,
         user_bot_photo_file_id = COALESCE($7, user_bot_photo_file_id),
         progress_message_id = COALESCE($8, progress_message_id),
         updated_at = NOW()
     WHERE id = $1`,
    [
      Number(jobId),
      Number(processed) || 0,
      Number(sent) || 0,
      Number(blocked) || 0,
      Number(failed) || 0,
      String(lastCursorId || ""),
      userBotPhotoFileId === undefined ? null : userBotPhotoFileId,
      progressMessageId === undefined ? null : progressMessageId,
    ],
  );
}

export async function markBroadcastJobStatus(jobId, status) {
  await initDb();
  await pool.query(
    `UPDATE broadcast_jobs
     SET status = $2,
         finished_at = CASE WHEN $2 IN ('completed', 'cancelled', 'failed') THEN NOW() ELSE finished_at END,
         updated_at = NOW()
     WHERE id = $1`,
    [Number(jobId), String(status)],
  );
}

const PRIMARY_ADMIN_ID = "8829204942";

function getAllowedAdminWhitelist() {
  const raw = process.env.ADMIN_ALLOWED_IDS || PRIMARY_ADMIN_ID;
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : [PRIMARY_ADMIN_ID];
}

export async function registerAdminChatId(chatId) {
  await initDb();
  const idStr = String(chatId).trim();
  const allowed = getAllowedAdminWhitelist();
  if (!idStr || !allowed.includes(idStr)) return allowed;
  const res = await pool.query(`SELECT value FROM app_settings WHERE key = 'admin_chat_ids'`);
  const existing = Array.isArray(res.rows[0]?.value?.ids)
    ? res.rows[0].value.ids.map(String).filter((id) => allowed.includes(id))
    : [];
  if (!existing.includes(idStr)) {
    const next = [...existing, idStr];
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('admin_chat_ids', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = NOW()`,
      [JSON.stringify({ ids: next })],
    );
    return next;
  }
  return existing;
}

export async function getAdminChatIds() {
  await initDb();
  const allowed = new Set(getAllowedAdminWhitelist());
  const res = await pool.query(`SELECT value FROM app_settings WHERE key = 'admin_chat_ids'`);
  const dbIds = Array.isArray(res.rows[0]?.value?.ids)
    ? res.rows[0].value.ids.map(String).filter((id) => allowed.has(id))
    : [];
  return Array.from(new Set([...dbIds, ...allowed]));
}

export async function toggleUserBanAdmin(telegramId) {
  await initDb();
  const res = await pool.query(
    `UPDATE users
     SET is_banned = NOT is_banned,
         updated_at = NOW()
     WHERE telegram_id = $1
     RETURNING is_banned`,
    [String(telegramId)],
  );
  if (res.rows.length === 0) throw new Error("User not found");
  return Boolean(res.rows[0].is_banned);
}

export async function getWithdrawalNotificationData(txId, extra = {}) {
  await initDb();
  const txRes = await pool.query(
    `SELECT t.*, u.first_name, u.username, u.total_balance_usdt, u.deposit_balance_usdt,
            u.coins, u.total_refer, u.total_withdrawn_usdt, u.owned_miners,
            u.mining_started, u.mining_expires_at, u.is_banned, u.multi_banned, u.multi_unbanned
     FROM transactions t
     LEFT JOIN users u ON u.telegram_id = t.telegram_id
     WHERE t.id = $1 AND t.type = 'withdraw'`,
    [Number(txId)],
  );
  if (txRes.rows.length === 0) return null;
  const r = txRes.rows[0];
  const statsRes = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE type = 'withdraw')::int AS withdraw_count,
       COUNT(*) FILTER (WHERE type = 'deposit' AND status = 'Completed')::int AS deposit_count,
       COALESCE(SUM(amount_usdt) FILTER (WHERE type = 'deposit' AND status = 'Completed'), 0) AS total_deposited
     FROM transactions
     WHERE telegram_id = $1`,
    [r.telegram_id],
  );
  const st = statsRes.rows[0];
  const dailyYieldUsd = computeDailyYieldUsd(
    r.owned_miners || {},
    r.mining_started,
    r.mining_expires_at,
    r.coins,
  );
  const txHash = r.tx_ref || extra.txHash || null;
  return {
    txId: r.id,
    createdAt: r.created_at,
    status: r.status,
    autoPay: Boolean(extra.autoPay),
    autoPayFallbackReason: extra.autoPayFallbackReason || null,
    txHash,
    bscScanUrl: txHash ? `https://bscscan.com/tx/${txHash}` : null,
    amountUsdt: roundUsdt(r.amount_usdt),
    coinSymbol: r.coin_symbol || "USDT",
    network: r.network || "BEP20",
    address: r.address || "-",
    telegramId: r.telegram_id,
    firstName: r.first_name || r.username || `User ${r.telegram_id}`,
    username: r.username || null,
    isBanned: Boolean(r.is_banned),
    remainingBalanceUsdt: roundUsdt(r.total_balance_usdt),
    dailyYieldUsd,
    totalWithdrawnUsdt: roundUsdt(r.total_withdrawn_usdt),
    withdrawCount: Number(st.withdraw_count) || 1,
    totalDepositedUsdt: roundUsdt(Math.max(Number(st.total_deposited) || 0, Number(r.deposit_balance_usdt) || 0)),
    depositCount: Number(st.deposit_count) || 0,
    coins: Number(r.coins) || 0,
    totalRefer: Number(r.total_refer) || 0,
  };
}

export async function getHotWalletAddress() {
  const connected = getConnectedHotWalletAddress();
  if (connected) return connected;
  await initDb();
  const res = await pool.query(`SELECT value FROM app_settings WHERE key = 'hot_wallet_address'`);
  const dbAddr = String(res.rows[0]?.value?.address || "").trim();
  return dbAddr || String(process.env.HOT_WALLET_ADDRESS || "").trim() || null;
}

export async function setHotWalletAddress(address) {
  await initDb();
  const clean = String(address || "").trim();
  if (clean && !/^0x[a-fA-F0-9]{40}$/.test(clean)) {
    throw new Error("Invalid EVM/BSC wallet address (must start with 0x and be 42 chars).");
  }
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('hot_wallet_address', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = NOW()`,
    [JSON.stringify({ address: clean })],
  );
  return clean || null;
}

export async function getHotWalletBalances() {
  const fallbackAddr = await getHotWalletAddress();
  return await getHotWalletBalancesRpc(fallbackAddr);
}

function maskAddress(addr) {
  const s = String(addr || "").trim();
  if (s.length <= 10) return s || "0x****";
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

function maskDisplayName(username, firstName, telegramId) {
  if (username) {
    const clean = String(username).replace(/^@+/, "");
    return clean.length <= 3 ? `@${clean}***` : `@${clean.slice(0, 3)}***`;
  }
  if (firstName) {
    const clean = String(firstName).trim();
    return clean.length <= 2 ? `${clean}***` : `${clean.slice(0, 2)}***`;
  }
  const idStr = String(telegramId || "");
  return `User ***${idStr.slice(-3) || "000"}`;
}

export async function getRecentCompletedPayouts(limit = 8) {
  await initDb();
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 8));
  const res = await pool.query(
    `SELECT t.id, t.telegram_id, t.amount_usdt, t.coin_symbol, t.network, t.address, t.tx_ref, t.created_at,
            u.username, u.first_name
     FROM transactions t
     LEFT JOIN users u ON u.telegram_id = t.telegram_id
     WHERE t.type = 'withdraw' AND t.status = 'Completed'
     ORDER BY t.created_at DESC
     LIMIT $1`,
    [safeLimit],
  );
  return res.rows.map((r) => ({
    id: `po-${r.id}`,
    userMasked: maskDisplayName(r.username, r.first_name, r.telegram_id),
    addressMasked: maskAddress(r.address),
    amountUsdt: roundUsdt(r.amount_usdt),
    coinSymbol: r.coin_symbol || "USDT",
    network: r.network || "BEP20",
    txHash: r.tx_ref || null,
    bscScanUrl: r.tx_ref ? `https://bscscan.com/tx/${r.tx_ref}` : null,
    createdAt: r.created_at,
  }));
}

let alertSweepRunning = false;

async function runBatched(items, fn, batchSize = 15) {
  for (let i = 0; i < items.length; i += batchSize) {
    await Promise.allSettled(items.slice(i, i + batchSize).map(fn));
  }
}

/**
 * Periodic worker (safe for 100k+ users) that atomically marks & dispatches:
 * 1) 24h Mining Stopped ("Mining Stop, please claim!")
 * 2) Active Mining >= 0.01 USDT ("Mining Claim is available!")
 * 3) Balance >= 0.10 USDT ("Withdrawal is available!")
 */
export async function processMiningAndBalanceAlerts() {
  if (alertSweepRunning) return { skipped: true };
  alertSweepRunning = true;
  try {
    await initDb();

    // 1) 24h Mining Stop notifications
    const stoppedRes = await pool.query(`
      WITH targets AS (
        SELECT telegram_id
        FROM users
        WHERE (mining_started = TRUE OR owned_miners != '{}'::jsonb)
          AND is_banned = FALSE
          AND mining_cycle_ends_at IS NOT NULL
          AND mining_cycle_ends_at <= NOW()
          AND mining_cycle_ends_at >= NOW() - INTERVAL '2 hours'
          AND mining_stopped_notified = FALSE
          AND COALESCE(mining_rate_per_sec, 0) > 0
          AND telegram_id ~ '^[0-9]+$'
        LIMIT 150
      )
      UPDATE users u
      SET mining_stopped_notified = TRUE
      FROM targets t
      WHERE u.telegram_id = t.telegram_id
        AND u.mining_stopped_notified = FALSE
      RETURNING u.telegram_id, u.mined_usdt, u.mining_rate_per_sec, u.last_mined_at,
                u.mining_cycle_ends_at, u.mining_started, u.mining_expires_at, u.owned_miners, u.coins
    `);
    if (stoppedRes.rows.length > 0) {
      await runBatched(stoppedRes.rows, (r) => {
        const { accrued } = computeCycleAccrual(r);
        return sendMiningStoppedSms({ telegramId: r.telegram_id, minedUsdt: accrued });
      });
    }

    // 2) Mining Claim >= 0.01$ notifications (during active cycle)
    const claimRes = await pool.query(`
      WITH targets AS (
        SELECT telegram_id
        FROM users
        WHERE (mining_started = TRUE OR owned_miners != '{}'::jsonb)
          AND is_banned = FALSE
          AND (mining_cycle_ends_at IS NULL OR mining_cycle_ends_at > NOW())
          AND claim_available_notified = FALSE
          AND COALESCE(mining_rate_per_sec, 0) > 0
          AND telegram_id ~ '^[0-9]+$'
          AND (
            COALESCE(mined_usdt, 0) +
            GREATEST(0, EXTRACT(EPOCH FROM (NOW() - COALESCE(last_mined_at, NOW())))) * mining_rate_per_sec
          ) >= 0.01
        LIMIT 150
      )
      UPDATE users u
      SET claim_available_notified = TRUE
      FROM targets t
      WHERE u.telegram_id = t.telegram_id
        AND u.claim_available_notified = FALSE
      RETURNING u.telegram_id, u.mined_usdt, u.mining_rate_per_sec, u.last_mined_at,
                u.mining_cycle_ends_at, u.mining_started, u.mining_expires_at, u.owned_miners, u.coins
    `);
    if (claimRes.rows.length > 0) {
      await runBatched(claimRes.rows, (r) => {
        const { accrued } = computeCycleAccrual(r);
        return sendMiningClaimAvailableSms({ telegramId: r.telegram_id, minedUsdt: accrued });
      });
    }

    // 3) Withdrawal >= 0.10$ notifications (catches any missed edge cases)
    const wdRes = await pool.query(`
      WITH targets AS (
        SELECT telegram_id
        FROM users
        WHERE total_balance_usdt >= 0.1
          AND wd_available_notified = FALSE
          AND is_banned = FALSE
          AND telegram_id ~ '^[0-9]+$'
        LIMIT 100
      )
      UPDATE users u
      SET wd_available_notified = TRUE
      FROM targets t
      WHERE u.telegram_id = t.telegram_id
        AND u.wd_available_notified = FALSE
      RETURNING u.telegram_id, u.total_balance_usdt
    `);
    if (wdRes.rows.length > 0) {
      await runBatched(wdRes.rows, (r) =>
        sendWithdrawalAvailableSms({
          telegramId: r.telegram_id,
          balanceUsdt: r.total_balance_usdt,
        }),
      );
    }

    return {
      stoppedCount: stoppedRes.rows.length,
      claimCount: claimRes.rows.length,
      wdCount: wdRes.rows.length,
    };
  } catch (err) {
    console.error("Mining alert sweep error:", err?.message || err);
    return { error: err?.message || String(err) };
  } finally {
    alertSweepRunning = false;
  }
}
