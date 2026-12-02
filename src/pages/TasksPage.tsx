import { useEffect, useRef, useState } from "react";
import { IconChevronRight, IconReferral } from "../components/icons";
import { formatUsdt } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import giftBox1 from "../assets/gift-box-1.png";
import giftBox2 from "../assets/gift-box-2.png";
import giftBox3 from "../assets/gift-box-3.png";

const GIFT_BOX_THEMES = [
  {
    src: giftBox1,
    glow: "radial-gradient(circle, rgba(251,191,36,0.85) 0%, rgba(239,68,68,0.55) 45%, transparent 75%)",
    floorGlow: "radial-gradient(ellipse at center, rgba(251,191,36,0.85) 0%, rgba(239,68,68,0.35) 45%, transparent 75%)",
  },
  {
    src: giftBox2,
    glow: "radial-gradient(circle, rgba(244,63,94,0.85) 0%, rgba(250,204,21,0.55) 45%, transparent 75%)",
    floorGlow: "radial-gradient(ellipse at center, rgba(244,63,94,0.85) 0%, rgba(250,204,21,0.35) 45%, transparent 75%)",
  },
  {
    src: giftBox3,
    glow: "radial-gradient(circle, rgba(250,204,21,0.88) 0%, rgba(251,146,60,0.58) 45%, transparent 75%)",
    floorGlow: "radial-gradient(ellipse at center, rgba(250,204,21,0.88) 0%, rgba(251,146,60,0.38) 45%, transparent 75%)",
  },
] as const;

const BOX_INSTRUCTIONS: { en: string; ru: string }[] = [
  {
    en: "Get 1 free Mystery Gift Box for every friend you refer.",
    ru: "Получите 1 бесплатный Mystery Box за каждого приглашённого друга.",
  },
  {
    en: "Open Earn → Referral, copy your invite link, and share it.",
    ru: "Откройте Доход → Рефералы, скопируйте ссылку и поделитесь ей.",
  },
  {
    en: "Each box unlocks an instant reward up to 0.10 USDT.",
    ru: "Каждый бокс даёт мгновенную награду до 0.10 USDT.",
  },
  {
    en: "Earn an 8% USDT commission on your referrals' 3$+ deposits.",
    ru: "Получайте 8% комиссии в USDT с депозитов рефералов от 3$.",
  },
  {
    en: "Unlimited invites — more friends mean more boxes and daily USDT.",
    ru: "Безлимитные приглашения — больше друзей, больше боксов и USDT.",
  },
];

interface VectorSpark {
  id: number;
  kind: "star" | "diamond" | "ribbon" | "orb";
  color: string;
  size: number;
  dx: string;
  dy: string;
  rotate: number;
}

const SPARK_COLORS = ["#ffd15c", "#ffffff", "#34d399", "#60a5fa"];

function VectorParticle({ spark }: { spark: VectorSpark }) {
  return (
    <span
      style={
        {
          "--dx": spark.dx,
          "--dy": spark.dy,
          animation:
            "particle-burst 1.05s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        } as React.CSSProperties
      }
      className="pointer-events-none absolute z-30"
      aria-hidden
    >
      <svg
        width={spark.size}
        height={spark.size}
        viewBox="0 0 24 24"
        style={{ transform: `rotate(${spark.rotate}deg)` }}
      >
        {spark.kind === "star" && (
          <path
            d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
            fill={spark.color}
          />
        )}
        {spark.kind === "diamond" && (
          <path d="M12 2 L21 12 L12 22 L3 12 Z" fill={spark.color} />
        )}
        {spark.kind === "ribbon" && (
          <rect x="6" y="3" width="12" height="5" rx="2.5" fill={spark.color} />
        )}
        {spark.kind === "orb" && (
          <circle cx="12" cy="12" r="6" fill={spark.color} />
        )}
      </svg>
    </span>
  );
}

export default function TasksPage({
  boxesAvailable,
  openedBoxes,
  onOpenBox,
  onResetBoxes,
  onGoToRefer,
  onNotify,
  onBack,
}: {
  boxesAvailable: number;
  openedBoxes: Record<string, number>;
  onOpenBox: (boxId: string, rewardUsd: number) => void;
  onResetBoxes: () => void;
  onGoToRefer: () => void;
  onNotify?: (msg: string) => void;
  onBack: () => void;
}) {
  const { tr } = useLang();
  const [isOpening, setIsOpening] = useState(false);
  const [boxIndex, setBoxIndex] = useState(0);
  const [sparks, setSparks] = useState<VectorSpark[]>([]);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const rewardUsd = openedBoxes["main-box"] ?? null;
  const isOpened = rewardUsd !== null;
  const activeBox = GIFT_BOX_THEMES[boxIndex % GIFT_BOX_THEMES.length];

  const handleOpen = () => {
    if (isOpening || isOpened) return;
    if (boxesAvailable <= 0) {
      onNotify?.("No gift boxes left! Refer a friend to get +1 box.");
      return;
    }
    setIsOpening(true);

    try {
      (
        window as unknown as {
          Telegram?: {
            WebApp?: {
              HapticFeedback?: {
                impactOccurred?: (style: string) => void;
              };
            };
          };
        }
      ).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("medium");
    } catch {}

    const openTimer = window.setTimeout(() => {
      // Award 0.05 – 0.10 USDT
      const cents = 5 + Math.floor(Math.random() * 6);
      const reward = cents / 100;

      const kinds: VectorSpark["kind"][] = ["star", "diamond", "ribbon", "orb"];
      const burst: VectorSpark[] = Array.from({ length: 18 }, (_, i) => {
        const angle = (i / 18) * Math.PI * 2 + (Math.random() * 0.25 - 0.12);
        const distance = 74 + Math.random() * 58;
        return {
          id: Date.now() + i,
          kind: kinds[i % kinds.length],
          color: SPARK_COLORS[i % SPARK_COLORS.length],
          size: 11 + Math.floor(Math.random() * 9),
          dx: `${Math.cos(angle) * distance}px`,
          dy: `${Math.sin(angle) * distance - 24}px`,
          rotate: Math.floor(Math.random() * 360),
        };
      });

      setIsOpening(false);
      setSparks(burst);
      onOpenBox("main-box", reward);

      try {
        (
          window as unknown as {
            Telegram?: {
              WebApp?: {
                HapticFeedback?: {
                  notificationOccurred?: (type: string) => void;
                };
              };
            };
          }
        ).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
      } catch {}

      const clearTimer = window.setTimeout(() => {
        setSparks([]);
      }, 1100);
      timersRef.current.push(clearTimer);
    }, 680);

    timersRef.current.push(openTimer);
  };

  const handleReset = () => {
    setBoxIndex((prev) => (prev + 1) % GIFT_BOX_THEMES.length);
    onResetBoxes();
  };

  return (
    <div className="flex min-h-[78vh] flex-col justify-between gap-4 px-4 pb-4">
      {/* Top Header */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/20 bg-[#1A2533]/90 text-white shadow-md transition-transform active:scale-95 hover:bg-[#223042]"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <h2 className="text-lg font-black tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
          {tr("Mystery Gift Box", "Секретный подарок")}
        </h2>

        {/* Spacer to keep title centered */}
        <div className="h-10 w-10" aria-hidden />
      </div>

      {/* Centered Hero 3D Gift Box with Thick Blurred Color-Matched Glow */}
      <div className="relative flex flex-col items-center justify-center pt-1">
        <div className="relative flex h-56 w-56 items-center justify-center">
          {/* Outer wide thick blurred aura */}
          <div
            aria-hidden
            style={{ background: activeBox.glow }}
            className={`pointer-events-none absolute -inset-14 z-0 rounded-full blur-3xl transition-all duration-500 ${
              isOpened ? "scale-120 opacity-100" : isOpening ? "scale-115 opacity-100" : "scale-105 opacity-95"
            }`}
          />

          {/* Tighter dense core bloom directly behind the box */}
          <div
            aria-hidden
            style={{ background: activeBox.glow }}
            className="pointer-events-none absolute -inset-4 z-0 rounded-full blur-2xl opacity-90"
          />

          {/* Thick glow floor underneath the box */}
          <div
            aria-hidden
            style={{ background: activeBox.floorGlow }}
            className="pointer-events-none absolute -bottom-2 z-0 h-16 w-60 rounded-full blur-2xl opacity-95"
          />

          {/* Subtle light rays when opened */}
          {isOpened && (
            <div
              aria-hidden
              className="pointer-events-none absolute -inset-8 m-auto h-72 w-72 rounded-full [animation:sunburst-spin_16s_linear_infinite]"
              style={{
                background:
                  "repeating-conic-gradient(from 0deg, rgba(255, 255, 255, 0.22) 0deg 10deg, transparent 10deg 26deg)",
                WebkitMaskImage:
                  "radial-gradient(circle at center, black 12%, transparent 66%)",
                maskImage:
                  "radial-gradient(circle at center, black 12%, transparent 66%)",
              }}
            />
          )}

          {/* Vector burst particles */}
          {sparks.map((spark) => (
            <VectorParticle key={spark.id} spark={spark} />
          ))}

          {/* Clickable 3D Gift Box Image */}
          <button
            type="button"
            onClick={handleOpen}
            disabled={isOpening || isOpened}
            aria-label="Open Mystery Gift Box"
            className={`relative z-20 flex h-48 w-48 items-center justify-center focus:outline-none ${
              isOpening
                ? "animate-[gift-shake_0.68s_ease-in-out] cursor-wait"
                : isOpened
                ? "scale-90 opacity-35 blur-[2px] transition-all duration-500 cursor-default"
                : "transition-transform hover:scale-105 active:scale-95 cursor-pointer"
            }`}
          >
            <img
              src={activeBox.src}
              alt="Mystery Gift Box"
              draggable={false}
              className="h-full w-full select-none object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.6)]"
            />
          </button>

          {/* Clean iOS Frosted Glass Reward Box */}
          {isOpened && rewardUsd !== null && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center animate-[gift-reward-pop_0.45s_cubic-bezier(0.34,1.56,0.64,1)_both]">
              <div className="flex min-w-[210px] flex-col items-center gap-2 rounded-[28px] bg-white/15 px-7 py-6 text-center shadow-[0_24px_48px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
                  {tr("Reward Claimed", "Награда получена")}
                </span>
                <span className="tabular-nums text-[32px] font-bold leading-none tracking-tight text-white">
                  +{formatUsdt(rewardUsd)} USDT
                </span>
              </div>
            </div>
          )}
        </div>

        <p className="mt-2 text-center text-xs font-semibold tracking-wide text-white/85">
          {isOpened
            ? `${tr("Added", "Зачислено")} +${formatUsdt(rewardUsd)} USDT ${tr("to your balance", "на ваш баланс")}`
            : isOpening
            ? tr("Opening...", "Открываем...")
            : tr("Tap Open to win up to 0.10 USDT", "Нажмите Открыть, чтобы выиграть до 0.10 USDT")}
        </p>

        {/* Centered Open / Open Again Pill Button */}
        <div className="mt-3.5 w-full max-w-[240px]">
          {isOpened ? (
            boxesAvailable > 0 ? (
              <button
                type="button"
                onClick={handleReset}
                className="flex w-full items-center justify-center rounded-full bg-[#007AFF] py-3.5 px-6 text-[15px] font-semibold tracking-wide text-white shadow-[0_10px_24px_rgba(0,122,255,0.35)] transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
              >
                {tr("Open Again", "Открыть ещё")} ({boxesAvailable} {tr("Left", "ост.")})
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToRefer}
                className="flex w-full items-center justify-center rounded-full bg-[#007AFF] py-3.5 px-6 text-[15px] font-semibold tracking-wide text-white shadow-[0_10px_24px_rgba(0,122,255,0.35)] transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
              >
                {tr("Refer for +1 Box", "Пригласить за +1 бокс")}
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handleOpen}
              disabled={isOpening || boxesAvailable <= 0}
              className="flex w-full items-center justify-center rounded-full bg-gradient-to-b from-[#72eb1c] via-[#58CC02] to-[#48ad00] py-3.5 px-6 text-base font-black uppercase tracking-wider text-white shadow-[inset_0_4px_10px_rgba(255,255,255,0.48),inset_0_-4px_10px_rgba(61,140,0,0.4)] transition-all duration-150 hover:brightness-105 active:scale-[0.97] disabled:opacity-55 cursor-pointer"
            >
              {isOpening
                ? tr("Opening...", "Открываем...")
                : boxesAvailable > 0
                ? `${tr("Open", "Открыть")} (${boxesAvailable})`
                : tr("No Boxes Left", "Нет боксов")}
            </button>
          )}
        </div>
      </div>

      {/* 5-Line Referral & Box Instruction Card + Refer Button */}
      <div className="flex flex-col gap-3">
        <div className="rounded-3xl bg-white/10 p-4 backdrop-blur-xl shadow-[0_14px_32px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/70">
            {tr("How to Earn Boxes & 8% Bonus", "Как получить боксы и бонус 8%")}
          </p>
          <ol className="mt-2 space-y-1.5 text-xs font-medium leading-snug text-white/90">
            {BOX_INSTRUCTIONS.map((line, i) => (
              <li key={line.en} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/15 text-[10px] font-bold text-white">
                  {i + 1}
                </span>
                <span>{tr(line.en, line.ru)}</span>
              </li>
            ))}
          </ol>
        </div>

        <button
          type="button"
          onClick={onGoToRefer}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#007AFF] py-3.5 px-6 text-[15px] font-bold tracking-wide text-white shadow-[inset_0_3px_8px_rgba(255,255,255,0.35)] transition-all duration-150 hover:brightness-110 active:scale-[0.97] cursor-pointer"
        >
          <IconReferral className="h-5 w-5" strokeWidth={2.2} />
          <span>{tr("Refer Friends", "Пригласить друзей")}</span>
        </button>
      </div>
    </div>
  );
}
