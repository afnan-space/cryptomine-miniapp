import { useEffect, useRef, useState } from "react";
import AutoVideo from "./AutoVideo";
import { formatDollar, type Machine } from "../config/miners";
import usdtLogo from "../assets/usdt-logo.png";

/** Demo claim window length (25:30) */
const CLAIM_SECONDS = 25 * 60 + 30;

function formatClock(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface BurstParticle {
  id: number;
  emoji: string;
  dx: string;
  dy: string;
}

const BURST_EMOJIS = ["💵", "✨", "🎉", "💎", "⭐", "⚡"];

export default function MachineModal({
  machine,
  level,
  onBuy,
  onUpgrade,
  onClaim,
  onClose,
}: {
  machine: Machine;
  level: number;
  onBuy: () => void;
  onUpgrade: () => void;
  onClaim: (amount: number) => void;
  onClose: () => void;
}) {
  const owned = level > 0;
  const speed = machine.rate * Math.max(level, 1);

  // Live demo counters (USDT)
  const [mined, setMined] = useState(speed * 0.12);
  const [remaining, setRemaining] = useState(CLAIM_SECONDS);
  const [claimParticles, setClaimParticles] = useState<BurstParticle[]>([]);
  const [claimToast, setClaimToast] = useState<string | null>(null);

  // 3D Card Interactive Tilt Physics
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState<{
    rx: number;
    ry: number;
    px: number;
    py: number;
    active: boolean;
  }>({
    rx: 0,
    ry: 0,
    px: 50,
    py: 50,
    active: false,
  });

  useEffect(() => {
    setMined(speed * 0.12);
    setRemaining(CLAIM_SECONDS);
    if (!owned) return;
    const timer = setInterval(() => {
      setMined((v) => v + speed / 3600);
      setRemaining((v) => (v > 0 ? v - 1 : CLAIM_SECONDS));
    }, 1000);
    return () => clearInterval(timer);
  }, [speed, owned]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const nextLevel = level + 1;
  const upgradePrice = Math.round(machine.priceNum * Math.max(level, 1));

  // Interactive 3D Card Tilt Handlers (Mouse & Touch)
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const px = Math.max(0, Math.min(100, (x / rect.width) * 100));
    const py = Math.max(0, Math.min(100, (y / rect.height) * 100));

    // Dynamic tilt angles: max ~16 deg
    const rx = ((y - rect.height / 2) / (rect.height / 2)) * -16;
    const ry = ((x - rect.width / 2) / (rect.width / 2)) * 16;

    setTilt({ rx, ry, px, py, active: true });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, px: 50, py: 50, active: false });
  };

  // Claim Mined USDT with celebration burst
  const handleCollectUsdt = () => {
    const collectedAmount = Math.round(mined * 100) / 100;
    onClaim(collectedAmount);

    const particles: BurstParticle[] = Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * 360 + (Math.random() * 20 - 10);
      const distance = 80 + Math.random() * 110;
      const rad = (angle * Math.PI) / 180;
      return {
        id: Date.now() + i,
        emoji: BURST_EMOJIS[i % BURST_EMOJIS.length],
        dx: `${Math.cos(rad) * distance}px`,
        dy: `${Math.sin(rad) * distance - 50}px`,
      };
    });

    setClaimParticles(particles);
    setClaimToast(`+${collectedAmount.toFixed(2)} USDT Collected! 💵`);
    setMined(0);
    setRemaining(CLAIM_SECONDS);

    setTimeout(() => setClaimParticles([]), 1400);
    setTimeout(() => setClaimToast(null), 2500);

    try {
      (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { notificationOccurred?: (t: string) => void } } } })
        .Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/85 backdrop-blur-md flex items-center justify-center p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${machine.name} machine card`}
    >
      {/* Celebration Particle Burst Overlay */}
      {claimParticles.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          {claimParticles.map((p) => (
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

      {/* Floating Claim Toast */}
      {claimToast && (
        <div className="fixed top-12 inset-x-0 z-50 flex justify-center px-4 animate-bounce">
          <div className="rounded-2xl border-2 border-amber-400 bg-navy-900/95 px-6 py-2.5 text-sm font-black text-white shadow-[0_10px_25px_rgba(255,201,60,0.5)] backdrop-blur-md">
            {claimToast}
          </div>
        </div>
      )}

      {/* 3D Stage Container */}
      <div className="relative w-full max-w-[345px] [perspective:1000px]">
        {/* Floating Close Button at Top-Right of Card (Like Reference Image) */}
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-3.5 -right-3.5 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-navy-950 border-2 border-white/25 text-white shadow-2xl active:scale-90 hover:bg-navy-900 transition-all cursor-pointer"
          aria-label="Close modal"
        >
          <span className="text-base font-black leading-none">✕</span>
        </button>

        {/* Stacked Shadow Card Layer Behind Main Card (Like Reference Image) */}
        <div
          className="absolute inset-0 rounded-[34px] bg-[#1a1005] border-4 border-black/90 shadow-2xl transition-transform"
          style={{ transform: "rotate(3deg) scale(0.98)" }}
          aria-hidden
        />

        {/* 🌟 MAIN 3D INTERACTIVE CARD (Matching Reference 5e945b45.jpg) 🌟 */}
        <div
          ref={cardRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerUp={handlePointerLeave}
          className="relative rounded-[32px] border-4 border-amber-950/80 border-b-[8px] border-b-amber-950 bg-gradient-to-b from-[#ffd24d] via-[#ffc633] to-[#f5b820] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing [transform-style:preserve-3d] transition-transform"
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale3d(${
              tilt.active ? 1.03 : 1
            }, ${tilt.active ? 1.03 : 1}, 1)`,
            transition: tilt.active
              ? "transform 0.08s ease-out"
              : "transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {/* 4 Corner Screws / Rivets (Identical to 5e945b45.jpg) */}
          <div className="absolute top-3.5 left-3.5 h-4 w-4 rounded-full bg-gradient-to-br from-amber-100 via-amber-300 to-amber-700 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_1px_3px_rgba(0,0,0,0.5)] flex items-center justify-center border border-amber-900/40">
            <div className="h-2 w-0.5 bg-amber-900/70 rotate-45" />
          </div>
          <div className="absolute top-3.5 right-3.5 h-4 w-4 rounded-full bg-gradient-to-br from-amber-100 via-amber-300 to-amber-700 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_1px_3px_rgba(0,0,0,0.5)] flex items-center justify-center border border-amber-900/40">
            <div className="h-2 w-0.5 bg-amber-900/70 -rotate-45" />
          </div>
          <div className="absolute bottom-3.5 left-3.5 h-4 w-4 rounded-full bg-gradient-to-br from-amber-100 via-amber-300 to-amber-700 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_1px_3px_rgba(0,0,0,0.5)] flex items-center justify-center border border-amber-900/40">
            <div className="h-2 w-0.5 bg-amber-900/70 -rotate-45" />
          </div>
          <div className="absolute bottom-3.5 right-3.5 h-4 w-4 rounded-full bg-gradient-to-br from-amber-100 via-amber-300 to-amber-700 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_1px_3px_rgba(0,0,0,0.5)] flex items-center justify-center border border-amber-900/40">
            <div className="h-2 w-0.5 bg-amber-900/70 rotate-45" />
          </div>

          {/* Top Header Information (Parallax Layer) */}
          <div
            className="text-center pt-1"
            style={{ transform: "translateZ(30px)" }}
          >
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-950/70">
              Mining Rig Online!
            </p>
            <h3 className="text-2xl font-black text-amber-950 tracking-tight leading-tight">
              {machine.name}
            </h3>
            <div className="mt-1 flex items-center justify-center gap-1.5">
              <span className="rounded-full bg-amber-950/15 border border-amber-950/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-950">
                {machine.tier} • LEVEL {owned ? level : 1}
              </span>
            </div>
          </div>

          {/* 🌟 MACHINE INSIDE THE CARD WITH ROTATING LIGHT RAYS ("light gurbe") 🌟 */}
          <div
            className="relative mx-auto mt-2 h-[180px] w-full rounded-2xl bg-navy-950 border-2 border-amber-950/40 overflow-hidden flex items-center justify-center shadow-inner"
            style={{ transform: "translateZ(35px)" }}
          >
            {/* Rotating Sunburst Light Rays behind machine */}
            <div
              className="pointer-events-none absolute -inset-10 m-auto h-[290px] w-[290px] rounded-full [animation:sunburst-spin_16s_linear_infinite]"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${
                  machine.accent || "#ffd15c"
                }99 0deg 14deg, transparent 14deg 28deg)`,
                WebkitMaskImage: "radial-gradient(circle at center, black 18%, transparent 72%)",
                maskImage: "radial-gradient(circle at center, black 18%, transparent 72%)",
                opacity: 0.9,
              }}
              aria-hidden
            />

            {/* Pulsing Core Ambient Glow */}
            <div
              className="pointer-events-none absolute inset-0 m-auto h-36 w-36 rounded-full blur-xl animate-pulse"
              style={{
                background: machine.accent || "#ffd15c",
                opacity: 0.7,
              }}
              aria-hidden
            />

            {/* 3D Glowing Platform Base */}
            <div
              className="pointer-events-none absolute bottom-2 left-1/2 -ml-24 h-14 w-48 rounded-full border border-white/20 shadow-lg"
              style={{
                transform: "rotateX(68deg)",
                boxShadow: `0 0 24px ${machine.accent || "#ffc93c"}, inset 0 0 14px ${
                  machine.accent || "#ffc93c"
                }`,
                background: `radial-gradient(ellipse at center, ${
                  machine.accent || "#ffc93c"
                }60 0%, transparent 75%)`,
              }}
              aria-hidden
            />

            {/* The Machine WebM Playing Transparent Video */}
            <AutoVideo
              src={machine.video}
              poster={`/assets/miner-images/${machine.id}.webp`}
              className="relative h-36 w-full object-contain drop-shadow-[0_16px_24px_rgba(0,0,0,0.85)] z-10"
            />
          </div>

          {/* 🎟️ INNER TICKET / NOTCHED STAT PANEL (Matching 5e945b45.jpg) 🎟️ */}
          <div
            className="relative mt-3 rounded-2xl bg-gradient-to-b from-[#f7c031] to-[#e8ab15] p-3 border border-amber-950/20 shadow-sm"
            style={{ transform: "translateZ(30px)" }}
          >
            {/* Left & Right punch notches */}
            <div className="absolute -left-2.5 top-1/2 -mt-2.5 h-5 w-2.5 rounded-r-full bg-[#ffc633]" />
            <div className="absolute -right-2.5 top-1/2 -mt-2.5 h-5 w-2.5 rounded-l-full bg-[#ffc633]" />

            <div className="grid grid-cols-2 gap-2 text-center">
              <div>
                <span className="text-[10px] font-black uppercase text-amber-950/70">
                  ★ Daily Yield
                </span>
                <p className="text-sm sm:text-base font-black text-amber-950">
                  ⚡ {formatDollar(machine.dailyYield * Math.max(level, 1))}
                  <span className="text-[10px] font-bold text-amber-950/70"> Per Day</span>
                </p>
              </div>

              <div className="border-l border-amber-950/20 pl-2">
                <span className="text-[10px] font-black uppercase text-amber-950/70">
                  Total Mined
                </span>
                <p className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-amber-950">
                  <img src={usdtLogo} alt="" className="h-4 w-4 shrink-0" />
                  <span>
                    {mined.toLocaleString("en-US", {
                      minimumFractionDigits: 4,
                      maximumFractionDigits: 4,
                    })}
                  </span>
                  <span className="text-[10px] font-bold text-amber-950/70">USDT</span>
                </p>
              </div>
            </div>

            {/* Progress bar and countdown */}
            <div className="mt-2 pt-2 border-t border-amber-950/15 flex items-center justify-between text-[11px] font-black text-amber-950">
              <span>Next Claim</span>
              <span className="font-mono">{formatClock(remaining)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-amber-950/20">
              <div
                className="h-full rounded-full bg-amber-950 transition-all duration-1000"
                style={{ width: `${((CLAIM_SECONDS - remaining) / CLAIM_SECONDS) * 100}%` }}
              />
            </div>
          </div>

          {/* Action Buttons at Bottom */}
          <div
            className="mt-3 flex flex-col gap-2"
            style={{ transform: "translateZ(35px)" }}
          >
            {owned ? (
              <>
                {/* Chunky Dark Button with Yellow Text (Like "Order Food" in 5e945b45.jpg) */}
                <button
                  type="button"
                  onClick={handleCollectUsdt}
                  className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-950 border-b-[4px] border-black py-3 px-5 font-black uppercase tracking-wider text-amber-300 shadow-lg active:translate-y-1 active:border-b-0 hover:bg-black transition-all cursor-pointer"
                >
                  <img src={usdtLogo} alt="" className="h-5 w-5 shrink-0" />
                  <span className="text-xs sm:text-sm">
                    Collect USDT ({mined.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onUpgrade}
                  className="group relative flex w-full items-center justify-between rounded-xl bg-amber-950/15 border border-amber-950/30 py-2.5 px-3.5 font-black text-amber-950 hover:bg-amber-950/20 active:scale-98 transition-all cursor-pointer"
                >
                  <span className="text-xs">🚀 Upgrade (LVL {nextLevel})</span>
                  <span className="text-xs font-black">
                    {upgradePrice}$
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onBuy}
                className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-950 border-b-[4px] border-black py-3 px-5 font-black uppercase tracking-wider text-amber-300 shadow-lg active:translate-y-1 active:border-b-0 hover:bg-black transition-all cursor-pointer"
              >
                <span className="text-base">⚡</span>
                <span className="text-xs sm:text-sm">
                  Activate Rig — {machine.price}
                </span>
              </button>
            )}

            {/* Footer Navigation Link (Like "SEE WINS" in 5e945b45.jpg) */}
            <button
              type="button"
              onClick={onClose}
              className="pt-0.5 text-center text-xs font-black uppercase tracking-widest text-amber-950 hover:underline cursor-pointer"
            >
              SEE ALL MINERS
            </button>
          </div>

          {/* Dynamic Specular Sheen (Reacts to cursor / touch movement) */}
          <div
            className="pointer-events-none absolute inset-0 rounded-[28px] transition-opacity duration-200"
            style={{
              opacity: tilt.active ? 0.35 : 0.1,
              background: `radial-gradient(circle at ${tilt.px}% ${tilt.py}%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0.1) 40%, transparent 70%)`,
              mixBlendMode: "overlay",
            }}
            aria-hidden
          />
        </div>
      </div>
    </div>
  );
}
