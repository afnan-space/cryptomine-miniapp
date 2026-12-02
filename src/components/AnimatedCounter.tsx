import { useEffect, useRef, useState } from "react";

/**
 * High-performance 60fps number counter animation that smoothly rolls
 * numbers from the previous displayed value to target value with easeOutCubic.
 */
export function AnimatedCounter({
  value,
  duration = 550,
  decimals = 0,
}: {
  value: number;
  duration?: number;
  decimals?: number;
}) {
  const [displayValue, setDisplayValue] = useState(value);
  const currentRef = useRef(value);
  const initializedRef = useRef(false);

  useEffect(() => {
    const startValue = initializedRef.current ? currentRef.current : 0;
    initializedRef.current = true;
    const endValue = value;
    const factor = Math.pow(10, decimals);

    if (Math.abs(endValue - startValue) < 1 / (factor * 10)) {
      currentRef.current = endValue;
      setDisplayValue(endValue);
      return;
    }

    let startTimestamp: number | null = null;
    let frameId: number;

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / duration, 1);
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const current =
        Math.round((startValue + (endValue - startValue) * easeOut) * factor) / factor;
      currentRef.current = current;
      setDisplayValue(current);

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration, decimals]);

  return (
    <>
      {displayValue.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </>
  );
}
