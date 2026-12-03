import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import BalanceCard from "../components/BalanceCard";
import BottomNavbar, { type TabId } from "../components/BottomNavbar";
import ProfileBar from "../components/ProfileBar";
import QuickActions from "../components/QuickActions";
import SceneBackground from "../components/SceneBackground";
import crystalCaveBg from "../assets/crystal-cave-bg.webp";
import UpgradeBanner from "../components/UpgradeBanner";
import { MINERS } from "../config/miners";
import { MINING_DATA } from "../config/appData";
import {
  buyMinerApi,
  collectMiningApi,
  creditDepositApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  openBoxApi,
  resetBoxesApi,
  startMiningApi,
  submitWithdrawApi,
  syncUserState,
  type DbReferralItem,
  type DbTransactionItem,
  type HydratedUserState,
} from "../config/api";
import type { EarnSubTab } from "./EarnPage";
import { useTelegramUser } from "../telegram/useTelegramUser";
import { useLang } from "../i18n/LanguageContext";
import { IconBell, IconPickaxe, IconReferral } from "../components/icons";

const MinersPage = lazy(() => import("./MinersPage"));
const TasksPage = lazy(() => import("./TasksPage"));
const EarnPage = lazy(() => import("./EarnPage"));
const WalletPage = lazy(() => import("./WalletPage"));

interface NotificationItem {
  id: string;
  category: "system" | "referral";
  titleEn: string;
  titleRu: string;
  bodyEn: string;
  bodyRu: string;
  timeEn: string;
  timeRu: string;
  unread: boolean;
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "n-1",
    category: "referral",
    titleEn: "8% Deposit Commission",
    titleRu: "Комиссия 8% с депозита",
    bodyEn: "You earned +1.85 USDT commission from your referral's 3$+ deposit.",
    bodyRu: "Вы получили +1.85 USDT комиссии с депозита реферала от 3$.",
    timeEn: "2h ago",
    timeRu: "2ч назад",
    unread: true,
  },
  {
    id: "n-2",
    category: "referral",
    titleEn: "Referral Bonus Credited",
    titleRu: "Реферальный бонус начислен",
    bodyEn: "A friend joined using your link! +5.00 USDT bonus credited to Wallet.",
    bodyRu: "Друг присоединился по вашей ссылке! +5.00 USDT начислено на кошелёк.",
    timeEn: "Today",
    timeRu: "Сегодня",
    unread: true,
  },
  {
    id: "n-3",
    category: "system",
    titleEn: "Starter Stone Miner Active",
    titleRu: "Стартовый Stone Miner активен",
    bodyEn: "Your Stone Miner is generating 0.00028 USDT/sec. Tap Mine Now anytime to collect.",
    bodyRu: "Ваш Stone Miner приносит 0.00028 USDT/сек. Нажмите «Майнить», чтобы забрать доход.",
    timeEn: "System",
    timeRu: "Система",
    unread: true,
  },
  {
    id: "n-4",
    category: "system",
    titleEn: "Security & Auto-Deposit Ready",
    titleRu: "Защита и авто-депозит активны",
    bodyEn: "Cloudflare Turnstile & Relay.link multi-chain auto-deposit are active.",
    bodyRu: "Cloudflare Turnstile и мультивалютный авто-депозит Relay.link включены.",
    timeEn: "System",
    timeRu: "Система",
    unread: false,
  },
];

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
    timer.current = setTimeout(() => setMessage(null), 1800);
  }, []);

  return { message, show };
}

function formatNotifTime(iso?: string): { en: string; ru: string } {
  if (!iso) return { en: "System", ru: "Система" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { en: "Recent", ru: "Недавно" };
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return { en: "Just now", ru: "Только что" };
  if (diffMin < 60) return { en: `${diffMin}m ago`, ru: `${diffMin}м назад` };
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return { en: `${diffHr}h ago`, ru: `${diffHr}ч назад` };
  return { en: "Earlier", ru: "Ранее" };
}

export default function HomePage() {
  const user = useTelegramUser();
  const { tr } = useLang();
  const { message, show } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [earnSubTab, setEarnSubTab] = useState<EarnSubTab>("referral");
  const [walletSubView, setWalletSubView] = useState<"deposit" | "withdraw" | null>(null);
  /** Live mining counter shown on Home; starts at 0.00000000 until user clicks Start Mining. */
  const [minedUsdt, setMinedUsdt] = useState<number>(0);
  const [miningStarted, setMiningStarted] = useState<boolean>(false);
  const [starterExpiresAt, setStarterExpiresAt] = useState<string | null>(null);
  const [cycleEndsAt, setCycleEndsAt] = useState<string | null>(null);
  const [cycleRemainingSec, setCycleRemainingSec] = useState<number>(0);
  const [cycleCompleted, setCycleCompleted] = useState<boolean>(false);
  const syncAnchorRef = useRef<{
    baseMined: number;
    syncedAtMs: number;
    ratePerSec: number;
    cycleEndsMs: number | null;
  }>({ baseMined: 0, syncedAtMs: Date.now(), ratePerSec: 0, cycleEndsMs: null });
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
  const [giftBoxesAvailable, setGiftBoxesAvailable] = useState<number>(MINING_DATA.giftBoxesAvailable);
  /** Ownership: machine id → owned level (0/absent = not bought). */
  const [ownedLevels, setOwnedLevels] = useState<Record<string, number>>({});
  /** Opened mystery gift boxes: box id → USD reward won. */
  const [openedBoxes, setOpenedBoxes] = useState<Record<string, number>>({});
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifPhase, setNotifPhase] = useState<"up" | "down">("up");
  const notifTimerRef = useRef<number | null>(null);

  const applyHydratedState = useCallback((state: HydratedUserState) => {
    if (!state?.user) return;
    const u = state.user;
    const cycleIso = u.miningCycleEndsAt ?? null;
    const cycleMs = cycleIso ? new Date(cycleIso).getTime() : null;
    const nowMs = Date.now();
    const isDone = Boolean(u.miningStarted && cycleMs && nowMs >= cycleMs);

    syncAnchorRef.current = {
      baseMined: u.minedUsdt,
      syncedAtMs: nowMs,
      ratePerSec: u.miningRatePerSec || 0,
      cycleEndsMs: cycleMs,
    };

    setMinedUsdt(u.minedUsdt);
    setMiningStarted(Boolean(u.miningStarted));
    setStarterExpiresAt(u.miningExpiresAt ?? null);
    setCycleEndsAt(cycleIso);
    setCycleCompleted(isDone);
    setCycleRemainingSec(cycleMs ? Math.max(0, Math.ceil((cycleMs - nowMs) / 1000)) : 0);
    setWalletBalanceUsdt(u.totalBalanceUsdt);
    setDepositBalanceUsdt(u.depositBalanceUsdt);
    setCoins(u.coins);
    setTotalWithdrawnUsdt(u.totalWithdrawnUsdt);
    setReferCode(u.referCode || u.telegramId);
    setTotalRefer(u.totalRefer);
    setReferralBonusUsdt(u.referralBonusUsdt);
    setHasDeposited(u.hasDeposited);
    setGiftBoxesAvailable(u.giftBoxesAvailable);
    setOwnedLevels(u.ownedMiners || {});
    setOpenedBoxes(u.openedBoxes || {});
    setHistory(state.history || []);
    setReferrals(state.referrals || []);
    if (Array.isArray(state.notifications) && state.notifications.length > 0) {
      setNotifications(
        state.notifications.map((n) => {
          const t = formatNotifTime(n.createdAt);
          return {
            id: n.id,
            category: n.category,
            titleEn: n.titleEn,
            titleRu: n.titleRu,
            bodyEn: n.bodyEn,
            bodyRu: n.bodyRu,
            timeEn: t.en,
            timeRu: t.ru,
            unread: n.unread,
          };
        }),
      );
    }
  }, []);

  // Sync user with Neon DB on mount, on tab visibility, and every 20s so referral coin boosts appear live
  useEffect(() => {
    let cancelled = false;
    const runSync = () => {
      syncUserState({
        telegramId: user.telegramId,
        username: user.username,
        firstName: user.firstName,
        photoUrl: user.avatarUrl.startsWith("http") ? user.avatarUrl : null,
        startParam: user.startParam,
      })
        .then((state) => {
          if (!cancelled) applyHydratedState(state);
        })
        .catch((err) => {
          console.warn("Neon DB sync fallback:", err);
        });
    };

    runSync();
    const onVis = () => {
      if (document.visibilityState === "visible") runSync();
    };
    document.addEventListener("visibilitychange", onVis);
    const interval = window.setInterval(runSync, 20000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(interval);
    };
  }, [user.telegramId, user.username, user.firstName, user.avatarUrl, user.startParam, applyHydratedState]);

  useEffect(() => {
    return () => {
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
    };
  }, []);

  const unreadNotifCount = notifications.filter((n) => n.unread).length;

  // Total daily yield (USD/day) & per-second rate:
  // 0.01$/day starter plan (20 days) + 0.02% of coins (10 coins = +0.002$/day) + owned miners
  const starterActive =
    miningStarted && (!starterExpiresAt || Date.now() < new Date(starterExpiresAt).getTime());
  const paidMinersDaily = Object.entries(ownedLevels).reduce((total, [id, lvl]) => {
    if (lvl <= 0) return total;
    const machine = MINERS.find((m) => m.id === id);
    return total + (machine ? machine.dailyYield * lvl : 0);
  }, 0);
  const coinBonusDaily = miningStarted || paidMinersDaily > 0 ? coins * 0.0002 : 0;
  const dailyYieldUsd =
    Math.round(((starterActive ? 0.01 : 0) + coinBonusDaily + paidMinersDaily) * 100000) / 100000;
  const miningPerSecond = dailyYieldUsd > 0 ? dailyYieldUsd / 86400 : 0;

  // Tick live mining counter & 24h cycle countdown smoothly at ~12.5 FPS without timer drift,
  // stopping cleanly at exact 24h until the user taps Claim.
  useEffect(() => {
    if (!miningStarted) return;
    const updateTick = () => {
      const anchor = syncAnchorRef.current;
      const nowMs = Date.now();
      const endMs = cycleEndsAt ? new Date(cycleEndsAt).getTime() : anchor.cycleEndsMs;
      const effectiveNow = endMs ? Math.min(nowMs, endMs) : nowMs;
      const elapsedSec = Math.max(0, (effectiveNow - anchor.syncedAtMs) / 1000);
      const rate = miningPerSecond > 0 ? miningPerSecond : anchor.ratePerSec;
      setMinedUsdt(
        Math.round((anchor.baseMined + elapsedSec * rate) * 100000000) / 100000000,
      );
      if (endMs) {
        const rem = Math.max(0, Math.ceil((endMs - nowMs) / 1000));
        setCycleRemainingSec(rem);
        setCycleCompleted(nowMs >= endMs);
      } else {
        setCycleCompleted(false);
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 80);
    return () => window.clearInterval(timer);
  }, [miningStarted, miningPerSecond, cycleEndsAt]);

  const handleStartMining = useCallback(() => {
    const nextEndIso = new Date(Date.now() + 86400 * 1000).toISOString();
    syncAnchorRef.current = {
      baseMined: minedUsdt,
      syncedAtMs: Date.now(),
      ratePerSec: dailyYieldUsd > 0 ? dailyYieldUsd / 86400 : 0.01 / 86400,
      cycleEndsMs: new Date(nextEndIso).getTime(),
    };
    setMiningStarted(true);
    setCycleEndsAt(nextEndIso);
    setCycleCompleted(false);
    setCycleRemainingSec(86400);
    show(tr("24h mining cycle started!", "24ч цикл майнинга запущен!"));
    startMiningApi(user.telegramId)
      .then(({ state }) => applyHydratedState(state))
      .catch(() => {});
  }, [show, tr, user.telegramId, applyHydratedState, minedUsdt, dailyYieldUsd]);

  const handleBuyMachine = useCallback(
    async (id: string) => {
      try {
        const { state } = await buyMinerApi(user.telegramId, id);
        applyHydratedState(state);
      } catch (err: unknown) {
        show(err instanceof Error ? err.message : "Purchase failed");
      }
    },
    [user.telegramId, applyHydratedState, show],
  );

  const handleOpenDeposit = useCallback(() => {
    setActiveTab("wallet");
  }, []);

  // Claim 24h completed cycle -> credits Wallet and immediately begins the next 24h cycle
  const handleMine = useCallback(async () => {
    try {
      const { collected, state } = await collectMiningApi(user.telegramId);
      applyHydratedState(state);
      show(
        `+${collected.toFixed(6)} USDT ${tr("claimed! Next 24h cycle started.", "зачислено! Новый цикл запущен.")}`,
      );
    } catch (err: unknown) {
      show(err instanceof Error ? err.message : "Cycle still running");
    }
  }, [show, tr, user.telegramId, applyHydratedState]);

  const handleQuickAction = useCallback(
    (id: string, label: string) => {
      if (id === "referral") {
        setEarnSubTab("referral");
        setActiveTab("earn");
      } else if (id === "tasks") {
        setActiveTab("tasks");
      } else if (id === "deposit" || id === "withdraw") {
        setActiveTab("wallet");
      } else {
        show(`${label} — coming soon`);
      }
    },
    [show],
  );
  // the upgrade banner leads to the Miners Shop
  const handleUpgrade = useCallback(() => setActiveTab("miners"), []);
  const handleBell = useCallback(() => {
    if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
    setNotifPhase("up");
    setNotifOpen(true);
  }, []);

  const closeNotifications = useCallback(() => {
    setNotifPhase("down");
    if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
    notifTimerRef.current = window.setTimeout(() => {
      setNotifOpen(false);
      setNotifPhase("up");
    }, 220);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })));
    markAllNotificationsReadApi(user.telegramId)
      .then(({ state }) => applyHydratedState(state))
      .catch(() => {});
  }, [user.telegramId, applyHydratedState]);

  const handleTab = useCallback((tab: TabId) => {
    if (tab === "earn") setEarnSubTab("referral");
    if (tab !== "wallet") setWalletSubView(null);
    setActiveTab(tab);
  }, []);

  const handleOpenBox = useCallback(
    async (boxId: string): Promise<number> => {
      const { rewardUsd, state } = await openBoxApi(user.telegramId, boxId);
      applyHydratedState(state);
      show(`+${rewardUsd.toFixed(2)} USDT added to Wallet!`);
      return rewardUsd;
    },
    [show, user.telegramId, applyHydratedState],
  );

  const handleResetBoxes = useCallback(() => {
    setOpenedBoxes({});
    resetBoxesApi(user.telegramId)
      .then(({ state }) => applyHydratedState(state))
      .catch(() => {});
  }, [user.telegramId, applyHydratedState]);

  return (
    <div className="relative min-h-dvh">
      {/* looping cave video is the home-page backdrop; miners, tasks, and earn pages
          use the user's custom glowing crystal cave background art */}
      {activeTab === "home" ? (
        <SceneBackground />
      ) : (
        <div className="fixed inset-0 -z-10 overflow-hidden bg-navy-950" aria-hidden>
          <img
            src={crystalCaveBg}
            alt=""
            className="h-full w-full object-cover object-center"
          />
          {/* subtle ambient darkening so cards and text remain razor-sharp */}
          <div className="absolute inset-0 bg-navy-950/40" />
          {/* top gradient for header readability */}
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-navy-950/85 via-navy-950/40 to-transparent" />
          {/* bottom gradient for bottom nav tiles */}
          <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent" />
        </div>
      )}

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col">
        {/* profile bar lives on the home page only */}
        {activeTab === "home" && (
          <ProfileBar
            user={user}
            onBell={handleBell}
            rank={hasDeposited ? "silver" : "bronze"}
            unreadCount={unreadNotifCount}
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
              onCycleHint={(msg) => show(msg)}
              miningStarted={miningStarted}
              cycleCompleted={cycleCompleted}
              cycleRemainingSec={cycleRemainingSec}
              balanceUsdt={minedUsdt}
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
                  onBuy={handleBuyMachine}
                  onOpenDeposit={handleOpenDeposit}
                  onNotify={show}
                />
              ) : activeTab === "tasks" ? (
                <TasksPage
                  boxesAvailable={giftBoxesAvailable}
                  openedBoxes={openedBoxes}
                  onOpenBox={handleOpenBox}
                  onResetBoxes={handleResetBoxes}
                  onGoToRefer={() => {
                    setEarnSubTab("referral");
                    setActiveTab("earn");
                  }}
                  onNotify={show}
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
                  onNotify={show}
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
                  onSubViewChange={setWalletSubView}
                  onDepositCredited={async (payload) => {
                    const { state } = await creditDepositApi({
                      telegramId: user.telegramId,
                      ...payload,
                    });
                    applyHydratedState(state);
                  }}
                  onWithdrawSubmitted={async (payload) => {
                    const { state } = await submitWithdrawApi({
                      telegramId: user.telegramId,
                      ...payload,
                    });
                    applyHydratedState(state);
                  }}
                  onNotify={show}
                />
              ) : null}
            </Suspense>
          </main>
        )}
      </div>

      {!(activeTab === "wallet" && walletSubView !== null) && !notifOpen && (
        <BottomNavbar active={activeTab} onChange={handleTab} />
      )}

      {/* Notification Bottom Sheet */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
        >
          <button
            type="button"
            aria-label="Close notifications"
            onClick={closeNotifications}
            className="absolute inset-0 cursor-default"
          />

          <div
            style={{
              animation:
                notifPhase === "up"
                  ? "ios-sheet-up 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards"
                  : "ios-sheet-down 0.22s cubic-bezier(0.4, 0, 1, 1) forwards",
            }}
            className="relative z-10 flex w-full max-w-md flex-col rounded-t-[32px] bg-[#EBF0F6] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-[0_-16px_48px_rgba(0,0,0,0.35)]"
          >
            <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-slate-300" />

            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
                  <IconBell className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {tr("Notifications", "Уведомления")}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {tr(
                      "System updates & referral commissions",
                      "Системные новости и реферальные бонусы",
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="rounded-full bg-[#007AFF]/12 px-2.5 py-1 text-[11px] font-bold text-[#007AFF] hover:bg-[#007AFF]/20 cursor-pointer"
                  >
                    {tr("Mark read", "Прочитать все")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeNotifications}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200/80 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex max-h-[56vh] flex-col gap-2.5 overflow-y-auto pr-0.5">
              {notifications.map((item) => {
                const isReferral = item.category === "referral";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNotifications((prev) =>
                        prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n)),
                      );
                      markNotificationReadApi(user.telegramId, item.id).catch(() => {});
                    }}
                    className={`flex items-start gap-3 rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
                      item.unread
                        ? "bg-white shadow-xs ring-1 ring-[#007AFF]/25"
                        : "bg-white/70 hover:bg-white/90"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
                        isReferral
                          ? "bg-emerald-500/15 text-emerald-600"
                          : "bg-sky-500/15 text-[#007AFF]"
                      }`}
                    >
                      {isReferral ? (
                        <IconReferral className="h-4.5 w-4.5" />
                      ) : (
                        <IconPickaxe className="h-4.5 w-4.5" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {tr(item.titleEn, item.titleRu)}
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[10px] font-semibold text-slate-400">
                            {tr(item.timeEn, item.timeRu)}
                          </span>
                          {item.unread && (
                            <span className="h-2 w-2 rounded-full bg-[#007AFF]" />
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {tr(item.bodyEn, item.bodyRu)}
                      </p>
                    </div>
                  </button>
                );
              })}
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
