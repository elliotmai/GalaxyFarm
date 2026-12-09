import { useSyncExternalStore } from "react";

import type { Parent } from "@/app/(admin)/_components/nav-up";

/**
 * A page's own way up, for the pages whose parent the address cannot say.
 *
 * `parentOf` works from the address alone. A pet's address is `/admin/pets/<name>`
 * whatever the species, so only the page that has loaded the pet knows whether
 * it sits under Dogs, Cats or Reptiles. That page announces it here, and the
 * layout's Up link (`BackLink`) reads it for that one address.
 */

interface Override {
  readonly pathname: string;
  readonly parent: Parent;
}

let current: Override | undefined;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener); // crud-guard: allow-unconfirmed — a listener, not a record
  };
}

/** The way up for one address. Returns the call that clears it, for an effect. */
export function setUpOverride(pathname: string, parent: Parent): () => void {
  const next: Override = { pathname, parent };
  current = next;
  emit();
  return () => {
    if (current !== next) return;
    current = undefined;
    emit();
  };
}

/** The override set for this address, if any. */
export function upOverrideFor(pathname: string): Parent | undefined {
  return current?.pathname === pathname ? current.parent : undefined;
}

export function useUpOverride(pathname: string): Parent | undefined {
  return useSyncExternalStore(
    subscribe,
    () => upOverrideFor(pathname),
    () => undefined,
  );
}
