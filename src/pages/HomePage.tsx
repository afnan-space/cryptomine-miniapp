import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import BalanceCard from "../components/BalanceCard";
import BottomNavbar, { type TabId } from "../components/BottomNavbar";
import DepositWithdrawSheet from "../components/DepositWithdrawSheet";
import ProfileBar from "../components/ProfileBar";
import QuickActions from "../components/QuickActions";
import SceneBackground from "../components/SceneBackground";
import crystalCaveBg from "../assets/crystal-cave-bg.webp";
import UpgradeBanner from "../components/UpgradeBanner";
import { MINERS } from "../config/miners";
import { MINING_DATA } from "../config/appData";
import {
  PurchasePlanRequiredError,
  buyMinerApi,
  collectMiningApi,
  creditDepositApi,
  openBoxApi,
  resetBoxesApi,
  startMiningApi,
  submitWithdrawApi,
  syncUserState,
  type DbReferralItem,
  type DbTransactionItem,
  type HydratedUserState,
  type OpenedBoxEntry,
} from "../config/api";
import type { EarnSubTab } from "./EarnPage";
import { useLang } from "../i18n/LanguageContext";
import { openTelegramLink } from "../telegram/useTelegram";
import { useTelegramUser } from "../telegram/useTelegramUser";

const MinersPage = lazy(() => import("./MinersPage"));
const TasksPage = lazy(() => import("./TasksPage"));
const EarnPage = lazy(() => import("./EarnPage"));
const WalletPage = lazy(() => import("./WalletPage"));

/** Simple self-hinting toast; no external dependencies. */
function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const show = useCallback((text: string) => {
    setMessage(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2600);
  }, []);

  return { message, show };
}

export default function HomePage() {
  const user = useTelegramUser();
  const { tr } = useLang();
  const { message, show } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t === "earn" || t === "wallet" || t === "miners" || t === "tasks" || t === "home") {
        return t;
      }
    } catch {
      // ignore
    }
    return "home";
  });
  const [earnSubTab, setEarnSubTab] = useState<EarnSubTab>("referral");
  const [walletSubView, setWalletSubView] = useState<"deposit" | "withdraw" | null>(null);
  const [homeWalletSheet, setHomeWalletSheet] = useState<"deposit" | "withdraw" | null>(null);
  /** Live mining counter shown on Home; starts at 0.00000000 until user clicks Start Mining. */
  const [minedUsdt, setMinedUsdt] = useState<number>(0);
  const [miningSyncedAtMs, setMiningSyncedAtMs] = useState<number>(() => Date.now());
  const [miningStarted, setMiningStarted] = useState<boolean>(false);
  const [starterExpiresAt, setStarterExpiresAt] = useState<string | null>(null);
  const [cycleEndsAt, setCycleEndsAt] = useState<string | null>(null);
  const lastSyncAtRef = useRef<number>(0);
  /** Static Wallet balance (does not tick automatically with live mining). */
  const [walletBalanceUsdt, setWalletBalanceUsdt] = useState<number>(0);
  const [depositBalanceUsdt, setDepositBalanceUsdt] = useState<number>(0);
  const [coins, setCoins] = useState<number>(0);
  const [totalWithdrawnUsdt, setTotalWithdrawnUsdt] = useState<number>(0);
  const [referCode, setReferCode] = useState<string>(user.telegramId);
  const [totalRefer, setTotalRefer] = useState<number>(0);
  const [referralBonusUsdt, setReferralBonusUsdt] = useState<number>(0);
  const [referrals, setReferrals] = useState<DbReferralItem[]>([]);
  const [history, setHistory] = useState<DbTransactionItem[]>([]);
  const [hasDeposited, setHasDeposited] = useState(false);
  const [planPopupStage, setPlanPopupStage] = useState<"deposit" | "plan2" | null>(null);
  const [focusMinerId, setFocusMinerId] = useState<string | null>(null);
  const [giftBoxesAvailable, setGiftBoxesAvailable] = useState<number>(MINING_DATA.giftBoxesAvailable);
  const [dailyBoxesOpened, setDailyBoxesOpened] = useState<number>(0);
  /** Ownership: machine id → owned level (0/absent = not bought). */
  const [ownedLevels, setOwnedLevels] = useState<Record<string, number>>({});
  /** Opened mystery gift boxes: box id → reward entry. */
  const [openedBoxes, setOpenedBoxes] = useState<Record<string, OpenedBoxEntry>>({});

  const applyHydratedState = useCallback((state: HydratedUserState) => {
    if (!state?.user) return;
    const u = state.user;
    const cycleIso = u.miningCycleEndsAt ?? null;
    const nowMs = Date.now();
    lastSyncAtRef.current = nowMs;

    setMinedUsdt(u.minedUsdt);
    setMiningSyncedAtMs(nowMs);
    setMiningStarted(Boolean(u.miningStarted));
    setStarterExpiresAt(u.miningExpiresAt ?? null);
    setCycleEndsAt(cycleIso);
    setWalletBalanceUsdt(u.totalBalanceUsdt);
    setDepositBalanceUsdt(u.depositBalanceUsdt);
    setCoins(u.coins);
    setTotalWithdrawnUsdt(u.totalWithdrawnUsdt);
    setReferCode(u.referCode || u.telegramId);
    setTotalRefer(u.totalRefer);
    setReferralBonusUsdt(u.referralBonusUsdt);
    setHasDeposited(u.hasDeposited);
    setGiftBoxesAvailable(u.giftBoxesAvailable);
    setDailyBoxesOpened(u.dailyBoxesOpened ?? 0);
    setOwnedLevels(u.ownedMiners || {});
    setOpenedBoxes(u.openedBoxes || {});
    setHistory(state.history || []);
    setReferrals(state.referrals || []);
  }, []);

  // Sync user with Neon DB on mount, on tab visibility (15s cooldown), and every 60s
  useEffect(() => {
    let cancelled = false;
    const runSync = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncAtRef.current < 15_000) return;
      lastSyncAtRef.current = now;
      syncUserState({
        telegramId: user.telegramId,
        username: user.username,
        firstName: user.firstName,
        photoUrl: user.avatarUrl.startsWith("http") ? user.avatarUrl : null,
        startParam: user.startParam,
        isPremium: user.isPremium,
      })
        .then((state) => {
          if (!cancelled) applyHydratedState(state);
        })
        .catch((err) => {
          console.warn("Neon DB sync fallback:", err);
        });
    };

    runSync(true);
    const onVis = () => {
      if (document.visibilityState === "visible") runSync(false);
    };
    document.addEventListener("visibilitychange", onVis);
    const interval = window.setInterval(() => runSync(true), 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(interval);
    };
  }, [
    user.telegramId,
    user.username,
    user.firstName,
    user.avatarUrl,
    user.startParam,
    user.isPremium,
    applyHydratedState,
  ]);

  // Total daily yield (USD/day) & per-second rate:
  // 0.01$/day starter plan (20 days) + 0.005% of coins (10 coins = +0.0005$/day) + owned miners
  const starterActive =
    miningStarted && (!starterExpiresAt || Date.now() < new Date(starterExpiresAt).getTime());
  const paidMinersDaily = Object.entries(ownedLevels).reduce((total, [id, lvl]) => {
    if (lvl <= 0) return total;
    const machine = MINERS.find((m) => m.id === id);
    return total + (machine ? machine.dailyYield * lvl : 0);
  }, 0);
  const coinBonusDaily = miningStarted || paidMinersDaily > 0 ? coins * 0.00005 : 0;
  const dailyYieldUsd =
    Math.round(((starterActive ? 0.01 : 0) + coinBonusDaily + paidMinersDaily) * 100000) / 100000;

  const handleStartMining = useCallback(() => {
    const nowMs = Date.now();
    const nextEndIso = new Date(nowMs + 86400 * 1000).toISOString();
    setMiningSyncedAtMs(nowMs);
    setMiningStarted(true);
    setCycleEndsAt(nextEndIso);
    startMiningApi(user.telegramId, user.startParam)
      .then(({ state }) => applyHydratedState(state))
      .catch(() => {});
  }, [user.telegramId, user.startParam, applyHydratedState]);

  const handleBuyMachine = useCallback(
    async (id: string) => {
      try {
        const { state } = await buyMinerApi(user.telegramId, id);
        applyHydratedState(state);
      } catch {
        // Handled inline in Miners shop
      }
    },
    [user.telegramId, applyHydratedState],
  );

  const handleOpenDeposit = useCallback(() => {
    setHomeWalletSheet("deposit");
  }, []);

  // Claim whenever mined >= 0.01$ -> credits Wallet and immediately restarts mining
  const handleMine = useCallback(async () => {
    try {
      const { state } = await collectMiningApi(user.telegramId);
      applyHydratedState(state);
    } catch {
      // Ignored cleanly until minimum claim threshold is reached
    }
  }, [user.telegramId, applyHydratedState]);

  const PLAN_2_OR_HIGHER_IDS = new Set(["m10", "m6", "m4", "m3", "m1", "m8", "m7", "m2", "m9"]);
  const ownedEntries = Object.entries(ownedLevels);
  const hasPaidMiner = ownedEntries.some(([, lvl]) => lvl > 0);
  const hasPlanOrDeposit = hasDeposited || depositBalanceUsdt > 0 || hasPaidMiner;
  const hasPlan2OrHigher = ownedEntries.some(
    ([id, lvl]) => PLAN_2_OR_HIGHER_IDS.has(id) && lvl > 0,
  );
  const withdrawBlockStage: "deposit" | "plan2" | null = !hasPlanOrDeposit
    ? "deposit"
    : !hasPlan2OrHigher
      ? "plan2"
      : null;

  const handleQuickAction = useCallback(
    (id: string) => {
      if (id === "referral") {
        setEarnSubTab("referral");
        setActiveTab("earn");
      } else if (id === "tasks") {
        setActiveTab("tasks");
      } else if (id === "withdraw") {
        if (withdrawBlockStage) {
          setPlanPopupStage(withdrawBlockStage);
          return;
        }
        setHomeWalletSheet("withdraw");
      } else if (id === "deposit") {
        setHomeWalletSheet("deposit");
      }
    },
    [withdrawBlockStage],
  );
  // the upgrade banner leads to the Miners Shop
  const handleUpgrade = useCallback(() => {
    setFocusMinerId(null);
    setActiveTab("miners");
  }, []);
  const handleSupport = useCallback(() => {
    openTelegramLink("https://t.me/ZORQAN_SUPPORT_BOT");
  }, []);

  const handleTab = useCallback((tab: TabId) => {
    if (tab === "earn") setEarnSubTab("referral");
    if (tab !== "wallet") setWalletSubView(null);
    if (tab !== "miners") setFocusMinerId(null);
    setActiveTab(tab);
  }, []);

  const handleOpenBox = useCallback(
    async (boxId: string) => {
      const { rewardType, rewardUsd, rewardCoins, state } = await openBoxApi(user.telegramId, boxId);
      applyHydratedState(state);
      return { rewardType, rewardUsd, rewardCoins };
    },
    [user.telegramId, applyHydratedState],
  );

  const handleResetBoxes = useCallback(() => {
    setOpenedBoxes({});
    resetBoxesApi(user.telegramId)
      .then(({ state }) => applyHydratedState(state))
      .catch(() => {});
  }, [user.telegramId, applyHydratedState]);

  return (
    <div className="relative min-h-dvh">
      {/* Keep looping cave video mounted & GPU-warmed so switching tabs or looping never lags */}
      <SceneBackground visible={activeTab === "home"} />
      {activeTab !== "home" && (
        <div className="fixed inset-0 -z-10 overflow-hidden bg-navy-950" aria-hidden>
          <img
            src={crystalCaveBg}
            alt=""
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-navy-950/40" />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-navy-950/85 via-navy-950/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent" />
        </div>
      )}

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col">
        {/* profile bar lives on the home page only */}
        {activeTab === "home" && (
          <ProfileBar
            user={user}
            onSupport={handleSupport}
            rank={hasDeposited ? "silver" : "bronze"}
          />
        )}

        {/* bottom-anchored stack: free space above stays open so the looping
            background video gets the whole top of the screen */}
        {/* clearance for the tile navbar (tiles ~min(14.5vw,56px) + strip padding) */}
        {activeTab === "home" ? (
          <main className="flex flex-1 flex-col justify-end pb-[calc(min(14.5vw,3.5rem)+0.85rem+env(safe-area-inset-bottom,0px))]">
            <BalanceCard
              onMine={handleMine}
              onStartMining={handleStartMining}
              miningStarted={miningStarted}
              balanceUsdt={minedUsdt}
              syncedAtMs={miningSyncedAtMs}
              cycleEndsAt={cycleEndsAt}
              dailyYieldUsd={dailyYieldUsd}
              coins={coins}
            />
            <QuickActions onAction={handleQuickAction} />
            <UpgradeBanner onClick={handleUpgrade} />
          </main>
        ) : (
          <main className="flex-1 pb-[calc(min(14.5vw,3.5rem)+1.4rem+env(safe-area-inset-bottom,0px))] pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
            <Suspense fallback={null}>
              {activeTab === "miners" ? (
                <MinersPage
                  ownedLevels={ownedLevels}
                  depositBalance={depositBalanceUsdt}
                  focusMachineId={focusMinerId}
                  onBuy={handleBuyMachine}
                  onOpenDeposit={handleOpenDeposit}
                  onNotify={show}
                />
              ) : activeTab === "tasks" ? (
                <TasksPage
                  boxesAvailable={giftBoxesAvailable}
                  dailyBoxesOpened={dailyBoxesOpened}
                  openedBoxes={openedBoxes}
                  onOpenBox={handleOpenBox}
                  onResetBoxes={handleResetBoxes}
                  onGoToRefer={() => {
                    setEarnSubTab("referral");
                    setActiveTab("earn");
                  }}
                  onBack={() => setActiveTab("home")}
                />
              ) : activeTab === "earn" ? (
                <EarnPage
                  initialSubTab={earnSubTab}
                  referCode={referCode}
                  totalRefer={totalRefer}
                  referralBonusUsdt={referralBonusUsdt}
                  referrals={referrals}
                  onBack={() => setActiveTab("home")}
                />
              ) : activeTab === "wallet" ? (
                <WalletPage
                  onBack={() => setActiveTab("home")}
                  telegramId={user.telegramId}
                  balanceUsdt={walletBalanceUsdt}
                  depositBalanceUsdt={depositBalanceUsdt}
                  coins={coins}
                  totalWithdrawnUsdt={totalWithdrawnUsdt}
                  historyItems={history}
                  subView={walletSubView}
                  onSubViewChange={(view) => {
                    if (view === "withdraw" && withdrawBlockStage) {
                      setPlanPopupStage(withdrawBlockStage);
                      return;
                    }
                    setWalletSubView(view);
                  }}
                  onDepositCredited={async (payload) => {
                    if (payload.state) {
                      applyHydratedState(payload.state);
                      return;
                    }
                    const { state } = await creditDepositApi({
                      telegramId: user.telegramId,
                      ...payload,
                    });
                    applyHydratedState(state);
                  }}
                  onWithdrawSubmitted={async (payload) => {
                    try {
                      const { state } = await submitWithdrawApi({
                        telegramId: user.telegramId,
                        ...payload,
                      });
                      applyHydratedState(state);
                    } catch (err) {
                      if (err instanceof PurchasePlanRequiredError) {
                        setWalletSubView(null);
                        setPlanPopupStage(err.code === "DEPOSIT_REQUIRED" ? "deposit" : "plan2");
                      }
                      throw err;
                    }
                  }}
                  onNotify={show}
                />
              ) : null}
            </Suspense>
          </main>
        )}
      </div>

      {!(activeTab === "wallet" && walletSubView !== null) && !homeWalletSheet && (
        <BottomNavbar active={activeTab} onChange={handleTab} />
      )}

      {/* Home Deposit / Withdraw Sheet (opens directly over Home without switching tabs) */}
      <DepositWithdrawSheet
        mode={homeWalletSheet}
        onClose={() => setHomeWalletSheet(null)}
        telegramId={user.telegramId}
        balanceUsdt={walletBalanceUsdt}
        onDepositCredited={async (payload) => {
          if (payload.state) {
            applyHydratedState(payload.state);
          } else {
            const { state } = await creditDepositApi({
              telegramId: user.telegramId,
              ...payload,
            });
            applyHydratedState(state);
          }
          setWalletSubView(null);
          setActiveTab("wallet");
        }}
        onWithdrawSubmitted={async (payload) => {
          try {
            const { state } = await submitWithdrawApi({
              telegramId: user.telegramId,
              ...payload,
            });
            applyHydratedState(state);
          } catch (err) {
            if (err instanceof PurchasePlanRequiredError) {
              setHomeWalletSheet(null);
              setPlanPopupStage(err.code === "DEPOSIT_REQUIRED" ? "deposit" : "plan2");
            }
            throw err;
          }
        }}
        onNotify={show}
      />

      {planPopupStage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-plan-popup-title"
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 px-3 pt-[calc(env(safe-area-inset-top,0px)+1rem)] backdrop-blur-xs"
          onClick={() => setPlanPopupStage(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#0d1426]/95 p-4 text-slate-100 shadow-[0_18px_45px_rgba(0,0,0,0.75)] backdrop-blur-xl animate-[slide-up-fade_0.22s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-base">
                  ⚡
                </span>
                <div>
                  <h3
                    id="purchase-plan-popup-title"
                    className="text-sm font-extrabold text-amber-300"
                  >
                    {planPopupStage === "deposit"
                      ? tr("Deposit Required", "Требуется депозит")
                      : tr("Purchase 2 Number Plan & Withdraw Now", "Купите План №2 и выводите сейчас")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {planPopupStage === "deposit"
                      ? tr(
                          "Please make a deposit first to unlock withdrawals.",
                          "Пожалуйста, сначала внесите депозит, чтобы открыть вывод средств.",
                        )
                      : tr(
                          "Please purchase Plan #2 (Coal Miner — 5$) to unlock instant withdrawals.",
                          "Пожалуйста, купите План №2 (Coal Miner — 5$), чтобы мгновенно вывести средства.",
                        )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPlanPopupStage(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/5 text-xs font-bold text-slate-300 hover:bg-white/15 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-3.5 flex items-center gap-2.5">
              {planPopupStage === "deposit" ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanPopupStage(null);
                      setHomeWalletSheet("deposit");
                    }}
                    className="flex-1 rounded-xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] py-2.5 text-xs font-extrabold text-white shadow-[0_4px_14px_rgba(29,123,245,0.35)] transition-all active:scale-95 cursor-pointer"
                  >
                    {tr("Deposit Now", "Пополнить сейчас")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanPopupStage(null);
                      setWalletSubView(null);
                      setHomeWalletSheet(null);
                      setFocusMinerId(null);
                      setActiveTab("miners");
                    }}
                    className="flex-1 rounded-xl border border-amber-400/45 bg-amber-400/15 py-2.5 text-xs font-bold text-amber-300 transition-all hover:bg-amber-400/25 active:scale-95 cursor-pointer"
                  >
                    {tr("View Plans", "Планы")}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanPopupStage(null);
                      setWalletSubView(null);
                      setHomeWalletSheet(null);
                      setFocusMinerId("m10");
                      setActiveTab("miners");
                    }}
                    className="flex-1 rounded-xl bg-gradient-to-b from-gold-300 via-gold-400 to-gold-500 py-2.5 text-xs font-extrabold text-navy-950 shadow-[0_4px_14px_rgba(255,201,60,0.3)] transition-all active:scale-95 cursor-pointer"
                  >
                    {tr("Purchase 2 Number Plan", "Купить План №2")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanPopupStage(null);
                      setHomeWalletSheet("deposit");
                    }}
                    className="flex-1 rounded-xl border border-[#2f8bff]/50 bg-[#2f8bff]/20 py-2.5 text-xs font-bold text-sky-300 transition-all hover:bg-[#2f8bff]/30 active:scale-95 cursor-pointer"
                  >
                    {tr("Deposit Now", "Пополнить")}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {message && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-6"
        >
          <span className="rounded-full border border-white/15 bg-navy-800/95 px-4 py-2 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur">
            {message}
          </span>
        </div>
      )}
    </div>
  );
}
