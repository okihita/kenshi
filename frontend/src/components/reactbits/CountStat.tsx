"use client";

import { useEffect, useState } from "react";
import CountUp from "./CountUp";

/**
 * React Bits <CountUp> for small, non-financial counters (rows, drafts,
 * documents, agent result tiles). Counts up once on mount and settles on the
 * exact integer by wall clock even when requestAnimationFrame is throttled
 * (headless browsers, screenshots) or motion is reduced.
 */
export default function CountStat({
  value,
  className,
  duration = 0.6,
}: {
  value: number;
  className?: string;
  duration?: number;
}) {
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setSettled(true), reduce ? 0 : duration * 1000 + 150);
    return () => window.clearTimeout(timer);
  }, [duration, value]);

  if (settled || value === 0) {
    return <span className={className}>{value.toLocaleString("id-ID")}</span>;
  }

  return (
    <CountUp
      to={value}
      duration={duration}
      trigger="load"
      easing="easeOut"
      className={className}
    />
  );
}
