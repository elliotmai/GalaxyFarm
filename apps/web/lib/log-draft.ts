import { useCallback, useEffect, useState } from "react";

/**
 * Typed text in the ＋ Log forms, kept in sessionStorage until the entry is
 * saved or closed, so Back and a refresh do not lose it.
 */

const PREFIX = "gf:log-draft:";

/**
 * A string field that remembers what was typed. The stored value is read after
 * mount, so the server and the first client render draw the same `initial`.
 */
export function useLogDraft(key: string, initial: string): [string, (next: string) => void] {
  const name = PREFIX + key;
  const [value, setValue] = useState(initial);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(name);
      if (saved !== null) setValue(saved);
    } catch {
      // Storage blocked: the field works, it just starts empty.
    }
  }, [name]);

  const set = useCallback(
    (next: string) => {
      setValue(next);
      try {
        window.sessionStorage.setItem(name, next);
      } catch {
        // Storage blocked: nothing is kept, the typing still shows.
      }
    },
    [name],
  );

  return [value, set];
}

/** Forget every draft, once an entry is saved, closed, or a different kind is picked. */
export function forgetLogDrafts(): void {
  try {
    const storage = window.sessionStorage;
    const names: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const name = storage.key(index);
      if (name !== null && name.startsWith(PREFIX)) names.push(name);
    }
    for (const name of names) storage.removeItem(name);
  } catch {
    // Storage blocked: there is nothing to clear.
  }
}

/**
 * Start the Log's typed fields from what was said in Ask (look K6). Whatever
 * an earlier entry left behind goes first, so only these are waiting.
 */
export function seedLogDrafts(values: Readonly<Record<string, string>>): void {
  forgetLogDrafts();
  try {
    for (const [key, value] of Object.entries(values)) {
      window.sessionStorage.setItem(PREFIX + key, value);
    }
  } catch {
    // Storage blocked: the form opens empty and is filled in by hand.
  }
}
