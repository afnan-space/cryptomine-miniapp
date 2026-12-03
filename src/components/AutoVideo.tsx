import { useEffect, useRef } from "react";

/**
 * <video> that reliably autoplays muted+looping (some WebViews ignore the
 * React `muted` prop, so it is also set imperatively on the element).
 * A short retry covers renderers that accept play() but stall on the
 * first frames (e.g. after heavy media churn in embedded webviews).
 */
export default function AutoVideo({
  src,
  className,
  poster,
  onReady,
}: {
  src: string;
  className?: string;
  poster?: string;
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
      const p = video.play();
      if (p) p.catch(() => undefined);
    };

    tryPlay();
    const retry = setTimeout(() => {
      if (!cancelled && video.paused) tryPlay();
    }, 500);
    const retry2 = setTimeout(() => {
      if (!cancelled && video.paused) tryPlay();
    }, 1400);

    return () => {
      cancelled = true;
      clearTimeout(retry);
      clearTimeout(retry2);
    };
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      onPlaying={onReady}
      onCanPlay={onReady}
      className={className}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden
    />
  );
}
