"use client";

import { Button } from "@galaxy-farm/ui";
import type { SaleLot } from "@galaxy-farm/module-cattle";

import { useSaleJobs } from "@/app/(admin)/_components/sale-jobs";

/**
 * How many of the sale's pictures and videos we hold our own copy of (Eli,
 * 2026-12-20: "so they don't disappear when the sale ends"). Pictures are
 * saved from here; videos are downloaded by the crawl box, and this finds
 * the copies once they have arrived.
 */

export function SavedCopies({
  sale,
  lots,
}: {
  readonly sale: { readonly id: string; readonly name: string };
  readonly lots: readonly SaleLot[];
}) {
  const jobs = useSaleJobs();
  const saving = jobs.saving(sale.id);

  const links = lots.flatMap((lot) =>
    lot.links.filter((l) => l.kind !== "page").map((link) => ({ lot, link })),
  );
  if (links.length === 0) return null;
  const videos = links.filter((entry) => entry.link.kind === "video");
  const pictures = links.filter((entry) => entry.link.kind === "photo");
  const saved = (entries: typeof links) =>
    entries.filter((entry) => entry.link.savedKey !== undefined).length;
  const todo = links.filter((entry) => entry.link.savedKey === undefined);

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
        onClick={() => jobs.saveCopies(sale, lots)}
      >
        {saving === undefined
          ? `Save the other ${todo.length}`
          : `Saving ${saving.done} of ${saving.total}`}
      </Button>
    </section>
  );
}
