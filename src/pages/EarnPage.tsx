import { useState } from "react";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconKebab,
  IconShare,
} from "../components/icons";
import { LEADERBOARD_DATA, type LeaderboardPeriod } from "../config/leaderboard";
import { type DbReferralItem } from "../config/api";
import {
  REFERRAL_CONFIG,
} from "../config/referral";
import medal1 from "../assets/medal-1.png";
import medal2 from "../assets/medal-2.png";
import medal3 from "../assets/medal-3.png";
import usdtLogo from "../assets/usdt-logo.png";
import coinBalanceImg from "../assets/coin-balance.png";
import avatarPlaceholder from "../assets/avatar-placeholder.png";
import { openExternalLink } from "../telegram/useTelegram";
import { useTelegramUser } from "../telegram/useTelegramUser";
import { AnimatedCounter } from "../components/AnimatedCounter";
import { useLang } from "../i18n/LanguageContext";
import { Sticker } from "../stickers/Sticker";
import { trophy } from "../stickers/icons";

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
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-xs font-black text-slate-200">
      {rank}
    </div>
  );
}

function formatJoinDate(iso?: string): string {
  if (!iso) return "Just now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return `Today, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default function EarnPage({
  initialSubTab = "referral",
  referCode: propReferCode,
  totalRefer = 0,
  referralBonusUsdt = 0,
  referrals = [],
  onBack,
  onNotify,
  onReferralEarned,
}: {
  initialSubTab?: EarnSubTab;
  referCode?: string;
  totalRefer?: number;
  referralBonusUsdt?: number;
  referrals?: DbReferralItem[];
  onBack: () => void;
  onNotify?: (message: string) => void;
  onReferralEarned?: () => void;
}) {
  const user = useTelegramUser();
  const { tr } = useLang();
  const [subTab, setSubTab] = useState<EarnSubTab>(initialSubTab);
  const [period, setPeriod] = useState<LeaderboardPeriod>("daily");
  const [copied, setCopied] = useState(false);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [burstKey, setBurstKey] = useState(0);

  const userHandle =
    user.displayName && user.displayName !== "@guest_miner"
      ? user.displayName
      : "@User123";
  const refCode = propReferCode || user.telegramId || userHandle.replace(/^@/, "") || "user123";
  const refLink = `https://t.me/${REFERRAL_CONFIG.botUsername}?start=ref_${refCode}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(refLink);
      }
      setCopied(true);
      onNotify?.("Referral link copied! 📋");

      // Spawn 12 bursting particles & sparkles
      const emojis = ["✨", "💵", "⭐", "💎", "💰", "✨", "💵", "🌟", "✨", "💵", "⭐", "💎"];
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
      `Join CryptoMine with my link to unlock +${REFERRAL_CONFIG.boxesPerInvite} Mystery Gift Box and ${REFERRAL_CONFIG.commissionRatePercent}% mining bonus:`,
    );
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${text}`;
    openExternalLink(shareUrl);
    onReferralEarned?.();
  };

  const activeLeaderboard = LEADERBOARD_DATA[period];

  return (
    <div className="flex flex-col gap-3.5 px-3 pb-8">
      {/* Top Header */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-[#101624]/80 text-white shadow-md backdrop-blur-md transition-all duration-150 active:scale-95 hover:bg-white/15 cursor-pointer"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <h2 className="text-lg font-extrabold tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
          {subTab === "leaderboard"
            ? tr("Top Miners", "Топ майнеров")
            : tr("Referral Hub", "Рефералы")}
        </h2>

        <button
          type="button"
          onClick={() => onNotify?.("Options")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-[#101624]/80 text-white shadow-md backdrop-blur-md transition-all duration-150 active:scale-95 hover:bg-white/15 cursor-pointer"
          aria-label="More options"
        >
          <IconKebab className="h-5 w-5" />
        </button>
      </div>

      {/* Main Switcher: Dark Glass Dual Pill with Blue Slider on Referral */}
      <div className="relative flex rounded-full border border-white/12 bg-[#0e1422]/82 p-1 backdrop-blur-xl">
        {/* Animated Sliding Pill */}
        <div
          className={`pointer-events-none absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-full transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            subTab === "leaderboard"
              ? "left-1 bg-gradient-to-b from-gold-300 via-gold-400 to-gold-500 shadow-[0_4px_14px_rgba(255,201,60,0.3)]"
              : "left-[calc(50%+1px)] bg-gradient-to-b from-[#2f8bff] to-[#1468e8] shadow-[0_4px_14px_rgba(29,123,245,0.35)]"
          }`}
        />

        <button
          type="button"
          onClick={() => setSubTab("leaderboard")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-full py-2 text-xs font-bold transition-colors duration-200 active:scale-95 cursor-pointer ${
            subTab === "leaderboard" ? "text-navy-950" : "text-slate-300 hover:text-white"
          }`}
        >
          {subTab === "referral" ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden>
              <path d="M4 10v4h3l6 4V6L7 10H4z" fill="#fbbf24" />
              <path d="M13 6l5-2v16l-5-2V6z" fill="#f59e0b" />
              <path d="M7 14l1.5 5h2.2L9.2 14H7z" fill="#d97706" />
            </svg>
          ) : (
            <div className="h-5 w-5 shrink-0">
              <Sticker icon={trophy} />
            </div>
          )}
          <span>{tr("Leaderboard", "Рейтинг")}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("referral")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-full py-2 text-xs font-bold transition-colors duration-200 active:scale-95 cursor-pointer ${
            subTab === "referral" ? "text-white" : "text-slate-300 hover:text-white"
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden>
            <circle cx="9.5" cy="8.5" r="3.2" fill="#e2e8f0" />
            <path d="M3.5 19.5c.6-3.3 2.9-5 6-5s5.4 1.7 6 5H3.5z" fill="#ffffff" />
            <circle cx="16.5" cy="9.5" r="2.5" fill="#fde047" />
            <path d="M14.5 19.5c.4-2.3 1.8-3.6 4-3.8 1.5.2 2.7 1.3 3 3.8h-7z" fill="#facc15" />
          </svg>
          <span>{tr("Referral", "Рефералы")}</span>
        </button>
      </div>

      {/* ===================== SUBTAB: LEADERBOARD ===================== */}
      {subTab === "leaderboard" && (
        <div className="flex flex-col gap-3">
          {/* Leaderboard Hero Card */}
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-navy-900/75 p-4 shadow-xl backdrop-blur-md">
            <div className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-[#FFD700]/15 blur-2xl" />
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/15 p-1">
                <Sticker
                  icon={trophy}
                  className="h-14 w-14 drop-shadow-[0_4px_12px_rgba(255,215,0,0.45)]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-[#FFD700]/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#FFD700]">
                    🏆 {tr("Hall of Fame", "Зал славы")}
                  </span>
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-gold-300">
                    {tr("Live", "Онлайн")}
                  </span>
                </div>
                <h3 className="mt-1 text-base font-black text-white">
                  {tr("Top Miners League", "Лига топ-майнеров")}
                </h3>
                <p className="text-xs text-slate-300">
                  {tr(
                    "Climb the ranks to unlock huge USDT multipliers!",
                    "Поднимайтесь в рейтинге и получайте бонусы в USDT!",
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Time Filter Pills with Sliding Gold Pill Indicator */}
          <div className="relative flex justify-center gap-1.5 rounded-2xl border border-white/10 bg-navy-900/85 p-1.5 backdrop-blur-sm">
            {/* Sliding Gold Pill for Period */}
            <div
              className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(33.333%-4px)] rounded-xl bg-gradient-to-b from-gold-300 via-gold-400 to-gold-500 shadow-[0_3px_12px_rgba(255,201,60,0.28)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                period === "daily"
                  ? "left-1.5"
                  : period === "weekly"
                  ? "left-[calc(33.333%+1px)]"
                  : "left-[calc(66.666%+0.5px)]"
              }`}
            />

            {(
              [
                { id: "daily", label: tr("Daily", "День") },
                { id: "weekly", label: tr("Weekly", "Неделя") },
                { id: "all_time", label: tr("All Time", "Всё время") },
              ] as const
            ).map(({ id, label }) => {
              const active = period === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPeriod(id)}
                  className={`relative z-10 flex-1 rounded-xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
                    active ? "text-navy-950" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Miners List: Flat Frosted Glass Cards */}
          <div className="flex flex-col gap-2.5">
            {activeLeaderboard.map((item, index) => {
              const isFirst = item.rank === 1;
              const isSecond = item.rank === 2;
              const isThird = item.rank === 3;

              let tileClasses =
                "border border-white/10 bg-navy-900/75 hover:bg-navy-800/85";
              let avatarRing = "border-2 border-white/20";
              let usernameColor = "text-white";

              if (isFirst) {
                tileClasses =
                  "border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-navy-900/80 to-navy-900/80";
                avatarRing = "border-2 border-amber-400 shadow-[0_0_10px_rgba(255,193,7,0.45)]";
                usernameColor = "text-amber-200";
              } else if (isSecond) {
                tileClasses =
                  "border border-slate-300/30 bg-gradient-to-r from-slate-300/12 via-navy-900/80 to-navy-900/80";
                avatarRing = "border-2 border-slate-300 shadow-[0_0_8px_rgba(176,190,205,0.35)]";
                usernameColor = "text-slate-100";
              } else if (isThird) {
                tileClasses =
                  "border border-orange-400/30 bg-gradient-to-r from-orange-500/12 via-navy-900/80 to-navy-900/80";
                avatarRing = "border-2 border-orange-400 shadow-[0_0_8px_rgba(216,112,68,0.35)]";
                usernameColor = "text-orange-200";
              }

              return (
                <div
                  key={`${item.rank}-${item.username}-${period}`}
                  style={{
                    animation: `slide-up-fade 0.35s cubic-bezier(0.16, 1, 0.3, 1) ${index * 35}ms both`,
                  }}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 backdrop-blur-md transition-colors duration-150 ${tileClasses}`}
                >
                  {/* Rank Badge */}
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
                      {item.username}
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

                  {/* USDT Count Capsule */}
                  <div className="relative flex shrink-0 items-center gap-1.5 overflow-hidden rounded-xl border border-white/10 bg-navy-950/80 px-3 py-1.5">
                    <img
                      src={usdtLogo}
                      alt="USDT"
                      className="h-5 w-5 shrink-0"
                    />
                    <span className="text-[15px] font-black tracking-tight text-white">
                      <AnimatedCounter value={item.usdt} duration={500 + index * 30} decimals={2} />
                    </span>
                    <span className="text-[10px] font-black text-gold-300">USDT</span>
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
          {/* Hero Referral Program Card */}
          <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0e1422]/82 p-4 shadow-[0_12px_30px_rgba(2,6,20,0.45)] backdrop-blur-xl">
            <div className="flex items-center gap-3.5">
              {/* 3D White Gift Box with Blue Ribbon & Yellow Sparks */}
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-[#171d2c]/90 p-1.5 shadow-inner">
                <svg viewBox="0 0 64 64" className="h-13 w-13" aria-hidden>
                  {/* Yellow sparkle lines top-right */}
                  <path d="M51 11l3-4M54 16l5-1M46 9l1-4" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" />
                  {/* Box base */}
                  <rect x="12" y="27" width="40" height="26" rx="3" fill="#e2e8f0" />
                  <rect x="12" y="27" width="20" height="26" rx="3" fill="#f8fafc" />
                  {/* Lid */}
                  <rect x="9" y="20" width="46" height="9" rx="2.5" fill="#cbd5e1" />
                  <rect x="9" y="20" width="23" height="9" rx="2.5" fill="#ffffff" />
                  {/* Blue vertical ribbon */}
                  <rect x="27" y="20" width="10" height="33" fill="#1d6ff2" />
                  <rect x="27" y="20" width="5" height="33" fill="#3b82f6" />
                  {/* Blue horizontal ribbon on lid */}
                  <rect x="9" y="23" width="46" height="3.5" fill="#2563eb" />
                  {/* Bow loops */}
                  <path d="M32 20c-6-8-14-7-14-2 0 4 8 4 14 2z" fill="#3b82f6" />
                  <path d="M32 20c6-8 14-7 14-2 0 4-8 4-14 2z" fill="#1d4ed8" />
                  <circle cx="32" cy="19.5" r="3" fill="#60a5fa" />
                </svg>
              </div>

              <div className="min-w-0 flex-1">
                <span className="inline-block rounded-full bg-[#9cc5ff] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#0c2a5c]">
                  {tr("Referral Program", "Реферальная программа")}
                </span>
                <h3 className="mt-1.5 text-[18px] font-extrabold leading-tight text-white">
                  {tr("Invite Friends & Earn", "Приглашайте друзей")}
                </h3>
                <p className="mt-0.5 text-xs font-medium leading-snug text-slate-300">
                  {tr(
                    `Earn ${REFERRAL_CONFIG.boxesPerInvite} Spin + ${REFERRAL_CONFIG.coinsPerInvite} Coins per friend & ${REFERRAL_CONFIG.commissionRatePercent}% on ${REFERRAL_CONFIG.minDepositForCommissionUsd}$+ deposits.`,
                    `${REFERRAL_CONFIG.boxesPerInvite} спин + ${REFERRAL_CONFIG.coinsPerInvite} монет за друга и ${REFERRAL_CONFIG.commissionRatePercent}% с депозитов от ${REFERRAL_CONFIG.minDepositForCommissionUsd}$.`,
                  )}
                </p>
              </div>
            </div>

            {/* 3 Reward Mini-Cards */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-white/12 bg-[#141a29]/88 px-2 py-2.5 text-center">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  {tr("Per Invite", "За друга")}
                </span>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-xs font-bold text-white">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden>
                    <path d="M12 12c0-4 3.5-7 5-4s-1 5-5 4z" fill="#60a5fa" />
                    <path d="M12 12c4 0 7 3.5 4 5s-5-1-4-5z" fill="#2563eb" />
                    <path d="M12 12c0 4-3.5 7-5 4s1-5 5-4z" fill="#60a5fa" />
                    <path d="M12 12c-4 0-7-3.5-4-5s5 1 4 5z" fill="#3b82f6" />
                    <circle cx="12" cy="12" r="2" fill="#e0f2fe" />
                  </svg>
                  <span>
                    +{REFERRAL_CONFIG.boxesPerInvite} {tr("Spin", "Спин")}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#141a29]/88 px-2 py-2.5 text-center">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  {tr("Coin Bonus", "Монеты")}
                </span>
                <p className="mt-1 flex items-center justify-center gap-1 text-xs font-bold text-white">
                  <img src={coinBalanceImg} alt="" className="h-4 w-4 shrink-0 object-contain" />
                  <span>
                    + {REFERRAL_CONFIG.coinsPerInvite} {tr("Coins", "Монет")}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#141a29]/88 px-2 py-2.5 text-center">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  {tr("Deposit Share", "С депозита")}
                </span>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-xs font-bold text-white">
                  <img src={usdtLogo} alt="USDT" className="h-4 w-4 shrink-0 object-contain" />
                  <span>{REFERRAL_CONFIG.commissionRatePercent}% USDT</span>
                </p>
              </div>
            </div>
          </div>

          {/* 2-Column Stat Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-white/12 bg-[#0e1422]/82 px-3.5 py-3 shadow-[0_8px_24px_rgba(2,6,20,0.4)] backdrop-blur-xl">
              <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0" aria-hidden>
                <circle cx="9.5" cy="8.5" r="3.2" fill="#3b82f6" />
                <path d="M3 19.5c.6-3.4 3-5.2 6.5-5.2s5.9 1.8 6.5 5.2H3z" fill="#2563eb" />
                <circle cx="16.8" cy="9.5" r="2.4" fill="#60a5fa" />
                <path d="M14.8 19.5c.4-2.2 1.8-3.6 3.7-3.8 1.5.2 2.7 1.3 3 3.8h-6.7z" fill="#1d4ed8" />
              </svg>
              <div className="min-w-0">
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {tr("Friends Invited", "Приглашено")}
                </span>
                <p className="mt-0.5 tabular-nums text-xl font-extrabold leading-tight text-white">
                  <AnimatedCounter value={totalRefer} duration={600} />
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-white/12 bg-[#0e1422]/82 px-3.5 py-3 shadow-[0_8px_24px_rgba(2,6,20,0.4)] backdrop-blur-xl">
              <img src={usdtLogo} alt="USDT" className="h-8 w-8 shrink-0 object-contain" />
              <div className="min-w-0">
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {tr("Bonus Earned", "Заработано")}
                </span>
                <p className="mt-0.5 flex items-baseline gap-1 tabular-nums text-xl font-extrabold leading-tight text-white">
                  <AnimatedCounter value={referralBonusUsdt} duration={750} decimals={2} />
                  <span className="text-[11px] font-bold text-emerald-400">USDT</span>
                </p>
              </div>
            </div>
          </div>

          {/* Your Invite Link Card */}
          <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0e1422]/82 p-4 shadow-[0_12px_30px_rgba(2,6,20,0.45)] backdrop-blur-xl">
            <label
              htmlFor="referral-link"
              className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white"
            >
              <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5 shrink-0 text-[#2884ff]" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
              <span>{tr("Your Invite Link", "Ваша ссылка")}</span>
            </label>

            <div className="mt-3 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#141a28]/90 p-1.5 pl-3.5">
              <input
                id="referral-link"
                type="text"
                readOnly
                value={refLink}
                className="flex-1 select-all truncate bg-transparent text-xs font-medium text-slate-200 outline-none"
              />

              {/* Copy Button */}
              <div className="relative shrink-0">
                {particles.length > 0 && (
                  <div
                    key={burstKey}
                    className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                  >
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-emerald-400/40 bg-navy-950 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 shadow-md animate-[float-up-fade_1s_ease-out_forwards]">
                      {tr("Copied", "Скопировано")}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                    copied
                      ? "bg-gradient-to-b from-[#22c55e] to-[#16a34a]"
                      : "bg-gradient-to-b from-[#2f8bff] to-[#1468e8] hover:brightness-110"
                  }`}
                >
                  {copied ? (
                    <>
                      <IconCheck className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>{tr("Copied", "Готово")}</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-3.5 w-3.5" strokeWidth={2.2} />
                      <span>{tr("Copy", "Копия")}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Share Invite Link CTA */}
            <button
              type="button"
              onClick={handleShareTelegram}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#2f8bff] to-[#1468e8] py-3 px-6 text-sm font-bold text-white shadow-[0_4px_14px_rgba(29,123,245,0.28)] transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
            >
              <IconShare className="h-4.5 w-4.5" strokeWidth={2.3} />
              <span>{tr("Share Invite Link", "Поделиться ссылкой")}</span>
            </button>
          </div>

          {/* Invited Friends Card */}
          <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0e1422]/82 shadow-[0_12px_30px_rgba(2,6,20,0.45)] backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden>
                  <circle cx="9.5" cy="8.5" r="3" fill="#3b82f6" />
                  <path d="M3.5 19c.5-3.2 2.7-4.8 6-4.8s5.5 1.6 6 4.8h-12z" fill="#2563eb" />
                  <circle cx="16.5" cy="9.5" r="2.2" fill="#60a5fa" />
                  <path d="M14.8 19c.3-2 1.5-3.2 3.2-3.4 1.3.2 2.4 1.2 2.7 3.4h-5.9z" fill="#1d4ed8" />
                </svg>
                <h4 className="text-sm font-bold text-white">
                  {tr("Invited Friends", "Приглашённые")} ({referrals.length})
                </h4>
              </div>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                +{REFERRAL_CONFIG.commissionRatePercent}% {tr("Deposit", "Депозит")}
              </span>
            </div>

            <div className="divide-y divide-white/8 px-4 py-1">
              {referrals.length === 0 ? (
                <div className="py-6 text-center text-xs font-medium text-slate-400">
                  {tr("No invited friends yet. Share your link to earn!", "Пока нет приглашённых друзей. Поделитесь ссылкой!")}
                </div>
              ) : (
                referrals.map((friend) => (
                  <div
                    key={friend.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={friend.avatar || avatarPlaceholder}
                        alt={friend.name}
                        className="h-9 w-9 shrink-0 rounded-full object-cover"
                      />
                      <div>
                        <p className="text-xs font-bold text-white">{friend.name}</p>
                        <p className="text-[11px] font-medium text-slate-400">
                          {friend.username} • {formatJoinDate(friend.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="tabular-nums text-xs font-bold text-emerald-400">
                        +{friend.rewardEarned.toFixed(2)} USDT
                      </span>
                      <p className="text-[10px] font-semibold text-amber-400">
                        +{friend.spinsAwarded} {tr("Spin", "Спин")} • +{friend.coinsAwarded} {tr("Coins", "Монет")}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
