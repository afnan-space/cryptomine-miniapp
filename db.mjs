import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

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
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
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

let initPromise = null;

export async function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      await pool.query(`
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
          total_refer INTEGER NOT NULL DEFAULT 0,
          referral_bonus_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          total_withdrawn_usdt DOUBLE PRECISION NOT NULL DEFAULT 0,
          has_deposited BOOLEAN NOT NULL DEFAULT FALSE,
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

        CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(telegram_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_deposit_sessions_user ON deposit_sessions(telegram_id, coin_id, expires_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(telegram_id, created_at DESC);

        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_started BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_started_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mining_expires_at TIMESTAMPTZ;
        ALTER TABLE users ALTER COLUMN mined_usdt SET DEFAULT 0;
        ALTER TABLE users ALTER COLUMN mining_rate_per_sec SET DEFAULT 0;
        ALTER TABLE users ALTER COLUMN owned_miners SET DEFAULT '{}'::jsonb;
      `);
    })();
  }
  return initPromise;
}

function computeDailyYieldUsd(ownedMiners, miningStarted = false, miningExpiresAt = null) {
  let daily = 0;
  const starterActive =
    Boolean(miningStarted) &&
    (!miningExpiresAt || Date.now() < new Date(miningExpiresAt).getTime());
  if (starterActive) {
    daily += STARTER_PLAN.dailyYieldUsd;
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

function computeMiningRate(ownedMiners, miningStarted = false, miningExpiresAt = null) {
  const daily = computeDailyYieldUsd(ownedMiners, miningStarted, miningExpiresAt);
  return daily > 0 ? daily / 86400 : 0;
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

async function applyReferralAttribution(client, userRow, rawRefParam) {
  if (!rawRefParam || userRow.referred_by) return;
  const cleanCode = String(rawRefParam).trim().replace(/^ref_/i, "");
  if (!cleanCode) return;

  const refRes = await client.query(
    `SELECT telegram_id, username
     FROM users
     WHERE telegram_id = $1
        OR refer_code = $1
        OR refer_code = $2
        OR LOWER(username) = LOWER($3)
     LIMIT 1`,
    [cleanCode, `ref_${cleanCode}`, cleanCode.replace(/^@+/, "")],
  );

  if (refRes.rows.length === 0) return;
  const referrer = refRes.rows[0];
  if (referrer.telegram_id === userRow.telegram_id) return;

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

  if (insertRef.rows.length === 0) return;

  await client.query(
    `UPDATE users SET referred_by = $1, updated_at = NOW() WHERE telegram_id = $2`,
    [referrer.telegram_id, userRow.telegram_id],
  );

  await client.query(
    `UPDATE users
     SET total_refer = total_refer + 1,
         gift_boxes_available = gift_boxes_available + $1,
         coins = coins + $2,
         updated_at = NOW()
     WHERE telegram_id = $3`,
    [REFERRAL_REWARDS.spinsPerInvite, REFERRAL_REWARDS.coinsPerInvite, referrer.telegram_id],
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
      `${friendDisplay} joined via your link. +${REFERRAL_REWARDS.spinsPerInvite} Spin & +${REFERRAL_REWARDS.coinsPerInvite} Coins credited!`,
      `${friendDisplay} присоединился по вашей ссылке. Начислено +${REFERRAL_REWARDS.spinsPerInvite} спин и +${REFERRAL_REWARDS.coinsPerInvite} монет!`,
    ],
  );
}

/**
 * Ensures a user exists in Neon DB, updates profile info, accrues offline mining,
 * and attributes referral if startParam is provided.
 */
export async function syncUser({
  telegramId,
  username = null,
  firstName = null,
  photoUrl = null,
  startParam = null,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  if (!uid) throw new Error("telegramId is required");

  const cleanUsername = normalizeHandle(username);
  const referCode = uid;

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
      const inserted = await client.query(
        `INSERT INTO users (
           telegram_id, username, first_name, photo_url, refer_code,
           mined_usdt, mining_rate_per_sec, mining_started, owned_miners
         )
         VALUES ($1, $2, $3, $4, $5, 0, 0, FALSE, '{}'::jsonb)
         ON CONFLICT (telegram_id) DO NOTHING
         RETURNING *`,
        [uid, cleanUsername, firstName, photoUrl, referCode],
      );
      if (inserted.rows.length > 0) {
        userRow = inserted.rows[0];
        justCreated = true;

        // Seed welcome notification for new users
        await client.query(
          `INSERT INTO notifications (telegram_id, category, title_en, title_ru, body_en, body_ru)
           VALUES
             ($1, 'system', 'Start Your 20-Day Mining Plan', 'Запустите майнинг на 20 дней',
              'Tap "Start 1$ For 20 Day" on Home to begin earning 0.01$ USDT per day.',
              'Нажмите «Start 1$ For 20 Day» на главной, чтобы получать 0.01$ USDT в день.')`,
          [uid],
        );
      } else {
        existing = await client.query(
          `SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`,
          [uid],
        );
      }
    }

    if (!justCreated) {
      const row = existing.rows[0];
      const hasPaidMiners = Object.values(row.owned_miners || {}).some((v) => Number(v) > 0);
      const isMiningActive = Boolean(row.mining_started) || hasPaidMiners;
      const rate = computeMiningRate(row.owned_miners, row.mining_started, row.mining_expires_at);
      let accrued = roundMined(row.mined_usdt);
      if (isMiningActive && rate > 0) {
        const lastMinedMs = new Date(row.last_mined_at).getTime();
        const elapsedSec = Math.max(0, Math.min(86400 * 7, (Date.now() - lastMinedMs) / 1000));
        accrued = roundMined(Number(row.mined_usdt) + elapsedSec * rate);
      }

      const updated = await client.query(
        `UPDATE users
         SET username = COALESCE($1, username),
             first_name = COALESCE($2, first_name),
             photo_url = COALESCE($3, photo_url),
             mined_usdt = $4,
             mining_rate_per_sec = $5,
             last_mined_at = NOW(),
             updated_at = NOW()
         WHERE telegram_id = $6
         RETURNING *`,
        [cleanUsername, firstName, photoUrl, accrued, rate, uid],
      );
      userRow = updated.rows[0];
    }

    if (startParam) {
      await applyReferralAttribution(client, userRow, startParam);
      const refreshed = await client.query(`SELECT * FROM users WHERE telegram_id = $1`, [uid]);
      userRow = refreshed.rows[0];
    }

    await client.query("COMMIT");
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getHydratedUserState(telegramId) {
  await initDb();
  const uid = String(telegramId).trim();

  const [userRes, txRes, refRes, notifRes] = await Promise.all([
    pool.query(`SELECT * FROM users WHERE telegram_id = $1`, [uid]),
    pool.query(
      `SELECT id, type, title, amount_usdt, coin_delta, coin_symbol, network, address, status, created_at
       FROM transactions
       WHERE telegram_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [uid],
    ),
    pool.query(
      `SELECT r.id, r.referred_id, r.referred_username, r.referred_name, r.referred_avatar,
              r.reward_usdt, r.spins_awarded, r.coins_awarded, r.commission_usdt, r.status, r.created_at,
              u.has_deposited
       FROM referrals r
       LEFT JOIN users u ON u.telegram_id = r.referred_id
       WHERE r.referrer_id = $1
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [uid],
    ),
    pool.query(
      `SELECT id, category, title_en, title_ru, body_en, body_ru, unread, created_at
       FROM notifications
       WHERE telegram_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [uid],
    ),
  ]);

  if (userRes.rows.length === 0) return null;
  const u = userRes.rows[0];

  const dailyYieldUsd = computeDailyYieldUsd(
    u.owned_miners || {},
    u.mining_started,
    u.mining_expires_at,
  );

  return {
    user: {
      telegramId: u.telegram_id,
      username: u.username,
      firstName: u.first_name,
      photoUrl: u.photo_url,
      totalBalanceUsdt: roundUsdt(u.total_balance_usdt),
      depositBalanceUsdt: roundUsdt(u.deposit_balance_usdt),
      minedUsdt: roundMined(u.mined_usdt),
      miningRatePerSec: dailyYieldUsd > 0 ? dailyYieldUsd / 86400 : 0,
      dailyYieldUsd,
      miningStarted: Boolean(u.mining_started) || Object.values(u.owned_miners || {}).some((v) => Number(v) > 0),
      miningExpiresAt: u.mining_expires_at || null,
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

export async function startStarterMining(telegramId) {
  await initDb();
  const uid = String(telegramId).trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];

    const expiresAt = row.mining_expires_at
      ? new Date(row.mining_expires_at)
      : new Date(Date.now() + STARTER_PLAN.durationDays * 86400 * 1000);
    const rate = computeMiningRate(row.owned_miners, true, expiresAt);

    await client.query(
      `UPDATE users
       SET mining_started = TRUE,
           mining_started_at = COALESCE(mining_started_at, NOW()),
           mining_expires_at = COALESCE(mining_expires_at, NOW() + INTERVAL '20 days'),
           mining_rate_per_sec = $1,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $2`,
      [rate, uid],
    );

    await client.query("COMMIT");
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function collectMining(telegramId, clientMinedUsdt = null) {
  await initDb();
  const uid = String(telegramId).trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];

    const lastMinedMs = new Date(row.last_mined_at).getTime();
    const elapsedSec = Math.max(0, Math.min(86400 * 7, (Date.now() - lastMinedMs) / 1000));
    const rate = computeMiningRate(row.owned_miners, row.mining_started, row.mining_expires_at);
    const serverAccrued = roundMined(Number(row.mined_usdt) + elapsedSec * rate);
    // Allow minor client tick tolerance up to +0.05 USDT
    const collected =
      typeof clientMinedUsdt === "number" && clientMinedUsdt > serverAccrued && clientMinedUsdt - serverAccrued < 0.05
        ? roundMined(clientMinedUsdt)
        : serverAccrued;

    if (collected <= 0) {
      await client.query("COMMIT");
      return { collected: 0, state: await getHydratedUserState(uid) };
    }

    const newBalance = roundUsdt(Number(row.total_balance_usdt) + collected);
    await client.query(
      `UPDATE users
       SET total_balance_usdt = $1,
           mined_usdt = 0,
           last_mined_at = NOW(),
           updated_at = NOW()
       WHERE telegram_id = $2`,
      [newBalance, uid],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
       VALUES ($1, 'mining', 'Mining Collected', $2, 'Completed')`,
      [uid, collected],
    );

    await client.query("COMMIT");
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

    const depositBal = roundUsdt(row.deposit_balance_usdt);
    if (depositBal < machine.priceNum) {
      throw new Error("Insufficient deposit balance");
    }

    const owned = { ...(row.owned_miners || {}), [machineId]: 1 };
    const newRate = computeMiningRate(owned, row.mining_started, row.mining_expires_at);
    const newDepositBal = roundUsdt(depositBal - machine.priceNum);

    await client.query(
      `UPDATE users
       SET deposit_balance_usdt = $1,
           owned_miners = $2::jsonb,
           mining_rate_per_sec = $3,
           mining_started = TRUE,
           updated_at = NOW()
       WHERE telegram_id = $4`,
      [newDepositBal, JSON.stringify(owned), newRate, uid],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
       VALUES ($1, 'miner_buy', $2, $3, 'Completed')`,
      [uid, `Activated ${machine.name}`, machine.priceNum],
    );

    await client.query("COMMIT");
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function openGiftBox(telegramId, boxId, rewardUsd) {
  await initDb();
  const uid = String(telegramId).trim();
  const reward = roundUsdt(Math.min(1, Math.max(0.01, Number(rewardUsd) || 0.02)));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];

    if ((Number(row.gift_boxes_available) || 0) <= 0) {
      throw new Error("No Mystery Gift Boxes remaining");
    }

    const opened = { ...(row.opened_boxes || {}), [boxId]: reward };
    const newBalance = roundUsdt(Number(row.total_balance_usdt) + reward);
    const newBoxes = Math.max(0, (Number(row.gift_boxes_available) || 0) - 1);

    await client.query(
      `UPDATE users
       SET total_balance_usdt = $1,
           gift_boxes_available = $2,
           opened_boxes = $3::jsonb,
           updated_at = NOW()
       WHERE telegram_id = $4`,
      [newBalance, newBoxes, JSON.stringify(opened), uid],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, status)
       VALUES ($1, 'gift_box', 'Mystery Gift Box Reward', $2, 'Completed')`,
      [uid, reward],
    );

    await client.query("COMMIT");
    return await getHydratedUserState(uid);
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
  if (amount <= 0) throw new Error("Invalid deposit amount");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];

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

    if (depositAddress) {
      await client.query(
        `UPDATE deposit_sessions SET status = 'success' WHERE telegram_id = $1 AND deposit_address = $2`,
        [uid, depositAddress],
      );
    }

    // Award 8% referral commission on 3$+ deposits
    if (row.referred_by && amount >= REFERRAL_REWARDS.minDepositUsd) {
      const commission = roundUsdt(amount * REFERRAL_REWARDS.commissionRate);
      if (commission > 0) {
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
    return await getHydratedUserState(uid);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function submitWithdraw({
  telegramId,
  coinSymbol,
  network,
  address,
  minWithdraw = 0.1,
}) {
  await initDb();
  const uid = String(telegramId).trim();
  const dest = String(address || "").trim();
  if (!dest) throw new Error("Destination address is required");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(`SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE`, [uid]);
    if (res.rows.length === 0) throw new Error("User not found");
    const row = res.rows[0];

    const available = roundUsdt(row.total_balance_usdt);
    if (available < minWithdraw) {
      throw new Error(`Minimum withdrawal for ${coinSymbol} is ${minWithdraw}$`);
    }

    const newWithdrawn = roundUsdt(Number(row.total_withdrawn_usdt) + available);
    await client.query(
      `UPDATE users
       SET total_balance_usdt = 0,
           total_withdrawn_usdt = $1,
           updated_at = NOW()
       WHERE telegram_id = $2`,
      [newWithdrawn, uid],
    );

    await client.query(
      `INSERT INTO transactions (telegram_id, type, title, amount_usdt, coin_symbol, network, address, status)
       VALUES ($1, 'withdraw', $2, $3, $4, $5, $6, 'Pending')`,
      [uid, `${coinSymbol} (${network}) Withdraw`, available, coinSymbol, network, dest],
    );

    await client.query("COMMIT");
    return { amount: available, state: await getHydratedUserState(uid) };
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
  await pool.query(
    `INSERT INTO deposit_sessions (
       telegram_id, coin_id, deposit_address, request_id, check_endpoint, quoted_amount_usd, status, expires_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'waiting', to_timestamp($7 / 1000.0))`,
    [
      String(telegramId).trim(),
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
