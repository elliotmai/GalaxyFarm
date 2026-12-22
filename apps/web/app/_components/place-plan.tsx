import { boundsOf, centroid, fitViewport, pathData, project } from "@galaxy-farm/ui";
import { isGroupingType, type Ulid, type Zone } from "@galaxy-farm/core";

import { isDrawn } from "@/lib/today-jobs";

/**
 * A plan of the place: every pasture, pen, barn and coop that has an outline,
 * drawn to scale, with a red mark on the ones that have something late.
 *
 * Not the map editor. That one moves stock and redraws fences; this one is a
 * picture to glance at, so it has no handles and no chips. Today draws it
 * small with only the red marks. Places draws it large, with a head count on
 * every place, and a place can be picked. A place's own page draws it small
 * again with that one place filled in, to show where it is.
 */

/** The drawing's own width. The picture scales to whatever box it is put in. */
const WIDTH = 320;
const HEIGHT = 120;

/** The least room a place needs on the drawing to carry its name over its count. */
const NAME_ROOM = { perLetter: 5.2, height: 30 };

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const overlaps = (left: Box, right: Box) =>
  left.x < right.x + right.w &&
  right.x < left.x + left.w &&
  left.y < right.y + right.h &&
  right.y < left.y + left.h;

const chipWidth = (count: number) => Math.max(18, 10 + String(count).length * 6.5);

/** A count that wants writing on the plan, at the middle of its place. */
export interface CountWanted {
  readonly id: Ulid;
  readonly name: string;
  readonly at: { readonly x: number; readonly y: number };
  readonly count: number;
  readonly late: boolean;
  /** The place is big enough on the drawing to carry its name over its count. */
  readonly roomy: boolean;
}

/** A count as written: where its chip sits, and whether the name goes over it. */
export interface CountLabel extends CountWanted {
  readonly y: number;
  readonly named: boolean;
}

/**
 * Which counts get written, and where. Small pens crowd each other, so the
 * places with somebody in them (or something late) go first and are always
 * written. After those, a 0 or a name is left off when it would land on
 * something already written: the list under the plan still says "Empty".
 */
export function countLabels(wanted: readonly CountWanted[]): CountLabel[] {
  const taken: Box[] = [];
  const free = (box: Box) => !taken.some((other) => overlaps(box, other));
  const matters = (want: CountWanted) => Number(want.count > 0 || want.late);
  const written: CountLabel[] = [];
  for (const want of [...wanted].sort(
    (left, right) => matters(right) - matters(left) || right.count - left.count,
  )) {
    const wide = chipWidth(want.count);
    const chip = (y: number): Box => ({
      x: want.at.x - wide / 2 - 1,
      y: y - 9,
      w: wide + 2,
      h: 18,
    });
    const nameWide = want.name.length * NAME_ROOM.perLetter;
    const name: Box = { x: want.at.x - nameWide / 2, y: want.at.y - 15, w: nameWide, h: 10 };
    const low = chip(want.at.y + 6);
    if (want.roomy && free(name) && free(low)) {
      taken.push(name, low);
      written.push({ ...want, y: want.at.y + 6, named: true });
      continue;
    }
    const middle = chip(want.at.y);
    if (matters(want) === 0 && !free(middle)) continue;
    taken.push(middle);
    written.push({ ...want, y: want.at.y, named: false });
  }
  return written;
}

/**
 * The drawing's geometry, so a layer over the plan (the live herd) lines up
 * with it to the pixel: the same places, the same fit, the same width.
 */
export function planView(zones: readonly Zone[], height = HEIGHT) {
  const drawn = zones.filter(isDrawn);
  const bounds = boundsOf(drawn.flatMap((zone) => zone.boundary ?? []));
  if (bounds === undefined) return undefined;
  const view = fitViewport(bounds, { width: WIDTH, height }, 10);
  return {
    width: WIDTH,
    height,
    shapes: drawn.map((zone) => ({
      id: zone.id,
      type: zone.type,
      corners: (zone.boundary ?? []).map((point) => project(point, view)),
    })),
  };
}

export function hasPlan(zones: readonly Zone[]): boolean {
  return zones.some(isDrawn);
}

export function PlacePlan({
  zones,
  marks,
  counts,
  picked,
  onPick,
  describe,
  label,
  height = HEIGHT,
  className = "",
}: {
  readonly zones: readonly Zone[];
  /** How many late jobs are at each zone. A zone not named is drawn plain. */
  readonly marks?: ReadonlyMap<Ulid, number> | undefined;
  /** The head count to write on each place. Without it, only the late marks are written. */
  readonly counts?: ReadonlyMap<Ulid, number> | undefined;
  /** The place to fill in. */
  readonly picked?: Ulid | undefined;
  /** Makes each place a button. */
  readonly onPick?: ((id: Ulid) => void) | undefined;
  /** What a place's button is called: "East pasture, 2 head, 1 job late". */
  readonly describe?: ((zone: Zone) => string) | undefined;
  /** What the picture says to somebody who cannot see it. */
  readonly label: string;
  /** The drawing's height, against a width of 320. */
  readonly height?: number;
  readonly className?: string;
}) {
  const drawn = zones
    .filter(isDrawn)
    // Barns and areas first, so the pens inside them draw over the top.
    .sort((left, right) => Number(isGroupingType(right.type)) - Number(isGroupingType(left.type)));
  const bounds = boundsOf(drawn.flatMap((zone) => zone.boundary ?? []));
  if (bounds === undefined) return null;

  const view = fitViewport(bounds, { width: WIDTH, height }, 10);

  const labels =
    counts === undefined
      ? []
      : countLabels(
          drawn.flatMap((zone) => {
            const count = counts.get(zone.id);
            const middle = centroid(zone.boundary ?? []);
            if (count === undefined || middle === undefined) return [];
            const corners = (zone.boundary ?? []).map((point) => project(point, view));
            const across = corners.map((corner) => corner.x);
            const down = corners.map((corner) => corner.y);
            return [
              {
                id: zone.id,
                name: zone.name,
                at: project(middle, view),
                count,
                late: (marks?.get(zone.id) ?? 0) > 0,
                roomy:
                  Math.max(...down) - Math.min(...down) >= NAME_ROOM.height &&
                  Math.max(...across) - Math.min(...across) >=
                    zone.name.length * NAME_ROOM.perLetter,
              },
            ];
          }),
        );

  return (
    <svg
      // With places to pick it is a group of buttons, not one picture.
      role={onPick === undefined ? "img" : "group"}
      aria-label={label}
      viewBox={`0 0 ${WIDTH} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
    >
      {drawn.map((zone) => {
        const late = (marks?.get(zone.id) ?? 0) > 0;
        const isPicked = picked === zone.id;
        const outline = (
          <path
            data-zone={zone.id}
            data-late={late ? "" : undefined}
            data-picked={isPicked ? "" : undefined}
            d={pathData(zone.boundary ?? [], view)}
            fill={
              isPicked ? "var(--gf-info-tint)" : late ? "var(--gf-heat-tint)" : "var(--gf-raised)"
            }
            stroke={isPicked ? "var(--gf-action)" : late ? "var(--gf-danger)" : "var(--gf-border)"}
            strokeWidth={isPicked ? 2.5 : late ? 1.5 : 1}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        );
        if (onPick === undefined) return <g key={zone.id}>{outline}</g>;
        return (
          <g
            key={zone.id}
            role="button"
            tabIndex={0}
            aria-label={describe?.(zone) ?? zone.name}
            aria-pressed={isPicked}
            onClick={() => onPick(zone.id)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              onPick(zone.id);
            }}
            className="cursor-pointer outline-none [&:focus-visible>path]:stroke-[var(--gf-action)] [&:focus-visible>path]:[stroke-width:3]"
          >
            {outline}
          </g>
        );
      })}
      {counts !== undefined
        ? null
        : drawn.map((zone) => {
            // The small plan: a red dot with how many jobs are late.
            const late = marks?.get(zone.id) ?? 0;
            const middle = centroid(zone.boundary ?? []);
            if (late === 0 || middle === undefined) return null;
            const at = project(middle, view);
            return (
              <g key={zone.id} data-mark={zone.id}>
                <circle cx={at.x} cy={at.y} r={9} fill="var(--gf-danger)" />
                <text
                  x={at.x}
                  y={at.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  fontWeight={700}
                  fill="var(--gf-panel)"
                >
                  {late}
                </text>
              </g>
            );
          })}
      {labels.map(({ id, name, at, y, count, late, named }) => {
        const wide = chipWidth(count);
        return (
          // Drawn over the place's button, so it must not take the tap. The button says the count.
          <g key={id} data-count={id} pointerEvents="none" aria-hidden>
            {named ? (
              <text
                x={at.x}
                y={at.y - 10}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={9}
                fontWeight={600}
                fill="var(--gf-text)"
              >
                {name}
              </text>
            ) : null}
            <rect
              x={at.x - wide / 2}
              y={y - 8}
              width={wide}
              height={16}
              rx={4}
              fill={late ? "var(--gf-danger)" : "var(--gf-panel)"}
              stroke={late ? "var(--gf-danger)" : "var(--gf-border)"}
              strokeWidth={1}
            />
            <text
              x={at.x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={11}
              fontWeight={700}
              fill={late ? "var(--gf-panel)" : count === 0 ? "var(--gf-muted)" : "var(--gf-text)"}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {count}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
