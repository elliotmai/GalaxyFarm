"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/**
 * Whether this component is running in the browser after its first render.
 *
 * `false` on the server and during hydration, `true` once React has mounted
 * the component on the device. `useSyncExternalStore` is the React-blessed way
 * to read a value that differs between the server snapshot and the client, and
 * it makes React discard the server snapshot on the client for us.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(subscribeToNothing, clientSnapshot, serverSnapshot);
}

function subscribeToNothing(): () => void {
  return () => undefined;
}

function clientSnapshot(): boolean {
  return true;
}

function serverSnapshot(): boolean {
  return false;
}

/**
 * Draws its children only once this device has mounted.
 *
 * For a whole screen whose text comes from the device's clock or zone. The
 * server sends nothing for the screen and the browser draws it on its first
 * client render, so there is no server markup to disagree with. Use it on the
 * root of such a screen, not around a single date: anything the screen derives
 * from "now" is then safe without each part being checked on its own.
 */
export function AfterMount({
  children,
  fallback = null,
}: {
  readonly children: ReactNode;
  readonly fallback?: ReactNode;
}) {
  const mounted = useMounted();
  return mounted ? children : fallback;
}
