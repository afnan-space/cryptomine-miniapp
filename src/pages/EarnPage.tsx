import { useState } from "react";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconKebab,
  IconShare,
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
import usdtLogo from "../assets/usdt-logo.png";
import { openExternalLink } from "../telegram/useTelegram";
import { useTelegramUser } from "../telegram/useTelegramUser";
import { AnimatedCounter } from "../components/AnimatedCounter";
import { useLang } from "../i18n/LanguageContext";
import { Sticker } from "../stickers/Sticker";
import { trophy, gift } from "../stickers/icons";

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

export default function EarnPage({
  initialSubTab = "referral",
  onBack,
  onNotify,
  onReferralEarned,
}: {
  initialSubTab?: EarnSubTab;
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
  const refCode = userHandle.replace(/^@/, "") || "user123";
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
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-navy-900/80 text-white shadow-md transition-all duration-150 active:scale-95 hover:bg-navy-800"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <h2 className="text-lg font-black tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
          {subTab === "leaderboard"
            ? tr("Top Miners", "Топ майнеров")
            : tr("Referral Hub", "Рефералы")}
        </h2>

        <button
          type="button"
          onClick={() => onNotify?.("Options")}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-navy-900/80 text-white shadow-md transition-all duration-150 active:scale-95 hover:bg-navy-800"
          aria-label="More options"
        >
          <IconKebab className="h-5 w-5" />
        </button>
      </div>

      {/* Main Switcher: Flat Glass Dual Pill with Gold Slider */}
      <div className="relative flex rounded-3xl border border-white/10 bg-navy-900/85 p-1.5 backdrop-blur-md">
        {/* Animated Gold Sliding Pill */}
        <div
          className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(50%-6px)] rounded-2xl bg-gradient-to-b from-gold-300 via-gold-400 to-gold-500 shadow-[0_4px_14px_rgba(255,201,60,0.3)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            subTab === "leaderboard" ? "left-1.5" : "left-[calc(50%+1.5px)]"
          }`}
        />

        <button
          type="button"
          onClick={() => setSubTab("leaderboard")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-2xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
            subTab === "leaderboard" ? "text-navy-950" : "text-slate-400 hover:text-white"
          }`}
        >
          <div className="h-5 w-5 shrink-0">
            <Sticker icon={trophy} />
          </div>
          <span>{tr("Leaderboard", "Рейтинг")}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("referral")}
          className={`relative z-10 flex flex-1 items-center justify-center gap-2 rounded-2xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
            subTab === "referral" ? "text-navy-950" : "text-slate-400 hover:text-white"
          }`}
        >
          <div className="h-5 w-5 shrink-0">
            <Sticker icon={gift} />
          </div>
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

      {/* ===================== SUBTAB: REFERRAL (iPhone Frosted Glass + Clay Pill Buttons) ===================== */}
      {subTab === "referral" && (
        <div className="flex flex-col gap-3.5">
          {/* Hero Frosted Glass Card with Subtle Color Pools Underneath */}
          <div className="relative overflow-hidden rounded-[28px] bg-white/12 p-5 shadow-[0_20px_44px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
            {/* Soft colored ambient glow pools beneath frosted surface */}
            <div
              aria-hidden
              className="pointer-events-none -z-10 absolute -left-8 -top-8 h-36 w-36 rounded-full bg-[#38bdf8]/35 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none -z-10 absolute -bottom-10 -right-6 h-40 w-40 rounded-full bg-[#fbbf24]/30 blur-3xl"
            />

            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 p-1.5 backdrop-blur-md">
                <Sticker icon={gift} className="h-12 w-12" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/70">
                  {tr("Referral Program", "Реферальная программа")}
                </span>
                <h3 className="mt-0.5 text-lg font-extrabold leading-tight text-white">
                  {tr("Invite Friends & Earn", "Приглашайте друзей")}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-white/75">
                  {tr(
                    `Earn ${REFERRAL_CONFIG.boxesPerInvite} Spin + ${REFERRAL_CONFIG.coinsPerInvite} Coins per friend & ${REFERRAL_CONFIG.commissionRatePercent}% on ${REFERRAL_CONFIG.minDepositForCommissionUsd}$+ deposits.`,
                    `${REFERRAL_CONFIG.boxesPerInvite} спин + ${REFERRAL_CONFIG.coinsPerInvite} монет за друга и ${REFERRAL_CONFIG.commissionRatePercent}% с депозитов от ${REFERRAL_CONFIG.minDepositForCommissionUsd}$.`,
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white px-2.5 py-2.5 text-center shadow-md">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  {tr("Per Invite", "За друга")}
                </span>
                <p className="mt-0.5 text-xs font-black text-navy-950">
                  +{REFERRAL_CONFIG.boxesPerInvite} {tr("Spin", "Спин")}
                </p>
              </div>
              <div className="rounded-2xl bg-sky-50 px-2.5 py-2.5 text-center shadow-md">
                <span className="text-[9px] font-bold uppercase tracking-wider text-sky-700/80">
                  {tr("Coin Bonus", "Монеты")}
                </span>
                <p className="mt-0.5 text-xs font-black text-sky-900">
                  +{REFERRAL_CONFIG.coinsPerInvite} {tr("Coins", "Монет")}
                </p>
              </div>
              <div className="rounded-2xl bg-gradient-to-b from-gold-300 via-gold-400 to-gold-500 px-2.5 py-2.5 text-center shadow-md">
                <span className="text-[9px] font-bold uppercase tracking-wider text-navy-950/70">
                  {tr("Deposit Share", "С депозита")}
                </span>
                <p className="mt-0.5 text-xs font-black text-navy-950">
                  {REFERRAL_CONFIG.commissionRatePercent}% USDT
                </p>
              </div>
            </div>
          </div>

          {/* 2-Column iOS Frosted Stats with Subtle Underglows */}
          <div className="grid grid-cols-2 gap-3">
            <div className="relative overflow-hidden rounded-[24px] bg-white/12 p-4 text-center shadow-[0_14px_32px_rgba(0,0,0,0.28)] backdrop-blur-2xl">
              <div
                aria-hidden
                className="pointer-events-none -z-10 absolute -bottom-6 left-1/2 h-24 w-24 -translate-x-1/2 rounded-full bg-[#38bdf8]/35 blur-2xl"
              />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
                {tr("Friends Invited", "Приглашено")}
              </span>
              <p className="mt-1 tabular-nums text-[26px] font-extrabold leading-none text-white">
                <AnimatedCounter value={DEMO_REFERRAL_STATS.totalInvited} duration={600} />
              </p>
            </div>

            <div className="relative overflow-hidden rounded-[24px] bg-white/12 p-4 text-center shadow-[0_14px_32px_rgba(0,0,0,0.28)] backdrop-blur-2xl">
              <div
                aria-hidden
                className="pointer-events-none -z-10 absolute -bottom-6 left-1/2 h-24 w-24 -translate-x-1/2 rounded-full bg-[#34d399]/35 blur-2xl"
              />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
                {tr("Bonus Earned", "Заработано")}
              </span>
              <p className="mt-1 flex items-center justify-center gap-1 tabular-nums text-[22px] font-extrabold leading-none text-white">
                <AnimatedCounter value={DEMO_REFERRAL_STATS.totalBonusUsdt} duration={750} decimals={2} />
                <span className="text-xs font-bold text-white/80">USDT</span>
              </p>
            </div>
          </div>

          {/* Invite Link Frosted Glass Card + 2nd-Image Style Clay Pill Buttons */}
          <div className="relative overflow-hidden rounded-[26px] bg-white/12 p-4 shadow-[0_18px_40px_rgba(0,0,0,0.32)] backdrop-blur-2xl">
            <div
              aria-hidden
              className="pointer-events-none -z-10 absolute -right-6 -top-6 h-32 w-32 rounded-full bg-[#8b5cf6]/30 blur-3xl"
            />
            <label
              htmlFor="referral-link"
              className="text-[11px] font-semibold uppercase tracking-wider text-white/70"
            >
              {tr("Your Invite Link", "Ваша ссылка")}
            </label>

            <div className="mt-2 flex items-center gap-2 rounded-full bg-black/25 p-1.5 pl-4 backdrop-blur-md">
              <input
                id="referral-link"
                type="text"
                readOnly
                value={refLink}
                className="flex-1 select-all truncate bg-transparent text-xs font-mono font-semibold text-white/90 outline-none"
              />

              {/* Copy Pill Button (Image 2 Clay Style) */}
              <div className="relative shrink-0">
                {particles.length > 0 && (
                  <div
                    key={burstKey}
                    className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                  >
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-navy-950 shadow-md animate-[float-up-fade_1s_ease-out_forwards]">
                      {tr("Copied", "Скопировано")}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-white transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                    copied
                      ? "bg-gradient-to-b from-[#4ade80] via-[#22c55e] to-[#16a34a] shadow-[inset_0_3px_8px_rgba(255,255,255,0.45),inset_0_-3px_8px_rgba(21,128,61,0.4)]"
                      : "bg-gradient-to-b from-[#5ad5ff] via-[#1cb0f6] to-[#1499dc] shadow-[inset_0_3px_8px_rgba(255,255,255,0.48),inset_0_-3px_8px_rgba(14,122,184,0.38)]"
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

            {/* Share CTA Pill Button (Image 2 3D Clay Pill Style) */}
            <button
              type="button"
              onClick={handleShareTelegram}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#a78bfa] via-[#8b5cf6] to-[#7c3aed] py-3.5 px-6 text-[15px] font-bold tracking-wide text-white shadow-[inset_0_4px_10px_rgba(255,255,255,0.45),inset_0_-4px_10px_rgba(109,40,217,0.45)] transition-all duration-150 hover:brightness-105 active:scale-[0.97] cursor-pointer"
            >
              <IconShare className="h-5 w-5" strokeWidth={2.3} />
              <span>{tr("Share Invite Link", "Поделиться ссылкой")}</span>
            </button>
          </div>

          {/* Invited Friends Frosted List */}
          <div className="relative overflow-hidden rounded-[26px] bg-white/10 p-4 shadow-[0_16px_36px_rgba(0,0,0,0.3)] backdrop-blur-2xl">
            <div className="flex items-center justify-between pb-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-white/75">
                {tr("Invited Friends", "Приглашённые")} ({DEMO_INVITED_FRIENDS.length})
              </h4>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white">
                +{REFERRAL_CONFIG.commissionRatePercent}% {tr("Deposit", "Депозит")}
              </span>
            </div>

            <div className="divide-y divide-white/10">
              {DEMO_INVITED_FRIENDS.map((friend) => (
                <div
                  key={friend.id}
                  className="flex items-center justify-between py-2.5 first:pt-1 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={friend.avatar}
                      alt={friend.name}
                      className="h-9 w-9 rounded-full object-cover shadow-sm"
                    />
                    <div>
                      <p className="text-xs font-bold text-white">{friend.name}</p>
                      <p className="text-[10px] font-medium text-white/60">
                        {friend.username} • {friend.joinedAt}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-bold text-white">
                      +{friend.rewardEarned.toFixed(2)} USDT
                    </span>
                    <p className="text-[10px] font-semibold text-gold-300">
                      +1 {tr("Spin", "Спин")} • +{REFERRAL_CONFIG.coinsPerInvite} {tr("Coins", "Монет")}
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
