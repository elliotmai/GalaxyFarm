"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SEGMENT_TRACK_CLASS, segmentClass } from "@galaxy-farm/ui";

import { saveView } from "@/app/(admin)/admin/settings/_components/view-actions";
import type { ViewSetting as View } from "@/lib/view-setting";

const CHOICES: readonly { readonly value: View; readonly label: string }[] = [
  { value: "full", label: "Full" },
  { value: "simple", label: "Simple" },
];

/**
 * Simple or Full, for whoever is signed in, on every device they use (design
 * requirements 2026-12-10, question 1). Simple opens the breeding, the feed on
 * the shelf and the house list in place of Today; the rest of the app is
 * still one tap behind it.
 */
export function ViewSetting({ initial }: { readonly initial: View }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  function choose(next: View) {
    if (next === view) return;
    const before = view;
    setView(next);
    setFailed(false);
    start(async () => {
      const result = await saveView(next).catch(() => ({ ok: false }));
      if (result.ok) {
        router.refresh();
        return;
      }
      setView(before);
      setFailed(true);
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-density border border-rule bg-panel px-density py-3">
      <div className="flex flex-col">
        <span id="view-setting-label" className="text-density font-semibold text-ink">
          View
        </span>
        <span className="text-sm text-muted">
          {view === "simple"
            ? "Today opens on breeding, feed on hand and the house list. On every device you sign in on."
            : "Today opens on the whole farm. On every device you sign in on."}
        </span>
        {failed ? (
          <span role="alert" className="text-sm text-danger">
            That did not save. Check the signal and choose again.
          </span>
        ) : null}
      </div>
      <div
        role="radiogroup"
        aria-labelledby="view-setting-label"
        aria-busy={pending}
        className={SEGMENT_TRACK_CLASS}
      >
        {CHOICES.map((choice) => {
          const on = view === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => choose(choice.value)}
              className={segmentClass(on)}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
