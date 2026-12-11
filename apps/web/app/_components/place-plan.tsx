import { boundsOf, centroid, fitViewport, pathData, project } from "@galaxy-farm/ui";
import { isGroupingType, type Ulid, type Zone } from "@galaxy-farm/core";

import { isDrawn } from "@/lib/today-jobs";

/**
 * A small, read-only plan of the place: every pasture, pen, barn and coop that
 * has an outline, drawn to scale, with a red mark on the ones that have
 * something late.
 *
 * Not the map editor. That one moves stock and redraws fences; this one is a
 * picture to glance at, so it has no handles, no chips and no tiles under it.
 * The mark carries its count, so late is a number as well as a color.
 */

/** The drawing's own units. The picture scales to whatever box it is put in. */
const WIDTH = 320;
const HEIGHT = 120;

export function hasPlan(zones: readonly Zone[]): boolean {
  return zones.some(isDrawn);
}

export function PlacePlan({
  zones,
  marks,
  label,
  className = "",
}: {
  readonly zones: readonly Zone[];
  /** How many late jobs are at each zone. A zone not named is drawn plain. */
  readonly marks?: ReadonlyMap<Ulid, number> | undefined;
  /** What the picture says to somebody who cannot see it. */
  readonly label: string;
  readonly className?: string;
}) {
  const drawn = zones
    .filter(isDrawn)
    // Barns and areas first, so the pens inside them draw over the top.
    .sort((left, right) => Number(isGroupingType(right.type)) - Number(isGroupingType(left.type)));
  const bounds = boundsOf(drawn.flatMap((zone) => zone.boundary ?? []));
  if (bounds === undefined) return null;

  const view = fitViewport(bounds, { width: WIDTH, height: HEIGHT }, 10);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
    >
      {drawn.map((zone) => {
        const late = (marks?.get(zone.id) ?? 0) > 0;
        return (
          <path
            key={zone.id}
            data-zone={zone.id}
            data-late={late ? "" : undefined}
            d={pathData(zone.boundary ?? [], view)}
            fill={late ? "var(--gf-heat-tint)" : "var(--gf-raised)"}
            stroke={late ? "var(--gf-danger)" : "var(--gf-border)"}
            strokeWidth={late ? 1.5 : 1}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
      {drawn.map((zone) => {
        const count = marks?.get(zone.id) ?? 0;
        const middle = centroid(zone.boundary ?? []);
        if (count === 0 || middle === undefined) return null;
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
              {count}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
