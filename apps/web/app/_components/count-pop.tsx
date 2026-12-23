"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A number that gives a small pop when it changes, so a tick on the list is
 * seen in the count without looking for it. Not on first draw, and still for
 * anyone who asked for less motion.
 */
export function CountPop({
  value,
  className = "",
  children,
}: {
  readonly value: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    const node = ref.current;
    if (node === null || typeof node.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    node.animate(
      [
        { transform: "scale(1)" },
        { transform: "scale(1.22)", offset: 0.4 },
        { transform: "scale(1)" },
      ],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [value]);
  return (
    <span ref={ref} className={`inline-block ${className}`}>
      {children}
    </span>
  );
}
