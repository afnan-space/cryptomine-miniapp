import { useEffect, useMemo, useRef, useState } from "react";
import AutoVideo from "../components/AutoVideo";
import { IconBuy, IconCheck, IconChevronRight } from "../components/icons";
import { MINERS, formatDollar } from "../config/miners";
import { useLang } from "../i18n/LanguageContext";
import usdtLogo from "../assets/usdt-logo.png";

interface BurstParticle {
  id: number;
  emoji: string;
  dx: string;
  dy: string;
}

const BURST_EMOJIS = ["🎉", "⚡", "💵", "✨", "💎", "⭐", "⛏️"];

interface MinersPageProps {
  ownedLevels?: Record<string, number>;
  depositBalance?: number;
  onBuy?: (machineId: string) => void;
  onOpenDeposit?: () => void;
  onNotify?: (msg: string) => void;
}

export default function MinersPage({
  ownedLevels = {},
  depositBalance = 200,
  onBuy,
  onOpenDeposit,
  onNotify,
}: MinersPageProps) {
  // If user owns a machine, center that owned machine; otherwise default to index 0
  const initialIndex = useMemo(() => {
    const ownedIds = Object.keys(ownedLevels).filter((id) => (ownedLevels[id] ?? 0) > 0);
    if (ownedIds.length > 0) {
      const lastOwnedId = ownedIds[ownedIds.length - 1];
      const idx = MINERS.findIndex((m) => m.id === lastOwnedId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [ownedLevels]);

  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [celebrationParticles, setCelebrationParticles] = useState<BurstParticle[]>([]);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);

  // Swipe / Drag handling
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);
  const isDragging = useRef<boolean>(false);

  const { tr } = useLang();
  const totalMiners = MINERS.length;
  const currentMachine = MINERS[activeIndex];
  const ownedLevel = ownedLevels[currentMachine.id] ?? 0;
  const isOwned = ownedLevel > 0;

  // Move carousel to next/prev
  const handleNext = () => {
    setIsPlayingVideo(false);
    setActiveIndex((prev) => (prev + 1) % totalMiners);
  };

  const handlePrev = () => {
    setIsPlayingVideo(false);
    setActiveIndex((prev) => (prev - 1 + totalMiners) % totalMiners);
  };

  // Trigger celebration particles & toast
  const triggerCelebration = (text: string) => {
    const particles: BurstParticle[] = Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * 360 + (Math.random() * 20 - 10);
      const distance = 80 + Math.random() * 110;
      const rad = (angle * Math.PI) / 180;
      const dx = `${Math.cos(rad) * distance}px`;
      const dy = `${Math.sin(rad) * distance - 40}px`;
      return {
        id: Date.now() + i,
        emoji: BURST_EMOJIS[i % BURST_EMOJIS.length],
        dx,
        dy,
      };
    });
    setCelebrationParticles(particles);
    setSuccessBanner(text);
    setTimeout(() => setCelebrationParticles([]), 1400);
    setTimeout(() => setSuccessBanner(null), 2500);

    try {
      (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { notificationOccurred?: (t: string) => void } } } })
        .Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
    } catch {}
  };

  const handleBuy = () => {
    if (depositBalance < currentMachine.priceNum) {
      onNotify?.(
        tr(
          "Insufficient deposit balance! Tap + to deposit USDT.",
          "Недостаточно средств для депозита! Нажмите +, чтобы пополнить USDT.",
        ),
      );
      return;
    }
    onBuy?.(currentMachine.id);
    triggerCelebration(`🎉 ${currentMachine.name} ${tr("activated!", "активирован!")}`);
    onNotify?.(`🎉 ${currentMachine.name} ${tr("successfully activated!", "успешно активирован!")}`);
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") handlePrev();
      if (e.key === "ArrowRight") handleNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative mx-auto flex w-full max-w-md flex-col justify-between min-h-[78vh] px-3 select-none">
      {/* Celebration Particle Burst Overlay */}
      {celebrationParticles.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          {celebrationParticles.map((p) => (
            <span
              key={p.id}
              className="absolute text-2xl select-none"
              style={
                {
                  "--dx": p.dx,
                  "--dy": p.dy,
                  animation: "particle-burst 1.1s cubic-bezier(0.1, 0.9, 0.2, 1) forwards",
                } as React.CSSProperties
              }
            >
              {p.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Floating Success Banner */}
      {successBanner && (
        <div className="fixed top-14 inset-x-0 z-50 flex justify-center px-4 animate-bounce">
          <div className="rounded-2xl border-2 border-[#58CC02] bg-navy-900/95 px-5 py-2 text-sm font-black text-white shadow-[0_10px_25px_rgba(88,204,2,0.45)] backdrop-blur-md">
            {successBanner}
          </div>
        </div>
      )}

      {/* Clean & Minimal Header */}
      <div className="relative flex items-center justify-between gap-2 pt-1 pb-2">
        <div
          aria-label={`Miner plan ${activeIndex + 1} of ${totalMiners}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-navy-900/85 text-sm font-black text-white shadow-md tabular-nums"
        >
          {activeIndex + 1}
        </div>

        <h2 className="truncate text-center text-sm sm:text-base font-black tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
          {tr("Choose your miner plan", "Выберите майнер")}
        </h2>

        {/* Deposit Balance Box (+ opens Deposit) */}
        <button
          type="button"
          onClick={onOpenDeposit}
          aria-label={`Deposit balance ${depositBalance} USDT. Tap to deposit`}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-2xl border border-white/25 bg-navy-900/85 pl-2.5 pr-1.5 shadow-md transition-transform active:scale-95 hover:bg-navy-800/90 cursor-pointer"
        >
          <img src={usdtLogo} alt="USDT" className="h-4 w-4 shrink-0" />
          <span className="tabular-nums text-xs font-black text-white">
            {Number.isInteger(depositBalance)
              ? depositBalance.toLocaleString("en-US")
              : depositBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span className="flex h-6 w-6 items-center justify-center rounded-xl bg-[#58CC02] text-sm font-black leading-none text-[#0A1A05] shadow-sm">
            +
          </span>
        </button>
      </div>

      {/* 3D Arc / Rotating Wheel Carousel Section */}
      <div className="relative my-auto w-full overflow-hidden py-4">
        {/* Navigation arrow buttons (left & right) */}
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Previous miner"
          className="absolute left-1 top-1/2 -translate-y-1/2 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-navy-950/80 text-white shadow-[0_4px_16px_rgba(0,0,0,0.7)] backdrop-blur-md active:scale-90 hover:bg-navy-850 transition-transform"
        >
          <IconChevronRight className="h-5 w-5 rotate-180 text-slate-200" />
        </button>

        <button
          type="button"
          onClick={handleNext}
          aria-label="Next miner"
          className="absolute right-1 top-1/2 -translate-y-1/2 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-navy-950/80 text-white shadow-[0_4px_16px_rgba(0,0,0,0.7)] backdrop-blur-md active:scale-90 hover:bg-navy-850 transition-transform"
        >
          <IconChevronRight className="h-5 w-5 text-slate-200" />
        </button>

        {/* Carousel stage with 3D perspective and touch swipe gestures */}
        <div
          className="relative mx-auto h-[290px] w-full max-w-sm [perspective:1000px] touch-pan-y cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            touchStartX.current = e.clientX;
            touchDeltaX.current = 0;
            isDragging.current = true;
          }}
          onPointerMove={(e) => {
            if (!isDragging.current || touchStartX.current === null) return;
            touchDeltaX.current = e.clientX - touchStartX.current;
          }}
          onPointerUp={() => {
            if (!isDragging.current) return;
            isDragging.current = false;
            if (touchDeltaX.current < -35) {
              handleNext();
            } else if (touchDeltaX.current > 35) {
              handlePrev();
            }
            touchStartX.current = null;
            touchDeltaX.current = 0;
          }}
          onPointerCancel={() => {
            isDragging.current = false;
            touchStartX.current = null;
            touchDeltaX.current = 0;
          }}
        >
          {MINERS.map((machine, idx) => {
            // Shortest circular angular distance
            let diff = idx - activeIndex;
            if (diff > totalMiners / 2) diff -= totalMiners;
            if (diff < -totalMiners / 2) diff += totalMiners;

            const isCenter = diff === 0;
            const isVisible = Math.abs(diff) <= 2;
            const machineLevel = ownedLevels[machine.id] ?? 0;
            const machineIsOwned = machineLevel > 0;

            // Compute curved 3D transforms
            const translateX = diff * 128;
            const translateY = Math.abs(diff) * 20;
            const rotateZ = diff * 14;
            const rotateY = diff * -24;
            const scale = 1 - Math.min(Math.abs(diff) * 0.16, 0.42);
            const opacity = isVisible ? 1 - Math.abs(diff) * 0.28 : 0;
            const zIndex = 30 - Math.abs(diff) * 6;

            return (
              <div
                key={machine.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isCenter) {
                    setIsPlayingVideo(false);
                    setActiveIndex(idx);
                  } else {
                    setIsPlayingVideo((prev) => !prev);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!isCenter) {
                      setIsPlayingVideo(false);
                      setActiveIndex(idx);
                    } else {
                      setIsPlayingVideo((prev) => !prev);
                    }
                  }
                }}
                className={`absolute top-2 left-1/2 -ml-[98px] h-[270px] w-[196px] rounded-3xl p-2.5 flex flex-col justify-between overflow-hidden transition-all duration-[420ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${
                  isCenter
                    ? "cursor-pointer border border-white/30 border-b-[6px] border-b-[#050814] shadow-[0_22px_40px_rgba(0,0,0,0.85),inset_0_2px_0_rgba(255,255,255,0.35),inset_0_-2px_6px_rgba(255,255,255,0.14)]"
                    : "cursor-pointer border border-white/15 border-b-[4px] border-b-[#050814] shadow-[0_12px_26px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] hover:border-white/30"
                }`}
                style={{
                  transform: `translate3d(${translateX}px, ${translateY}px, ${
                    isCenter ? 40 : 0
                  }px) rotateZ(${rotateZ}deg) rotateY(${rotateY}deg) scale(${scale})`,
                  opacity,
                  zIndex,
                  pointerEvents: isVisible ? "auto" : "none",
                  background: `linear-gradient(150deg, ${machine.accent}55 0%, rgba(13,18,38,0.96) 55%, ${machine.accent}30 100%)`,
                }}
              >
                {/* Accent ambient back-glow inside card */}
                <div
                  className="pointer-events-none absolute -top-8 -right-8 h-36 w-36 rounded-full blur-2xl"
                  style={{ background: `${machine.accent}60` }}
                  aria-hidden
                />

                {/* Top Card Row: Tier Pill & Price / Owned Status */}
                <div className="relative z-10 flex items-center justify-between gap-1">
                  <span
                    className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow"
                    style={{ backgroundColor: `${machine.accent}ee` }}
                  >
                    {machine.tier}
                  </span>

                  {machineIsOwned ? (
                    <span className="flex items-center gap-1 rounded-full bg-[#58CC02] px-2 py-0.5 text-[9px] font-black text-black shadow-[0_0_8px_rgba(88,204,2,0.8)]">
                      <span>✓</span>
                      <span>LVL {machineLevel}</span>
                    </span>
                  ) : (
                    <span className="rounded-full bg-navy-950/80 border border-white/15 px-2 py-0.5 text-[9px] font-extrabold text-amber-300">
                      {machine.price}
                    </span>
                  )}
                </div>

                {/* Center Rig Artwork or Live Video */}
                <div className="relative z-10 flex flex-1 w-full items-center justify-center my-1.5 overflow-hidden rounded-2xl min-h-[145px]">
                  <div
                    className="absolute inset-0 rounded-full blur-2xl opacity-60 pointer-events-none"
                    style={{ background: machine.accent }}
                  />
                  {isCenter ? (
                    isPlayingVideo ? (
                      <AutoVideo
                        src={machine.video}
                        poster={`/assets/miner-images/${machine.id}.webp`}
                        className="relative h-full w-full object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] z-10"
                      />
                    ) : (
                      <img
                        src={`/assets/miner-images/${machine.id}.webp`}
                        alt={machine.name}
                        draggable={false}
                        className="h-full w-full object-cover rounded-2xl drop-shadow-[0_10px_20px_rgba(0,0,0,0.7)] transition-transform duration-300 hover:scale-105"
                      />
                    )
                  ) : (
                    <img
                      src={`/assets/miner-images/${machine.id}.webp`}
                      alt={machine.name}
                      draggable={false}
                      className="h-full w-full object-cover rounded-2xl drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)]"
                    />
                  )}
                </div>

                {/* Bottom Card Row: Rig Name, Rate & Daily Yield */}
                <div className="relative z-10 rounded-2xl bg-navy-950/80 p-2 text-center border border-white/10 backdrop-blur-sm">
                  <p className="truncate text-sm font-black text-white">
                    {machine.name}
                  </p>
                  <div className="mt-0.5 flex items-center justify-center gap-1.5">
                    <span className="text-xs font-black text-amber-400">
                      ⚡ {formatDollar(machine.dailyYield * Math.max(machineLevel, 1))}{" "}
                      {tr("Per Day", "в день")}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 10-Dot Pagination Indicator */}
      <div className="flex items-center justify-center gap-1.5 pb-2">
        {MINERS.map((m, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setIsPlayingVideo(false);
                setActiveIndex(idx);
              }}
              aria-label={`Select ${m.name}`}
              className={`h-2 transition-all duration-300 rounded-full ${
                isCurrent
                  ? "w-7"
                  : "w-2 bg-white/20 hover:bg-white/40"
              }`}
              style={isCurrent ? { backgroundColor: m.accent || "#ffc93c" } : {}}
            />
          );
        })}
      </div>

      {/* Minimal Slot Area: Glowing Pedestal Floor + Bouncing Chevron */}
      <div className="relative flex flex-col items-center justify-center pt-1 pb-3">
        <div
          className="h-7 w-44 rounded-full blur-xl transition-all duration-500 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at center, ${currentMachine.accent}b0 0%, transparent 75%)`,
          }}
        />
        {/* Double bouncing chevron like the reference video */}
        <div className="flex flex-col items-center -mt-3 text-slate-300/80 animate-bounce">
          <span className="text-xs font-bold leading-none">∨</span>
          <span className="text-xs font-bold leading-none -mt-1">∨</span>
        </div>
        <p className="mt-1 text-[11px] font-bold text-slate-300 tracking-wide">
          {isOwned
            ? tr("Your active mining rig", "Ваш активный майнер")
            : tr("Tap button below to activate", "Нажмите кнопку ниже для активации")}
        </p>
      </div>

      {/* Clean Bottom Action CTA Button (Per-plan 3D Clay Pill Style) */}
      <div className="pb-3">
        {!isOwned ? (
          <button
            type="button"
            onClick={handleBuy}
            style={{
              background: `linear-gradient(180deg, ${currentMachine.buttonTheme.from} 0%, ${currentMachine.buttonTheme.via} 50%, ${currentMachine.buttonTheme.to} 100%)`,
              boxShadow: `inset 0 4px 10px rgba(255,255,255,0.48), inset 0 -4px 10px ${currentMachine.buttonTheme.shade}`,
            }}
            className="group relative flex w-full items-center justify-center gap-2 rounded-full py-3.5 px-6 font-black uppercase tracking-wider text-white transition-all duration-150 hover:brightness-105 active:scale-[0.97] focus-visible:outline-none cursor-pointer"
          >
            <IconBuy className="h-5 w-5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]" strokeWidth={2.2} />
            <span className="text-sm sm:text-base drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]">
              {tr("ACTIVATE PLAN", "АКТИВИРОВАТЬ")} — {currentMachine.price}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#72eb1c] via-[#58CC02] to-[#48ad00] py-3.5 px-6 font-black uppercase tracking-wider text-white shadow-[inset_0_4px_10px_rgba(255,255,255,0.48),inset_0_-4px_10px_rgba(61,140,0,0.4)] cursor-default"
          >
            <IconCheck className="h-5 w-5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]" strokeWidth={2.6} />
            <span className="text-sm sm:text-base drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
              {tr("ACTIVATED", "АКТИВИРОВАН")}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
