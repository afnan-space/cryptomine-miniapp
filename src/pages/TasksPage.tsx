import { useEffect, useState } from "react";
import {
  IconAds,
  IconCheck,
  IconChevronRight,
  IconTelegram,
  IconX,
  IconYouTube,
} from "../components/icons";
import { TASKS, type Task, type TaskStatus } from "../config/tasks";
import { MINING_DATA } from "../config/appData";
import goldCoin from "../assets/gold-coin.png";
import { AnimatedCounter } from "../components/AnimatedCounter";

const ICONS = {
  telegram: IconTelegram,
  x: IconX,
  youtube: IconYouTube,
  ads: IconAds,
} as const;

const ADS_TASK = TASKS.find((t) => t.id === "ads");

type TaskFilter = "all" | "social" | "daily";

interface Particle {
  id: number;
  emoji: string;
  dx: string;
  dy: string;
}

export default function TasksPage({
  statuses,
  onStart,
  onClaim,
  onBack,
}: {
  statuses: Record<string, TaskStatus>;
  onStart: (task: Task) => void;
  onClaim: (task: Task) => void;
  onBack: () => void;
}) {
  const [adCountdown, setAdCountdown] = useState(0);
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [claimParticles, setClaimParticles] = useState<Particle[]>([]);
  const [claimedReward, setClaimedReward] = useState<number | null>(null);

  // Drive the fake ad countdown
  useEffect(() => {
    if (adCountdown <= 0) return;
    const timer = setTimeout(() => {
      setAdCountdown((c) => c - 1);
      if (adCountdown === 1 && ADS_TASK) onStart(ADS_TASK);
    }, 1000);
    return () => clearTimeout(timer);
  }, [adCountdown, onStart]);

  const handleAction = (task: Task) => {
    const status = statuses[task.id] ?? "idle";
    if (status === "idle") {
      if (task.id === "ads") setAdCountdown(5);
      else onStart(task);
    } else if (status === "started") {
      // Trigger golden particle explosion on claim
      const emojis = ["✨", "🪙", "⭐", "💎", "💰", "✨", "🪙", "🌟"];
      const newParticles: Particle[] = emojis.map((emoji, i) => {
        const angle = (Math.PI / 10) + (Math.PI * 4 / 5) * (i / (emojis.length - 1));
        const distance = 40 + Math.random() * 45;
        const sign = i % 2 === 0 ? 1 : -1;
        const dx = `${Math.cos(angle) * distance * sign}px`;
        const dy = `-${Math.sin(angle) * distance + 18}px`;
        return {
          id: Date.now() + i,
          emoji,
          dx,
          dy,
        };
      });
      setClaimParticles(newParticles);
      setClaimedReward(task.reward);
      setTimeout(() => setClaimParticles([]), 900);
      setTimeout(() => setClaimedReward(null), 2000);

      onClaim(task);
    }
  };

  const completedCount = TASKS.filter((t) => statuses[t.id] === "done").length;
  const progressPercent = Math.round((completedCount / TASKS.length) * 100);

  const filteredTasks = TASKS.filter((task) => {
    if (filter === "social") return task.id !== "ads";
    if (filter === "daily") return task.id === "ads";
    return true;
  });

  return (
    <div className="flex flex-col gap-3.5 px-3 pb-8">
      {/* Top Header with Duolingo style chunky controls */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border-b-4 border-[#0F1622] bg-[#1A2533] text-white shadow-md transition-all duration-150 active:translate-y-1 active:border-b-0 hover:bg-[#223042]"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <h2 className="text-lg font-black tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
          Tasks & Quests
        </h2>

        {/* Coin counter chip */}
        <div className="flex h-10 items-center gap-1.5 rounded-2xl border-b-4 border-[#0F1622] bg-[#1A2533] px-3 shadow-md">
          <img src={goldCoin} alt="" className="h-5 w-5" />
          <span className="text-xs font-black text-[#FFD700]">
            <AnimatedCounter value={MINING_DATA.balanceCoins} duration={500} />
          </span>
        </div>
      </div>

      {/* Duolingo Gamified Quest Hero Card */}
      <div className="relative overflow-hidden rounded-3xl border border-white/5 bg-gradient-to-b from-[#182635] via-[#121B26] to-[#0D151E] p-4 shadow-2xl backdrop-blur-md">
        {/* Subtle neon green glow */}
        <div className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-[#58CC02]/15 blur-2xl" />

        <div className="flex items-center justify-between">
          <div>
            <span className="inline-block rounded-full bg-[#58CC02]/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#58CC02]">
              Quests & Rewards
            </span>
            <h3 className="mt-1 text-base font-black text-white">
              Daily Miner Challenges
            </h3>
          </div>
          <span className="text-xs font-black text-[#58CC02]">
            {completedCount} of {TASKS.length} Done
          </span>
        </div>

        {/* 3D Chunky Capsule Progress Bar (Duolingo Style) */}
        <div className="mt-3 overflow-hidden rounded-full border border-white/10 bg-[#0A1017] p-1 shadow-inner">
          <div
            className="h-3 rounded-full border-b-2 border-[#3D8C00] bg-gradient-to-r from-[#4CAF50] to-[#58CC02] shadow-[0_2px_8px_rgba(88,204,2,0.5)] transition-all duration-500 ease-out"
            style={{ width: `${Math.max(progressPercent, 6)}%` }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-400">
          <span>Complete tasks to earn instant bonus coins</span>
          <span className="text-[#FFD700]">+{TASKS.reduce((acc, t) => acc + t.reward, 0).toLocaleString()} Max</span>
        </div>
      </div>

      {/* Filter Tabs with Sliding 3D Green Pill */}
      <div className="relative flex justify-center gap-1.5 rounded-2xl border border-white/5 bg-[#121A24]/90 p-1.5 backdrop-blur-sm shadow-inner">
        {/* Animated Sliding 3D Pill Indicator */}
        <div
          className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(33.333%-4px)] rounded-xl border-b-4 border-[#469E00] bg-[#58CC02] shadow-[0_3px_12px_rgba(88,204,2,0.35)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            filter === "all"
              ? "left-1.5"
              : filter === "social"
              ? "left-[calc(33.333%+1px)]"
              : "left-[calc(66.666%+0.5px)]"
          }`}
        />

        {(
          [
            { id: "all", label: "All Tasks" },
            { id: "social", label: "Social" },
            { id: "daily", label: "Daily / Ads" },
          ] as const
        ).map(({ id, label }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`relative z-10 flex-1 rounded-xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
                active ? "text-[#0A1A05]" : "text-slate-300 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Task Cards: Chunky 3D Duolingo Tiles directly on the background without outer dark box */}
      <div className="relative flex flex-col gap-2.5">
        {/* Particle burst container for claims */}
        {claimParticles.length > 0 && (
          <div className="pointer-events-none fixed inset-x-0 bottom-40 z-50 flex items-center justify-center">
            {claimParticles.map((p) => (
              <span
                key={p.id}
                style={
                  {
                    "--dx": p.dx,
                    "--dy": p.dy,
                    animation: "particle-burst 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards",
                  } as React.CSSProperties
                }
                className="absolute select-none text-base drop-shadow-md"
              >
                {p.emoji}
              </span>
            ))}
            {claimedReward && (
              <div className="absolute -top-6 whitespace-nowrap rounded-full border-b-2 border-[#3D8C00] bg-[#58CC02] px-3 py-1 text-xs font-black text-[#0A1A05] shadow-[0_4px_16px_rgba(88,204,2,0.6)] animate-[float-up-fade_1s_ease-out_forwards]">
                ✨ +{claimedReward.toLocaleString()} Coins Claimed!
              </div>
            )}
          </div>
        )}

        {filteredTasks.map((task, index) => {
          const status = statuses[task.id] ?? "idle";
          const done = status === "done";
          const Icon = ICONS[task.icon];
          const watching = task.id === "ads" && adCountdown > 0 && status === "idle";

          return (
            <div
              key={task.id}
              style={{
                animation: `slide-up-fade 0.35s cubic-bezier(0.16, 1, 0.3, 1) ${index * 45}ms both`,
              }}
              className={`flex items-center gap-3 rounded-2xl px-3 py-3 transition-all duration-150 active:translate-y-1 active:border-b-0 ${
                done
                  ? "border border-emerald-500/20 border-b-4 border-b-[#0D2416] bg-[#0E1A14]/85 shadow-sm"
                  : status === "started"
                  ? "border-2 border-amber-400 border-b-4 border-b-amber-600 bg-gradient-to-r from-amber-500/15 via-[#231E12] to-[#141E2A] shadow-[0_4px_16px_rgba(255,193,7,0.25)] animate-[gold-pulse_2.2s_infinite]"
                  : "border border-white/10 border-b-4 border-b-[#0B121A] bg-[#141E2A] hover:bg-[#1A2637] shadow-sm"
              }`}
            >
              {/* 3D Brand Icon Squircle */}
              <div
                className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-b-3 border-black/40 shadow-md"
                style={{
                  background: `linear-gradient(135deg, ${task.color}, ${task.color2})`,
                  boxShadow: `0 4px 12px ${task.color}55`,
                }}
              >
                <Icon className="h-6 w-6" style={{ color: task.iconColor }} />
              </div>

              {/* Task Details */}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[15px] font-black text-white">
                  {task.title}
                </h3>
                <p className="truncate text-xs font-medium text-slate-400">
                  {task.description}
                </p>

                {/* 3D Coin Reward Pill */}
                <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-white/10 border-b border-b-black/40 bg-[#090E16]/85 px-2 py-0.5">
                  <img src={goldCoin} alt="" className="h-3.5 w-3.5" />
                  <span className="text-xs font-black text-[#FFD700]">
                    +{task.reward.toLocaleString("en-US")}
                  </span>
                </div>
              </div>

              {/* Action Button: 3D Duolingo Chunky Style */}
              <div className="relative shrink-0">
                {done ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/20 px-3.5 py-2 text-xs font-black text-emerald-300 shadow-sm">
                    <IconCheck className="h-4 w-4" />
                    <span>Done</span>
                  </span>
                ) : status === "started" ? (
                  <button
                    type="button"
                    onClick={() => handleAction(task)}
                    className="flex items-center gap-1 rounded-xl border-b-[4px] border-amber-600 bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 px-4 py-2 text-xs font-black text-black shadow-[0_4px_14px_rgba(255,193,7,0.45)] transition-all duration-150 active:translate-y-1 active:border-b-0 cursor-pointer"
                  >
                    <span>Claim</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAction(task)}
                    disabled={watching}
                    className="flex items-center justify-center rounded-xl border-b-[4px] border-[#3D8C00] bg-[#58CC02] px-4 py-2 text-xs font-black text-[#0A1A05] shadow-[0_4px_14px_rgba(88,204,2,0.35)] transition-all duration-150 active:translate-y-1 active:border-b-0 hover:bg-[#60DD02] disabled:opacity-80 cursor-pointer"
                  >
                    {watching ? `⏳ ${adCountdown}s` : task.action}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
