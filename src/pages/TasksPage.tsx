import { useEffect, useRef, useState } from "react";
import lottie, { type AnimationItem } from "lottie-web";
import { IconChevronRight, IconReferral } from "../components/icons";
import type { BoxReward, OpenedBoxEntry } from "../config/api";
import { formatUsdt } from "../config/appData";
import { useLang } from "../i18n/LanguageContext";
import giftAnimationData from "../assets/gift.json";

function triggerPhoneVibration(pattern: number[], telegramHaptic: "impact" | "success"): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {}

  try {
    const haptic = (
      window as unknown as {
        Telegram?: {
          WebApp?: {
            HapticFeedback?: {
              impactOccurred?: (style: string) => void;
              notificationOccurred?: (type: string) => void;
            };
          };
        };
      }
    ).Telegram?.WebApp?.HapticFeedback;

    if (telegramHaptic === "impact") {
      haptic?.impactOccurred?.("heavy");
    } else {
      haptic?.notificationOccurred?.("success");
    }
  } catch {}
}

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
    en: "Each box unlocks instant USDT or Coin mining rewards!",
    ru: "Каждый бокс даёт мгновенные награды в USDT или монетах!",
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

function normalizeBoxReward(entry: OpenedBoxEntry | undefined): BoxReward | null {
  if (entry === undefined || entry === null) return null;
  if (typeof entry === "number") {
    return { rewardType: "usdt", rewardUsd: entry, rewardCoins: 0 };
  }
  return entry;
}

export default function TasksPage({
  boxesAvailable,
  dailyBoxesOpened = 0,
  openedBoxes,
  onOpenBox,
  onResetBoxes,
  onGoToRefer,
  onNotify,
  onBack,
}: {
  boxesAvailable: number;
  dailyBoxesOpened?: number;
  openedBoxes: Record<string, OpenedBoxEntry>;
  onOpenBox: (boxId: string) => Promise<BoxReward | number | void> | void;
  onResetBoxes: () => void;
  onGoToRefer: () => void;
  onNotify?: (msg: string) => void;
  onBack: () => void;
}) {
  const { tr } = useLang();
  const [isOpening, setIsOpening] = useState(false);
  const [limitBannerShown, setLimitBannerShown] = useState(false);
  const [sparks, setSparks] = useState<VectorSpark[]>([]);
  const timersRef = useRef<number[]>([]);
  const lottieContainerRef = useRef<HTMLDivElement | null>(null);
  const lottieAnimRef = useRef<AnimationItem | null>(null);

  useEffect(() => {
    if (!lottieContainerRef.current) return;
    const anim = lottie.loadAnimation({
      container: lottieContainerRef.current,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: giftAnimationData,
    });
    lottieAnimRef.current = anim;
    return () => {
      lottieAnimRef.current = null;
      anim.destroy();
    };
  }, []);

  useEffect(() => {
    lottieAnimRef.current?.setSpeed(isOpening ? 2.2 : 1);
  }, [isOpening]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const boxReward = normalizeBoxReward(openedBoxes["main-box"]);
  const isOpened = boxReward !== null;
  const isDailyLimitReached = limitBannerShown || dailyBoxesOpened >= 10;

  const handleOpen = () => {
    if (isOpening || isOpened) return;
    if (isDailyLimitReached) {
      setLimitBannerShown(true);
      return;
    }
    if (boxesAvailable <= 0) {
      onNotify?.("No gift boxes left! Refer a friend to get +1 box.");
      return;
    }
    setIsOpening(true);
    triggerPhoneVibration([40, 35, 65], "impact");

    const openTimer = window.setTimeout(async () => {
      try {
        await onOpenBox("main-box");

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

        setSparks(burst);
        triggerPhoneVibration([65, 45, 110], "success");

        const clearTimer = window.setTimeout(() => {
          setSparks([]);
        }, 1100);
        timersRef.current.push(clearTimer);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to open Gift Box";
        if (msg.includes("Daily Limit")) {
          setLimitBannerShown(true);
        } else {
          onNotify?.(msg);
        }
      } finally {
        setIsOpening(false);
      }
    }, 680);

    timersRef.current.push(openTimer);
  };

  const handleReset = () => {
    if (isDailyLimitReached) {
      setLimitBannerShown(true);
      return;
    }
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

      {/* Full-color top banner shown ONLY after reaching the 10/day gift box limit */}
      {isDailyLimitReached && (
        <div
          role="status"
          className="rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-2.5 text-center shadow-[0_8px_22px_rgba(245,158,11,0.42)]"
        >
          <p className="text-xs font-black uppercase tracking-wide text-white">
            {tr("Daily Gift 10 Open Limit", "Дневной лимит: 10 открытий")}
          </p>
        </div>
      )}

      {/* Centered Hero Lottie Gift Box (no glow underneath) */}
      <div className="relative flex flex-col items-center justify-center pt-1">
        <div className="relative flex h-56 w-56 items-center justify-center">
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

          {/* Clickable Lottie Gift Animation */}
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
            <div
              ref={lottieContainerRef}
              className="h-full w-full select-none drop-shadow-[0_18px_28px_rgba(0,0,0,0.6)]"
            />
          </button>

          {/* Clean iOS Frosted Glass Reward Box */}
          {isOpened && boxReward !== null && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center animate-[gift-reward-pop_0.45s_cubic-bezier(0.34,1.56,0.64,1)_both]">
              <div className="flex min-w-[210px] flex-col items-center gap-2 rounded-[28px] bg-white/15 px-7 py-6 text-center shadow-[0_24px_48px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
                  {tr("Reward Claimed", "Награда получена")}
                </span>
                {boxReward.rewardType === "coins" ? (
                  <span className="tabular-nums text-[32px] font-bold leading-none tracking-tight text-amber-300">
                    +{boxReward.rewardCoins} {tr("Coins", "Монет")}
                  </span>
                ) : (
                  <span className="tabular-nums text-[32px] font-bold leading-none tracking-tight text-white">
                    +{formatUsdt(boxReward.rewardUsd)} USDT
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <p className="mt-2 text-center text-xs font-semibold tracking-wide text-white/85">
          {isOpened && boxReward
            ? boxReward.rewardType === "coins"
              ? `${tr("Added", "Зачислено")} +${boxReward.rewardCoins} ${tr("Coins to boost your mining", "монет для ускорения майнинга")}`
              : `${tr("Added", "Зачислено")} +${formatUsdt(boxReward.rewardUsd)} USDT ${tr("to your balance", "на ваш баланс")}`
            : isOpening
            ? tr("Opening...", "Открываем...")
            : tr("Tap Open to win USDT & Coins", "Нажмите Открыть, чтобы выиграть USDT и монеты")}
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
