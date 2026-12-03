import { useEffect, useRef, useState } from "react";
import lottie from "lottie-web";
import QRCode from "qrcode";
import mobileOnlyLottie from "../assets/mobile-only.json";
import { REFERRAL_CONFIG } from "../config/referral";

const BOT_USERNAME = REFERRAL_CONFIG.botUsername;
const BOT_LINK = `https://t.me/${BOT_USERNAME}`;

/**
 * Gate screen shown when the Mini App is opened in a regular web browser,
 * Telegram Web, or Telegram Desktop. Allows entry only on Telegram Mobile (Android/iOS).
 */
export default function MobileOnlyGate() {
  const lottieRef = useRef<HTMLDivElement | null>(null);
  const [qrUrl, setQrUrl] = useState<string>("");

  useEffect(() => {
    if (!lottieRef.current) return;
    const anim = lottie.loadAnimation({
      container: lottieRef.current,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: mobileOnlyLottie,
    });
    return () => anim.destroy();
  }, []);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(BOT_LINK, {
      width: 300,
      margin: 1,
      color: { dark: "#111827", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-between bg-white px-6 py-8 text-slate-900 select-none">
      <div className="flex w-full max-w-[360px] flex-1 flex-col items-center justify-center text-center">
        {/* 404 Lottie Animation */}
        <div className="flex h-52 w-full max-w-[330px] items-center justify-center overflow-hidden">
          <div ref={lottieRef} className="h-72 w-72 shrink-0 scale-[1.22]" aria-hidden />
        </div>

        <h1 className="mt-1 text-[23px] font-extrabold tracking-tight text-[#0f172a]">
          Mobile Telegram Only
        </h1>

        <p className="mt-2 max-w-[295px] text-[14px] leading-snug text-slate-500">
          Please open <span className="font-bold text-slate-700">ZORQAN</span> inside Telegram on
          your <span className="font-bold text-slate-700">Android</span> or{" "}
          <span className="font-bold text-slate-700">iOS</span> phone.
        </p>

        {/* QR Code */}
        <div className="mt-5 flex h-44 w-44 items-center justify-center rounded-xl bg-white p-1">
          {qrUrl && (
            <img
              src={qrUrl}
              alt={`QR code to open @${BOT_USERNAME}`}
              className="h-full w-full object-contain"
            />
          )}
        </div>

        {/* Scan caption */}
        <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#5b5ce6]">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            aria-hidden
          >
            <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
            <path d="M10.5 18.5h3" />
          </svg>
          <span>Scan to Open on Phone</span>
        </div>

        {/* Open on Mobile CTA */}
        <a
          href={BOT_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex w-full items-center justify-center rounded-full bg-gradient-to-r from-[#7c3aed] via-[#7b4dff] to-[#6366f1] py-3.5 px-6 text-[14px] font-bold text-white shadow-[0_10px_24px_rgba(124,58,237,0.32)] transition-transform duration-150 hover:brightness-105 active:scale-[0.98]"
        >
          Open @{BOT_USERNAME} on Mobile
        </a>
      </div>

      <p className="pt-4 text-xs font-medium text-slate-400">@{BOT_USERNAME}</p>
    </div>
  );
}
