"use client";

import { useState } from "react";

import { Button, useToast } from "@galaxy-farm/ui";
import type { LotLink, SaleLot } from "@galaxy-farm/module-cattle";

import type { Mutations } from "@/lib/local/mutations";

/**
 * How many of the sale's pictures and videos we hold our own copy of (Eli,
 * 2026-12-20: "so they don't disappear when the sale ends"). Pictures are
 * saved from here; videos are downloaded by the crawl box, and this finds
 * the copies once they have arrived.
 */

type Saving = { done: number; total: number } | undefined;

async function ask(
  lot: SaleLot,
  link: LotLink,
): Promise<{ state: string; key?: string; error?: string }> {
  try {
    const response = await fetch("/api/storage/save-link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lotId: lot.id, url: link.url, kind: link.kind }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      state?: string;
      key?: string;
      error?: string;
    };
    if (!response.ok) return { state: "failed", error: body.error };
    return { state: body.state ?? "failed", ...(body.key ? { key: body.key } : {}) };
  } catch {
    return { state: "offline" };
  }
}

export function SavedCopies({
  lots,
  lotApi,
}: {
  readonly lots: readonly SaleLot[];
  readonly lotApi: Mutations<SaleLot>;
}) {
  const { show } = useToast();
  const [saving, setSaving] = useState<Saving>();

  const links = lots.flatMap((lot) =>
    lot.links.filter((l) => l.kind !== "page").map((link) => ({ lot, link })),
  );
  if (links.length === 0) return null;
  const videos = links.filter((entry) => entry.link.kind === "video");
  const pictures = links.filter((entry) => entry.link.kind === "photo");
  const saved = (entries: typeof links) =>
    entries.filter((entry) => entry.link.savedKey !== undefined).length;
  const todo = links.filter((entry) => entry.link.savedKey === undefined);

  async function run() {
    const queue = todo.slice(0, 200);
    setSaving({ done: 0, total: queue.length });
    let gained = 0;
    let waiting = 0;
    let failed = 0;
    for (const [index, entry] of queue.entries()) {
      const answer = await ask(entry.lot, entry.link);
      if (answer.state === "saved" && answer.key !== undefined) {
        // Re-read the lot's current links: another save may have changed them.
        const current = lots.find((l) => l.id === entry.lot.id) ?? entry.lot;
        const next = current.links.map((l) =>
          l.url === entry.link.url ? { ...l, savedKey: answer.key } : l,
        );
        const result = await lotApi.update(entry.lot.id, { links: next });
        if (result.ok) gained += 1;
      } else if (answer.state === "waiting") waiting += 1;
      else if (answer.state === "offline") {
        show({
          message: "You look to be offline. Saving copies needs a connection.",
          tone: "danger",
        });
        break;
      } else failed += 1;
      setSaving({ done: index + 1, total: queue.length });
    }
    setSaving(undefined);
    show({
      message: `Saved ${gained} copies${waiting === 0 ? "" : `. ${waiting} videos are still being copied`}${failed === 0 ? "" : `. ${failed} could not be copied`}`,
      tone: gained > 0 || waiting > 0 ? "success" : "danger",
    });
  }

  const percent = Math.round((saved(links) / links.length) * 100);
  return (
    <section
      aria-label="Saved copies"
      className="flex flex-col gap-2 rounded border border-edge bg-panel p-density"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold text-ink">Saved copies</h2>
        <span className="text-sm text-muted">
          {saved(videos)} of {videos.length} videos, {saved(pictures)} of {pictures.length} photos
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Saved copies"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 rounded bg-canvas"
      >
        <div className="h-2 rounded bg-action" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-sm text-muted">
        Saved ones play from our storage, so they stay after the sale page is taken down.
      </p>
      <Button
        busy={saving !== undefined}
        disabled={todo.length === 0}
        why="Everything is saved"
        onClick={() => void run()}
      >
        {saving === undefined
          ? `Save the other ${todo.length}`
          : `Saving ${saving.done} of ${saving.total}`}
      </Button>
    </section>
  );
}
