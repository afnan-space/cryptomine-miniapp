import { useEffect, useRef } from "react";
import lottie from "lottie-web";
import errorLottie from "../assets/multi-account-error.json";
import { openTelegramLink } from "../telegram/useTelegram";

const SUPPORT_BOT_HANDLE = "@ZORQAN_SUPPORT_BOT";
const SUPPORT_BOT_LINK = "https://t.me/ZORQAN_SUPPORT_BOT";

/**
 * Full-screen white gate shown when multiple accounts are detected on the same device or IP.
 * Displays the Lottie animation on top, Russian warning message in the middle,
 * and Support ID box + button at the bottom.
 */
export default function MultiAccountGate({ telegramId }: { telegramId?: string }) {
  const lottieRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!lottieRef.current) return;
    const anim = lottie.loadAnimation({
      container: lottieRef.current,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: errorLottie,
    });
    return () => anim.destroy();
  }, []);

  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-between bg-white px-6 py-8 text-slate-900 select-none">
      <div className="flex w-full max-w-[360px] flex-1 flex-col items-center justify-center text-center">
        {/* Top Lottie 404 / Error Animation */}
        <div ref={lottieRef} className="h-56 w-56 shrink-0" aria-hidden />

        {/* Middle Russian Warning Text */}
        <h1 className="mt-2 text-[22px] font-extrabold tracking-tight text-[#0f172a]">
          Обнаружен мультиаккаунт
        </h1>

        <p className="mt-2.5 max-w-[310px] text-[14px] font-medium leading-relaxed text-slate-600">
          Обнаружено использование нескольких аккаунтов с одного устройства или IP-адреса.
          Пожалуйста, свяжитесь со службой поддержки.
        </p>

        {/* Bottom Support ID Box */}
        <div className="mt-6 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                ID поддержки
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-[#0f172a]">
                {SUPPORT_BOT_HANDLE}
              </p>
            </div>
            <span className="rounded-full bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-600">
              Multi-Account
            </span>
          </div>
          {telegramId && (
            <p className="mt-2 border-t border-slate-200/80 pt-2 font-mono text-[11px] font-semibold text-slate-500">
              Ваш ID: {telegramId}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => openTelegramLink(SUPPORT_BOT_LINK)}
          className="mt-4 flex w-full items-center justify-center rounded-full bg-gradient-to-r from-[#2f8bff] to-[#1468e8] py-3.5 px-6 text-[14px] font-bold text-white shadow-[0_10px_24px_rgba(29,123,245,0.28)] transition-transform duration-150 hover:brightness-105 active:scale-[0.98] cursor-pointer"
        >
          Написать в поддержку ({SUPPORT_BOT_HANDLE})
        </button>
      </div>

      <p className="pt-4 text-xs font-medium text-slate-400">{SUPPORT_BOT_HANDLE}</p>
    </div>
  );
}
