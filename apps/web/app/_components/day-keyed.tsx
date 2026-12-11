"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";

/**
 * Starts what is inside over when the day changes.
 *
 * A barn screen is left on for weeks, and its boards work out "today" once,
 * when they open. Without this a board opened on Monday is still on Monday on
 * Tuesday: yesterday's chores, and a due date counted from the wrong day.
 * Nothing is fetched: the boards read the device's own store again.
 */
export function DayKeyed({ children }: { readonly children: ReactNode }) {
  const [day, setDay] = useState(() => new Date().toDateString());

  useEffect(() => {
    const check = () => setDay(new Date().toDateString());
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  return <Fragment key={day}>{children}</Fragment>;
}
