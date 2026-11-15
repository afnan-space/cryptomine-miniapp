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
}: {
  src: string;
  className?: string;
  poster?: string;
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
    // if playback hasn't advanced shortly after play(), nudge it again
    const retry = setTimeout(() => {
      if (!cancelled && video.paused) tryPlay();
    }, 600);
    const retry2 = setTimeout(() => {
      if (!cancelled && video.paused) tryPlay();
    }, 1500);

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
