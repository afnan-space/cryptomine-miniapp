import { useEffect, useRef, useState } from "react";
import { IconCheck, IconChevronRight } from "../components/icons";
import { verifyChannelsApi, type ChannelItem } from "../config/api";
import { useLang } from "../i18n/LanguageContext";
import { openTelegramLink } from "../telegram/useTelegram";

const DEFAULT_CHANNELS: ChannelItem[] = [
  {
    id: "ch1",
    title: "10$ Promotion",
    url: "https://t.me/AirdropIdentifyOfficial",
    handle: "@AirdropIdentifyOfficial",
    joined: false,
  },
  {
    id: "ch2",
    title: "10$ Promotion",
    url: "https://t.me/The_Royal_Crypto",
    handle: "@The_Royal_Crypto",
    joined: false,
  },
];

interface ChannelJoinGateProps {
  telegramId: string;
  channels: ChannelItem[];
  onChannelsUpdate: (channels: ChannelItem[]) => void;
  onVerified: () => void;
}

export default function ChannelJoinGate({
  telegramId,
  channels,
  onChannelsUpdate,
  onVerified,
}: ChannelJoinGateProps) {
  const { tr } = useLang();
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const list = channels.length > 0 ? channels : DEFAULT_CHANNELS;
  const initialUnjoinedIdsRef = useRef<Set<string> | null>(null);
  if (initialUnjoinedIdsRef.current === null) {
    initialUnjoinedIdsRef.current = new Set(
      list.filter((ch) => !ch.joined).map((ch) => ch.id),
    );
  }

  const unjoinedNow = list.filter((ch) => !ch.joined);
  const visibleChannels =
    unjoinedNow.length > 0
      ? unjoinedNow
      : list.filter((ch) => initialUnjoinedIdsRef.current?.has(ch.id));
  const displayChannels = visibleChannels.length > 0 ? visibleChannels : list;
  const isSingleChannel = displayChannels.length === 1;

  useEffect(() => {
    const refreshSilently = () => {
      if (document.visibilityState === "hidden") return;
      verifyChannelsApi(telegramId)
        .then((res) => {
          if (res.channels?.length) {
            onChannelsUpdate(res.channels);
          }
          if (res.verified) {
            setErrorMsg(null);
          }
        })
        .catch(() => {});
    };

    document.addEventListener("visibilitychange", refreshSilently);
    window.addEventListener("focus", refreshSilently);
    return () => {
      document.removeEventListener("visibilitychange", refreshSilently);
      window.removeEventListener("focus", refreshSilently);
    };
  }, [telegramId, onChannelsUpdate]);

  const handleVerify = async () => {
    if (verifying) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const res = await verifyChannelsApi(telegramId);
      if (res.channels?.length) {
        onChannelsUpdate(res.channels);
      }
      if (res.verified) {
        onVerified();
        return;
      }
      const remainingCount = res.channels ? res.channels.filter((c) => !c.joined).length : displayChannels.length;
      setErrorMsg(
        remainingCount === 1
          ? tr(
              "Please join the channel first, then tap Verify.",
              "Пожалуйста, сначала подпишитесь на канал, затем нажмите Проверить.",
            )
          : tr(
              "Please join both channels first, then tap Verify.",
              "Пожалуйста, сначала подпишитесь на оба канала, затем нажмите Проверить.",
            ),
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr("Verification failed. Please try again.", "Ошибка проверки. Попробуйте снова."),
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-gradient-to-b from-[#080d1e] via-[#0c142c] to-[#060913] px-5 py-8 text-slate-100 select-none">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-sky-500/18 blur-3xl" />
        <div className="absolute bottom-10 right-0 h-56 w-56 rounded-full bg-amber-400/12 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-[30px] border border-white/14 bg-[#0e1528]/92 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl">
        <div className="flex flex-col items-center text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-amber-300">
            10$ Promotion
          </span>
          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-white">
            {isSingleChannel
              ? tr("Join Official Channel", "Подпишитесь на канал")
              : tr("Join Official Channels", "Подпишитесь на каналы")}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300/85">
            {isSingleChannel
              ? tr(
                  "Join the channel below and click Verify to unlock your mining dashboard.",
                  "Подпишитесь на канал ниже и нажмите «Проверить», чтобы открыть панель майнинга.",
                )
              : tr(
                  "Join both channels below and click Verify to unlock your mining dashboard.",
                  "Подпишитесь на оба канала ниже и нажмите «Проверить», чтобы открыть панель майнинга.",
                )}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          {displayChannels.map((ch, idx) => (
            <button
              key={ch.id || idx}
              type="button"
              onClick={() => openTelegramLink(ch.url)}
              className={`group flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] cursor-pointer ${
                ch.joined
                  ? "border-emerald-400/40 bg-emerald-500/12"
                  : "border-white/12 bg-[#131b31] hover:border-sky-400/40 hover:bg-[#17223d]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-md ${
                    ch.joined
                      ? "bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950"
                      : "bg-gradient-to-br from-[#38bdf8] to-[#1d6ef5] text-white"
                  }`}
                >
                  {ch.joined ? (
                    <IconCheck className="h-5 w-5" strokeWidth={3} />
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-5 w-5"
                      aria-hidden
                    >
                      <path d="M21.9 4.6 18.7 19.6c-.2 1-.9 1.3-1.8.8l-5-3.7-2.4 2.3c-.3.3-.5.5-1.1.5l.4-5.1 9.2-8.3c.4-.3-.1-.5-.6-.2L6 13.1l-4.9-1.5c-1.1-.3-1.1-1.1.2-1.6L20.5 2.7c.9-.3 1.7.2 1.4 1.9Z" />
                    </svg>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-white">
                    {ch.title || "10$ Promotion"}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-400">
                    {ch.handle}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                  ch.joined
                    ? "bg-emerald-400/20 text-emerald-300"
                    : "bg-gradient-to-b from-[#3b96ff] to-[#1468e8] text-white shadow-[0_4px_12px_rgba(29,123,245,0.3)]"
                }`}
              >
                {ch.joined ? tr("Joined", "Подписан") : tr("Join", "Перейти")}
                {!ch.joined && <IconChevronRight className="h-3.5 w-3.5" />}
              </span>
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2.5 text-center text-xs font-semibold text-rose-300">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={verifying}
          onClick={handleVerify}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 py-3.5 text-sm font-extrabold tracking-wide text-slate-950 shadow-[0_8px_22px_rgba(251,191,36,0.3)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
        >
          {verifying ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-950 border-t-transparent" />
              <span>{tr("Verifying...", "Проверка...")}</span>
            </>
          ) : (
            <span>{tr("Verify", "Проверить")}</span>
          )}
        </button>
      </div>
    </div>
  );
}
