import { memo, useEffect, useRef } from "react";

/**
 * Hardware-composited looping <video> hardened for Telegram iOS/Android WebView:
 * - Never swaps `src` mid-playback (avoids range-reset stalls and double downloads).
 * - Supports primary MP4 (H.264) + WebM fallback via <source> elements.
 * - Auto-pauses when off-tab (`active={false}`) and auto-resumes on return,
 *   visibility change, stalled/pause events, or first user touch if blocked.
 */
function AutoVideoInner({
  src,
  fallbackSrc,
  className,
  poster,
  active = true,
  onReady,
}: {
  src: string;
  fallbackSrc?: string;
  className?: string;
  poster?: string;
  active?: boolean;
  onReady?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;

    let cancelled = false;
    const tryPlay = () => {
      if (cancelled || !ref.current || !active) return;
      if (document.visibilityState === "hidden") return;
      const v = ref.current;
      if (v.ended) {
        try {
          v.currentTime = 0;
        } catch {
          // ignore seek errors before metadata loads
        }
      }
      if (v.paused) {
        const p = v.play();
        if (p) p.catch(() => undefined);
      }
    };

    if (!active) {
      if (!video.paused) video.pause();
      return () => {
        cancelled = true;
      };
    }

    tryPlay();
    const watchdog = window.setInterval(tryPlay, 2000);
    const onVis = () => {
      if (document.visibilityState === "visible") tryPlay();
    };
    const onResumeEvent = () => tryPlay();

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onResumeEvent);
    window.addEventListener("focus", onResumeEvent);
    window.addEventListener("pointerdown", onResumeEvent, { passive: true, once: true });

    return () => {
      cancelled = true;
      window.clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onResumeEvent);
      window.removeEventListener("focus", onResumeEvent);
      window.removeEventListener("pointerdown", onResumeEvent);
    };
  }, [src, fallbackSrc, active]);

  const handleResume = () => {
    const video = ref.current;
    if (!video || !active || document.visibilityState === "hidden") return;
    if (video.ended) {
      try {
        video.currentTime = 0;
      } catch {
        // ignore
      }
    }
    if (video.paused) video.play().catch(() => undefined);
  };

  return (
    <video
      ref={ref}
      poster={poster}
      onPlaying={onReady}
      onCanPlay={onReady}
      onLoadedData={onReady}
      onPause={handleResume}
      onEnded={handleResume}
      onStalled={handleResume}
      onWaiting={handleResume}
      style={{ transform: "translateZ(0)", backfaceVisibility: "hidden" }}
      className={`will-change-transform ${className || ""}`}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden
    >
      <source src={src} type={src.endsWith(".mp4") ? "video/mp4" : "video/webm"} />
      {fallbackSrc && (
        <source
          src={fallbackSrc}
          type={fallbackSrc.endsWith(".mp4") ? "video/mp4" : "video/webm"}
        />
      )}
    </video>
  );
}

const AutoVideo = memo(AutoVideoInner);
export default AutoVideo;
