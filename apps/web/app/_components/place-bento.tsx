import { MapPin } from "@phosphor-icons/react/dist/ssr";

import type { BentoRow } from "@/lib/place-bento";

/**
 * The farm map as a bento (see `placeBento`): every place a tile, north at
 * the top, her place filled in with its name.
 *
 * A picture, not controls. The link around it says where it goes and what it
 * shows, so the tiles are hidden from a screen reader rather than read out
 * one by one. Grass is green, everything with a fence or a roof is plain,
 * and the other places carry their names where the tile has room for them.
 */
export function PlaceBento({
  rows,
  className,
}: {
  readonly rows: readonly BentoRow[];
  readonly className?: string;
}) {
  return (
    <div
      aria-hidden
      data-place-bento
      className={["flex flex-col gap-1", className ?? ""].filter(Boolean).join(" ")}
      // About three lines of text a row, so a name always fits.
      style={{ height: `${Math.max(9, rows.length * 3)}rem` }}
    >
      {rows.map((row) => (
        <div
          key={row.tiles[0]?.id}
          className="flex min-h-0 gap-1"
          style={{ flexGrow: row.weight, flexBasis: 0 }}
        >
          {row.tiles.map((tile) => (
            <div
              key={tile.id}
              data-bento-tile={tile.id}
              data-here={tile.here ? "" : undefined}
              className={[
                "@container flex items-end overflow-hidden rounded-[4px] px-1.5 py-1 text-xs",
                tile.here
                  ? "min-w-max bg-action font-semibold text-action-ink"
                  : tile.type === "pasture" || tile.type === "garden_area"
                    ? "min-w-0 bg-ok-tint text-muted"
                    : "min-w-0 bg-raised text-muted",
              ].join(" ")}
              style={{ flexGrow: tile.weight, flexBasis: 0 }}
            >
              {tile.here ? (
                <span className="flex items-center gap-1">
                  <MapPin aria-hidden size={14} weight="fill" className="shrink-0" />
                  {tile.name}
                </span>
              ) : (
                // A name only where the tile can take it: "Pe…" helps nobody.
                <span className="hidden truncate @min-[3.5rem]:block">{tile.name}</span>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
