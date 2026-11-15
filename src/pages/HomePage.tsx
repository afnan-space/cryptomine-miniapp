import { useCallback, useEffect, useRef, useState } from "react";
import BalanceCard from "../components/BalanceCard";
import BottomNavbar, { type TabId } from "../components/BottomNavbar";
import MachineModal from "../components/MachineModal";
import ProfileBar from "../components/ProfileBar";
import QuickActions from "../components/QuickActions";
import SceneBackground from "../components/SceneBackground";
import crystalCaveBg from "../assets/crystal-cave-bg.webp";
import UpgradeBanner from "../components/UpgradeBanner";
import { MINERS } from "../config/miners";
import { MINING_DATA } from "../config/appData";
import { type Task, type TaskStatus } from "../config/tasks";
import { openExternalLink } from "../telegram/useTelegram";
import MinersPage from "./MinersPage";
import TasksPage from "./TasksPage";
import EarnPage, { type EarnSubTab } from "./EarnPage";
import WalletPage, { type WalletSubTab } from "./WalletPage";
import { useTelegramUser } from "../telegram/useTelegramUser";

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

export default function HomePage() {
  const user = useTelegramUser();
  const { message, show } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [earnSubTab, setEarnSubTab] = useState<EarnSubTab>("leaderboard");
  const [walletSubTab, setWalletSubTab] = useState<WalletSubTab>("deposit");
  const [balanceCoins, setBalanceCoins] = useState<number>(MINING_DATA.balanceCoins);
  /** Demo ownership: machine id → owned level (0/absent = not bought). Starter miner: m5 (Stone Miner) */
  const [ownedLevels, setOwnedLevels] = useState<Record<string, number>>({ m5: 1 });
  const [openMachineId, setOpenMachineId] = useState<string | null>(null);
  /** Task progress: task id → status (social tasks once, ads repeatable). */
  const [taskStatuses, setTaskStatuses] = useState<Record<string, TaskStatus>>({});

  const handleBuyMachine = useCallback(
    (id: string) => {
      setOwnedLevels((prev) => ({ ...prev, [id]: 1 }));
    },
    [],
  );

  const handleUpgradeMachine = useCallback(
    (id: string) => {
      setOwnedLevels((prev) => ({ ...prev, [id]: (prev[id] ?? 1) + 1 }));
    },
    [],
  );

  // Home actions
  const handleMine = useCallback(() => {
    // If user owns a machine, open it, else jump to miners tab
    const owned = Object.keys(ownedLevels);
    if (owned.length > 0) {
      setOpenMachineId(owned[0]);
    } else {
      setActiveTab("miners");
    }
  }, [ownedLevels]);

  const handleQuickAction = useCallback(
    (id: string, label: string) => {
      if (id === "referral") {
        setEarnSubTab("referral");
        setActiveTab("earn");
      } else if (id === "tasks") {
        setActiveTab("tasks");
      } else if (id === "deposit") {
        setWalletSubTab("deposit");
        setActiveTab("wallet");
      } else if (id === "withdraw") {
        setWalletSubTab("withdraw");
        setActiveTab("wallet");
      } else {
        show(`${label} — coming soon`);
      }
    },
    [show],
  );
  // the upgrade banner leads to the Miners Shop
  const handleUpgrade = useCallback(() => setActiveTab("miners"), []);
  const handleBell = useCallback(() => show("Notifications — coming soon"), [show]);
  const openMachine = useCallback((machine: { id: string }) => setOpenMachineId(machine.id), []);
  const handleClaim = useCallback(
    (amount: number) => {
      setBalanceCoins((prev) => prev + amount);
      show(`+${amount.toLocaleString("en-US", { maximumFractionDigits: 1 })} coins collected! 🎉`);
    },
    [show],
  );
  const handleTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
  }, []);
  const handleTaskStart = useCallback((task: Task) => {
    if (task.url) openExternalLink(task.url);
    setTaskStatuses((prev) => ({ ...prev, [task.id]: "started" }));
  }, []);
  const handleTaskClaim = useCallback(
    (task: Task) => {
      setBalanceCoins((prev) => prev + task.reward);
      show(`+${task.reward.toLocaleString("en-US")} coins added! 🎉`);
      // ads are repeatable; social tasks are one-time
      setTaskStatuses((prev) => ({ ...prev, [task.id]: task.id === "ads" ? "idle" : "done" }));
    },
    [show],
  );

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
        {activeTab === "home" && <ProfileBar user={user} onBell={handleBell} />}

        {/* bottom-anchored stack: free space above stays open so the looping
            background video gets the whole top of the screen */}
        {/* clearance for the tile navbar (tiles ~min(14.5vw,56px) + strip padding) */}
        {activeTab === "home" ? (
          <main className="flex flex-1 flex-col justify-end pb-[calc(min(14.5vw,3.5rem)+1.4rem+env(safe-area-inset-bottom,0px))]">
            <BalanceCard onMine={handleMine} balanceCoins={balanceCoins} />
            <QuickActions onAction={handleQuickAction} />
            <UpgradeBanner onClick={handleUpgrade} />
          </main>
        ) : (
          <main className="flex-1 pb-[calc(min(14.5vw,3.5rem)+1.4rem+env(safe-area-inset-bottom,0px))] pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
            {activeTab === "miners" ? (
              <MinersPage
                onBack={() => setActiveTab("home")}
                onOpen={openMachine}
                ownedLevels={ownedLevels}
                onBuy={handleBuyMachine}
                onUpgrade={handleUpgradeMachine}
                onNotify={show}
              />
            ) : activeTab === "tasks" ? (
              <TasksPage
                statuses={taskStatuses}
                onStart={handleTaskStart}
                onClaim={handleTaskClaim}
                onBack={() => setActiveTab("home")}
              />
            ) : activeTab === "earn" ? (
              <EarnPage
                initialSubTab={earnSubTab}
                onBack={() => setActiveTab("home")}
                onNotify={show}
              />
            ) : activeTab === "wallet" ? (
              <WalletPage
                initialSubTab={walletSubTab}
                onBack={() => setActiveTab("home")}
                onNotify={show}
                balanceCoins={balanceCoins}
                onUpdateBalance={setBalanceCoins}
              />
            ) : null}
          </main>
        )}
      </div>

      {openMachineId &&
        (() => {
          const machine = MINERS.find((m) => m.id === openMachineId);
          if (!machine) return null;
          const level = ownedLevels[machine.id] ?? 0;
          return (
            <MachineModal
              machine={machine}
              level={level}
              onBuy={() => setOwnedLevels((prev) => ({ ...prev, [machine.id]: 1 }))}
              onUpgrade={() =>
                setOwnedLevels((prev) => ({ ...prev, [machine.id]: (prev[machine.id] ?? 1) + 1 }))
              }
              onClaim={handleClaim}
              onClose={() => setOpenMachineId(null)}
            />
          );
        })()}

      <BottomNavbar active={activeTab} onChange={handleTab} />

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
