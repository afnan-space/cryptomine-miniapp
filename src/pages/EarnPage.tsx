import { useState } from "react";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconKebab,
  IconShare,
  IconTrophy,
  IconUsers,
} from "../components/icons";
import { LEADERBOARD_DATA, type LeaderboardPeriod } from "../config/leaderboard";
import {
  DEMO_INVITED_FRIENDS,
  DEMO_REFERRAL_STATS,
  REFERRAL_CONFIG,
} from "../config/referral";
import medal1 from "../assets/medal-1.png";
import medal2 from "../assets/medal-2.png";
import medal3 from "../assets/medal-3.png";
import goldCoin from "../assets/gold-coin.png";
import actionReferral from "../assets/action-referral.webp";
import { openExternalLink } from "../telegram/useTelegram";
import { useTelegramUser } from "../telegram/useTelegramUser";
import { AnimatedCounter } from "../components/AnimatedCounter";

export type EarnSubTab = "leaderboard" | "referral";

interface Particle {
  id: number;
  emoji: string;
  dx: string;
  dy: string;
}

/**
 * 3D ribbon medals for ranks 1, 2, and 3 with subtle floating & shine sweep.
 */
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full animate-[float-subtle_3.5s_ease-in-out_infinite]">
        <img
          src={medal1}
          alt="1st place"
          className="h-full w-full object-contain drop-shadow-[0_4px_12px_rgba(255,193,7,0.8)]"
        />
        {/* Shimmer sweep light beam across rank 1 gold medal */}
        <div className="pointer-events-none absolute inset-0 -translate-x-full skew-x-[-25deg] bg-gradient-to-r from-transparent via-white/55 to-transparent animate-[shimmer-sweep_3.5s_infinite]" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center animate-[float-subtle_4s_ease-in-out_infinite_0.4s]">
        <img
          src={medal2}
          alt="2nd place"
          className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(176,190,205,0.7)]"
        />
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center animate-[float-subtle_4.5s_ease-in-out_infinite_0.8s]">
        <img
          src={medal3}
          alt="3rd place"
          className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(216,112,68,0.7)]"
        />
      </div>
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 border-b-2 border-b-black/50 bg-[#1A2534] text-xs font-black text-slate-200 shadow-inner">
      {rank}
    </div>
  );
}

export default function EarnPage({
  initialSubTab = "leaderboard",
  onBack,
  onNotify,
}: {
  initialSubTab?: EarnSubTab;
  onBack: () => void;
  onNotify?: (message: string) => void;
}) {
  const user = useTelegramUser();
  const [subTab, setSubTab] = useState<EarnSubTab>(initialSubTab);
  const [period, setPeriod] = useState<LeaderboardPeriod>("daily");
  const [copied, setCopied] = useState(false);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [burstKey, setBurstKey] = useState(0);

  const userHandle =
    user.displayName && user.displayName !== "@guest_miner"
      ? user.displayName
      : "@User123";
  const refCode = userHandle.replace(/^@/, "") || "user123";
  const refLink = `https://t.me/${REFERRAL_CONFIG.botUsername}?start=ref_${refCode}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(refLink);
      }
      setCopied(true);
      onNotify?.("Referral link copied! 📋");

      // Spawn 12 bursting golden particles & sparkles
      const emojis = ["✨", "🪙", "⭐", "💎", "💰", "✨", "🪙", "🌟", "✨", "🪙", "⭐", "💎"];
      const newParticles: Particle[] = emojis.map((emoji, i) => {
        const angle = (Math.PI / 10) + (Math.PI * 4 / 5) * (i / (emojis.length - 1));
        const distance = 42 + Math.random() * 45;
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
      setParticles(newParticles);
      setBurstKey((k) => k + 1);

      setTimeout(() => setParticles([]), 900);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShareTelegram = () => {
    const text = encodeURIComponent(
      `⛏️ Join my CryptoMine squad! Use my referral link to get +${REFERRAL_CONFIG.bonusPerInvite.toLocaleString()} free coins:`,
    );
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${text}`;
    openExternalLink(shareUrl);
  };

  const activeLeaderboard = LEADERBOARD_DATA[period];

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
          {subTab === "leaderboard" ? "Top Miners" : "Referral Hub"}
        </h2>

        <button
          type="button"
          onClick={() => onNotify?.("Options")}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border-b-4 border-[#0F1622] bg-[#1A2533] text-white shadow-md transition-all duration-150 active:translate-y-1 active:border-b-0 hover:bg-[#223042]"
          aria-label="More options"
        >
          <IconKebab className="h-5 w-5" />
        </button>
      </div>

      {/* Main Switcher: Duolingo Chunky 3D Dual Pill with Animated Slider */}
      <div className="relative flex rounded-3xl border border-white/5 bg-[#121A24]/90 p-1.5 shadow-inner backdrop-blur-md">
        {/* Animated 3D Sliding Pill */}
        <div
          className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(50%-6px)] rounded-2xl border-b-4 border-[#469E00] bg-[#58CC02] shadow-[0_4px_16px_rgba(88,204,2,0.4)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            subTab === "leaderboard" ? "left-1.5" : "left-[calc(50%+1.5px)]"
          }`}
        />

        <button
          type="button"
          onClick={() => setSubTab("leaderboard")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-black transition-colors duration-200 active:scale-95 ${
            subTab === "leaderboard" ? "text-[#0A1A05]" : "text-slate-400 hover:text-white"
          }`}
        >
          <IconTrophy className="h-4 w-4" strokeWidth={2.5} />
          <span>Leaderboard</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("referral")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-black transition-colors duration-200 active:scale-95 ${
            subTab === "referral" ? "text-[#0A1A05]" : "text-slate-400 hover:text-white"
          }`}
        >
          <IconUsers className="h-4 w-4" strokeWidth={2.5} />
          <span>Referral</span>
        </button>
      </div>

      {/* ===================== SUBTAB: LEADERBOARD ===================== */}
      {subTab === "leaderboard" && (
        <div className="flex flex-col gap-3">
          {/* Time Filter Pills with Sliding 3D Pill Indicator */}
          <div className="relative flex justify-center gap-1.5 rounded-2xl border border-white/5 bg-[#121A24]/90 p-1.5 backdrop-blur-sm">
            {/* Sliding 3D Green Pill for Period */}
            <div
              className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(33.333%-4px)] rounded-xl border-b-4 border-[#469E00] bg-[#58CC02] shadow-[0_3px_12px_rgba(88,204,2,0.35)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                period === "daily"
                  ? "left-1.5"
                  : period === "weekly"
                  ? "left-[calc(33.333%+1px)]"
                  : "left-[calc(66.666%+0.5px)]"
              }`}
            />

            {(
              [
                { id: "daily", label: "Daily" },
                { id: "weekly", label: "Weekly" },
                { id: "all_time", label: "All Time" },
              ] as const
            ).map(({ id, label }) => {
              const active = period === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPeriod(id)}
                  className={`relative z-10 flex-1 rounded-xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
                    active ? "text-[#0A1A05]" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Miners List: Chunky 3D Duolingo Tiles directly on the background without outer dark box */}
          <div className="flex flex-col gap-2.5">
            {activeLeaderboard.map((item, index) => {
              const isMe = item.isCurrentUser;
              const isFirst = item.rank === 1;
              const isSecond = item.rank === 2;
              const isThird = item.rank === 3;

              // 3D beveled container style per rank
              let tileClasses =
                "border border-white/10 border-b-4 border-b-[#0B121A] bg-[#141E2A] hover:bg-[#1A2637] shadow-sm";
              let avatarRing = "border-2 border-white/20";
              let usernameColor = "text-white";

              if (isMe) {
                tileClasses =
                  "border-2 border-[#58CC02] border-b-4 border-b-[#469E00] bg-gradient-to-r from-[#17330F]/95 via-[#12240D]/95 to-[#0D1817]/95 shadow-[0_4px_22px_rgba(88,204,2,0.4)] animate-[pulse-ring_2.8s_ease-in-out_infinite]";
                avatarRing = "border-2 border-[#58CC02] shadow-[0_0_10px_rgba(88,204,2,0.6)]";
                usernameColor = "text-[#58CC02]";
              } else if (isFirst) {
                tileClasses =
                  "border border-amber-400/40 border-b-4 border-b-[#B8860B] bg-gradient-to-r from-[#2C2106]/95 via-[#1E1709]/95 to-[#131924]/95 shadow-[0_4px_18px_rgba(255,193,7,0.25)]";
                avatarRing = "border-2 border-amber-400 shadow-[0_0_10px_rgba(255,193,7,0.5)]";
                usernameColor = "text-amber-200";
              } else if (isSecond) {
                tileClasses =
                  "border border-slate-300/40 border-b-4 border-b-[#607D8B] bg-gradient-to-r from-[#202936]/95 via-[#18202A]/95 to-[#111822]/95 shadow-[0_4px_14px_rgba(176,190,205,0.2)]";
                avatarRing = "border-2 border-slate-300 shadow-[0_0_8px_rgba(176,190,205,0.4)]";
                usernameColor = "text-slate-100";
              } else if (isThird) {
                tileClasses =
                  "border border-orange-400/40 border-b-4 border-b-[#8D4A24] bg-gradient-to-r from-[#261810]/95 via-[#1B1410]/95 to-[#111822]/95 shadow-[0_4px_14px_rgba(216,112,68,0.2)]";
                avatarRing = "border-2 border-orange-400 shadow-[0_0_8px_rgba(216,112,68,0.4)]";
                usernameColor = "text-orange-200";
              }

              return (
                <div
                  key={`${item.rank}-${item.username}-${period}`}
                  style={{
                    animation: `slide-up-fade 0.35s cubic-bezier(0.16, 1, 0.3, 1) ${index * 35}ms both`,
                  }}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-all duration-150 active:translate-y-1 active:border-b-0 cursor-pointer ${tileClasses}`}
                >
                  {/* Rank Badge with Floating & Shimmer Animation */}
                  <div className="flex w-11 shrink-0 justify-center">
                    <RankBadge rank={item.rank} />
                  </div>

                  {/* Miner Avatar */}
                  <div
                    className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy-950 shadow-md ${avatarRing}`}
                  >
                    <img
                      src={item.avatar}
                      alt={item.username}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {/* Username */}
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[15px] font-black ${usernameColor}`}>
                      {isMe ? userHandle : item.username}
                      {isMe && (
                        <span className="ml-1.5 inline-block rounded-full border border-[#58CC02] bg-[#58CC02] px-2 py-0.5 text-[10px] font-black text-[#0A1A05] shadow-[0_2px_0_#469E00]">
                          YOU
                        </span>
                      )}
                    </p>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {isFirst
                        ? "👑 Champion"
                        : isSecond
                        ? "🥈 Top Runner"
                        : isThird
                        ? "🥉 Elite Miner"
                        : `Rank #${item.rank}`}
                    </span>
                  </div>

                  {/* Coin Count & Animated Number Counter in 3D Capsule Pill */}
                  <div className="relative flex shrink-0 items-center gap-2 overflow-hidden rounded-xl border border-white/10 border-b-2 border-b-black/50 bg-[#090E16]/85 px-3 py-1.5 shadow-inner">
                    <img
                      src={goldCoin}
                      alt=""
                      className="h-6 w-6 drop-shadow-[0_0_8px_rgba(255,201,60,0.6)] animate-[medal-shine_3s_ease-in-out_infinite]"
                    />
                    <span className="text-[16px] font-black tracking-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                      <AnimatedCounter value={item.coins} duration={500 + index * 30} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== SUBTAB: REFERRAL ===================== */}
      {subTab === "referral" && (
        <div className="flex flex-col gap-3.5">
          {/* Duolingo Gamified Hero Card */}
          <div className="relative overflow-hidden rounded-3xl border border-white/5 bg-gradient-to-b from-[#182635] via-[#121B26] to-[#0D151E] p-4 shadow-2xl backdrop-blur-md">
            {/* Subtle neon glow */}
            <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-[#58CC02]/15 blur-2xl" />

            <div className="flex items-center gap-3.5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-b-4 border-[#3D8C00] bg-[#58CC02]/20 p-2 shadow-inner">
                <img
                  src={actionReferral}
                  alt=""
                  className="h-12 w-12 drop-shadow-[0_4px_12px_rgba(88,204,2,0.5)] animate-[float-subtle_4s_ease-in-out_infinite]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded-full bg-[#58CC02]/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#58CC02]">
                  Friends Quest
                </span>
                <h3 className="mt-0.5 text-base font-black text-white">
                  Invite Friends & Multiply!
                </h3>
                <p className="text-xs text-slate-300">
                  Share your link to unlock big bonuses together.
                </p>
              </div>
            </div>

            {/* Reward Highlights Capsules */}
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border-b-2 border-white/10 bg-[#16212D] p-2.5 text-center shadow-sm">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Instant Bonus
                </span>
                <p className="mt-0.5 text-sm font-black text-[#FFD700]">
                  +{REFERRAL_CONFIG.bonusPerInvite.toLocaleString()} Coins
                </p>
              </div>
              <div className="rounded-2xl border-b-2 border-white/10 bg-[#16212D] p-2.5 text-center shadow-sm">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Mining Share
                </span>
                <p className="mt-0.5 text-sm font-black text-[#58CC02]">
                  +{REFERRAL_CONFIG.commissionRatePercent}% Commission
                </p>
              </div>
            </div>
          </div>

          {/* Referral Stats (2x2 Grid with Animated Number Count-Up) */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col items-center justify-center rounded-3xl border border-white/5 bg-[#121A24]/90 p-3.5 shadow-md backdrop-blur-md">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Friends Invited
              </span>
              <p className="mt-1 text-2xl font-black text-white">
                <AnimatedCounter value={DEMO_REFERRAL_STATS.totalInvited} duration={600} />
              </p>
              <span className="mt-1 rounded-full bg-[#58CC02]/20 px-2 py-0.5 text-[10px] font-black text-[#58CC02]">
                Active Squad
              </span>
            </div>

            <div className="flex flex-col items-center justify-center rounded-3xl border border-white/5 bg-[#121A24]/90 p-3.5 shadow-md backdrop-blur-md">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Bonus Earned
              </span>
              <p className="mt-1 flex items-center gap-1.5 text-2xl font-black text-[#FFD700]">
                <img src={goldCoin} alt="" className="h-5 w-5" />
                <AnimatedCounter value={DEMO_REFERRAL_STATS.totalBonusCoins} duration={750} />
              </p>
              <span className="mt-1 rounded-full bg-[#FFD700]/20 px-2 py-0.5 text-[10px] font-black text-[#FFD700]">
                Claimed
              </span>
            </div>
          </div>

          {/* Referral Link & 3D Chunky Action Buttons with Micro Particle Burst */}
          <div className="rounded-3xl border border-white/5 bg-[#111822]/90 p-4 shadow-xl backdrop-blur-md">
            <label
              htmlFor="referral-link"
              className="text-[11px] font-black uppercase tracking-wider text-slate-400"
            >
              Your Invite Link
            </label>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0A1017] p-2">
              <input
                id="referral-link"
                type="text"
                readOnly
                value={refLink}
                className="flex-1 select-all bg-transparent text-xs font-mono font-bold text-slate-200 outline-none"
              />

              {/* Copy button with relative container for particle burst */}
              <div className="relative">
                {particles.length > 0 && (
                  <div
                    key={burstKey}
                    className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                  >
                    {particles.map((p) => (
                      <span
                        key={p.id}
                        style={
                          {
                            "--dx": p.dx,
                            "--dy": p.dy,
                            animation: "particle-burst 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards",
                          } as React.CSSProperties
                        }
                        className="absolute select-none text-sm drop-shadow-md"
                      >
                        {p.emoji}
                      </span>
                    ))}
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#58CC02] px-2.5 py-0.5 text-[10px] font-black text-[#0A1A05] shadow-[0_2px_12px_rgba(88,204,2,0.6)] animate-[float-up-fade_1s_ease-out_forwards]">
                      ✨ Copied!
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`flex h-9 items-center gap-1.5 rounded-xl border-b-2 px-3 text-xs font-black transition-all duration-150 active:scale-[0.92] active:translate-y-1 active:border-b-0 cursor-pointer ${
                    copied
                      ? "border-[#2E7D32] bg-[#4CAF50] text-white"
                      : "border-[#469E00] bg-[#58CC02] text-[#0A1A05] hover:bg-[#60DD02]"
                  }`}
                >
                  {copied ? (
                    <>
                      <IconCheck className="h-4 w-4" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-4 w-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Massive Duolingo Chunky 3D CTA Button with Elastic Spring Bounce */}
            <button
              type="button"
              onClick={handleShareTelegram}
              className="mt-3.5 flex w-full items-center justify-center gap-2.5 rounded-2xl border-b-[5px] border-[#3D8C00] bg-[#58CC02] py-3.5 text-base font-black text-[#0A1A05] shadow-[0_6px_20px_rgba(88,204,2,0.4)] transition-all duration-150 active:scale-[0.96] active:translate-y-1.5 active:border-b-0 hover:bg-[#60DD02] hover:shadow-[0_8px_24px_rgba(88,204,2,0.55)] cursor-pointer"
            >
              <IconShare className="h-5 w-5" strokeWidth={2.5} />
              <span>SHARE FOR A REWARD</span>
            </button>
          </div>

          {/* Invited Friends List */}
          <div className="rounded-3xl border border-white/5 bg-[#111822]/90 p-4 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between pb-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                Squad Members ({DEMO_INVITED_FRIENDS.length})
              </h4>
              <span className="rounded-full bg-[#58CC02]/20 px-2 py-0.5 text-[10px] font-black text-[#58CC02]">
                +10% Mining
              </span>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {DEMO_INVITED_FRIENDS.map((friend) => (
                <div
                  key={friend.id}
                  className="flex items-center justify-between rounded-2xl border border-white/5 bg-[#17212D]/70 p-2.5 transition-all duration-150 active:scale-[0.98] active:translate-y-0.5"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={friend.avatar}
                      alt=""
                      className="h-9 w-9 rounded-full border border-white/15 object-cover"
                    />
                    <div>
                      <p className="text-xs font-black text-white">{friend.name}</p>
                      <p className="text-[10px] font-bold text-slate-400">
                        {friend.username}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1 text-xs font-black text-[#FFD700]">
                      <img src={goldCoin} alt="" className="h-3.5 w-3.5" />
                      +{friend.rewardEarned.toLocaleString()}
                    </span>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {friend.joinedAt}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
