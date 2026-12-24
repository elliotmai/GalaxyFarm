"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Pause, Play, Sun } from "@phosphor-icons/react/dist/ssr";

import type { Ulid } from "@galaxy-farm/core";
import { HEAT_GOOD_FOR_MS, type HeatRecord } from "@galaxy-farm/module-cattle";

import { LiveHerd } from "@/app/_components/live-herd";
import { planView } from "@/app/_components/place-plan";
import { useRecords } from "@/lib/local/use-records";

import type { Places } from "./use-places";

/** What the plan needs of the places: Today reads less than the Places tab does. */
export type LivePlaces = Pick<Places, "zones" | "residents" | "animalById" | "now">;

const clock = (hour: number) => {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60) % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * The plan with the herd on it, a ring on every cow with a heat sighted in the
 * last day, and a scrubber for the light: slide to see the place at dusk or
 * first light, or play the day through. Moving it changes only the picture; it
 * never changes a record. Off, the light is the device's own clock.
 */
export function LivePlan({
  propertyId,
  places,
  height,
  focus,
  children,
}: {
  readonly propertyId: Ulid;
  readonly places: LivePlaces;
  readonly height: number;
  /** The place picked: the plan eases in to it, and back out when it is put down. */
  readonly focus?: Ulid | undefined;
  /** The plan itself, drawn under the herd. */
  readonly children: ReactNode;
}) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: heats } = useRecords<HeatRecord>("heatRecords", query);
  const inHeat = useMemo(
    () =>
      new Set(
        heats
          .filter((heat) => places.now.getTime() - heat.observedAt.getTime() <= HEAT_GOOD_FOR_MS)
          .map((heat) => heat.animalId as string),
      ),
    [heats, places.now],
  );

  const real = places.now.getHours() + places.now.getMinutes() / 60;
  const [hour, setHour] = useState<number | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const tick = setInterval(
      () => setHour((at) => ((at ?? real) + 0.25 >= 24 ? 0 : (at ?? real) + 0.25)),
      120,
    );
    return () => clearInterval(tick);
  }, [playing, real]);

  const shown = hour ?? real;
  const zoom = useMemo(() => {
    const view = planView(places.zones, height);
    const shape = view?.shapes.find((one) => one.id === focus);
    if (view === undefined || shape === undefined) return undefined;
    const xs = shape.corners.map((c) => c.x);
    const ys = shape.corners.map((c) => c.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    const scale = Math.max(1, Math.min(2.6, (view.width * 0.7) / w, (view.height * 0.7) / h));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return {
      scale,
      x: ((view.width / 2 - cx * scale) / view.width) * 100,
      y: ((view.height / 2 - cy * scale) / view.height) * 100,
    };
  }, [places.zones, height, focus]);
  return (
    <>
      <div className="overflow-hidden">
        <div
          className="relative origin-top-left transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{
            transform:
              zoom === undefined
                ? "none"
                : `translate(${zoom.x}%, ${zoom.y}%) scale(${zoom.scale})`,
          }}
        >
          {children}
          <LiveHerd
            zones={places.zones}
            residents={places.residents}
            animalById={places.animalById}
            now={places.now}
            height={height}
            hour={shown}
            inHeat={inHeat}
          />
        </div>
      </div>
      <div className="flex min-h-11 items-center gap-3 border-t border-rule px-3 py-1.5 text-sm">
        <button
          type="button"
          onClick={() => setPlaying((on) => !on)}
          aria-pressed={playing}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-density px-2 font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          {playing ? (
            <Pause size={18} weight="fill" aria-hidden />
          ) : (
            <Play size={18} weight="fill" aria-hidden />
          )}
          {playing ? "Pause" : "Play day"}
        </button>
        <label className="flex min-w-0 flex-1 items-center gap-2 text-muted">
          <Sun size={16} aria-hidden className="shrink-0" />
          <span className="sr-only">Light on the plan</span>
          <input
            type="range"
            min={0}
            max={23.75}
            step={0.25}
            value={shown}
            onChange={(event) => {
              setPlaying(false);
              setHour(Number(event.target.value));
            }}
            className="h-11 min-w-0 flex-1 accent-[var(--gf-action)]"
          />
          <span className="w-16 shrink-0 text-right tabular-nums">{clock(shown)}</span>
        </label>
        {hour === undefined ? null : (
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setHour(undefined);
            }}
            className="inline-flex min-h-11 shrink-0 items-center rounded-density px-2 font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            Now
          </button>
        )}
      </div>
    </>
  );
}
