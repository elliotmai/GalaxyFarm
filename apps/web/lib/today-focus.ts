"use client";

import { useEffect, useState } from "react";

/**
 * What Today leads with, on this device (Eli, 2026-12-01: household members
 * use the app for different things and should see their own first).
 *
 * - `farm`: chores and feeding first; the breeding group and the office board
 *   follow, folded.
 * - `business`: the breeding group and the office board first, then chores.
 * - `both`: the group under what needs you, chores, then the board.
 *
 * Chosen, not learned: a screen that rearranges itself by what was tapped last
 * week is a screen nobody can find their way around. Per device in
 * localStorage, like Appearance, so each person's phone keeps its own.
 */

export const TODAY_FOCUSES = ["both", "farm", "business"] as const;
export type TodayFocus = (typeof TODAY_FOCUSES)[number];

const KEY = "gf-today-focus";

function read(): TodayFocus {
  try {
    const stored = window.localStorage.getItem(KEY);
    return (TODAY_FOCUSES as readonly (string | null)[]).includes(stored)
      ? (stored as TodayFocus)
      : "both";
  } catch {
    return "both";
  }
}

/**
 * `immediate`: start from the stored choice rather than "both" and correct it
 * in an effect. Only for a screen that is drawn after mount (Today), where the
 * first paint is the one that must already be right; a screen that server-renders
 * would hydrate against "both" and mismatch.
 */
export function useTodayFocus(
  options: { readonly immediate?: boolean } = {},
): [TodayFocus, (focus: TodayFocus) => void] {
  const [focus, setFocus] = useState<TodayFocus>(() => (options.immediate ? read() : "both"));
  useEffect(() => {
    setFocus(read());
    const follow = () => setFocus(read());
    window.addEventListener(KEY, follow);
    window.addEventListener("storage", follow);
    return () => {
      window.removeEventListener(KEY, follow);
      window.removeEventListener("storage", follow);
    };
  }, []);
  return [
    focus,
    (next) => {
      try {
        window.localStorage.setItem(KEY, next);
        window.dispatchEvent(new Event(KEY));
      } catch {
        // Blocked storage: Today keeps its usual order.
      }
      setFocus(next);
    },
  ];
}
