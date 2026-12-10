"use client";

import { useState } from "react";

/**
 * A list read on the server, kept through a read that failed.
 *
 * A server-drawn screen is handed its rows again on every refresh, and a
 * refresh that could not reach the database hands it none. Swapping five
 * people for an apology loses what was on screen a second ago, so the last
 * value that loaded is kept and shown until a read works again.
 *
 * `value` must keep its identity between renders (a prop, not a literal built
 * in the caller), or this would set state on every pass.
 */
export function useLastGood<T>(value: T, failed: boolean): T {
  const [good, setGood] = useState<{ readonly value: T }>();
  if (!failed && good?.value !== value) setGood({ value });
  return failed && good !== undefined ? good.value : value;
}
