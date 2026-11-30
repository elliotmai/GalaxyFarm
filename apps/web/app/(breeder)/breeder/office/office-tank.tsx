"use client";

import { useId, useMemo, useState } from "react";

import { tankName } from "@galaxy-farm/module-cattle";

import type { TankLine } from "@/lib/office-store";

/**
 * The tank, as the office reads it: what has run out first, then each tank
 * (Gold, ABS, Willis) folded shut until somebody opens it, and a box to find
 * a bull or an owner without opening anything. Eighty-odd canes is too many
 * to scroll on a tablet.
 */

const NO_TANK = "No tank written down";

function Line({ line }: { readonly line: TankLine }) {
  return (
    <li className="flex items-center justify-between gap-3 px-density py-3">
      <span className="flex min-w-0 flex-col">
        <span className="text-density font-semibold text-ink">{line.sireName}</span>
        <span className="text-sm text-muted">
          {[line.owner ?? "Ours", line.where].filter(Boolean).join(", ")}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span
          className={`font-heading text-3xl font-semibold tabular-nums ${
            line.low ? "text-danger" : "text-ink"
          }`}
        >
          {line.strawsOnHand}
        </span>
        {line.low ? (
          <span className="text-sm font-semibold text-danger">
            {line.strawsOnHand === 0 ? "Out" : "Running low"}
          </span>
        ) : null}
      </span>
    </li>
  );
}

const LIST = "flex flex-col divide-y divide-rule rounded-density border-2 border-rule bg-panel";

export function OfficeTank({
  tank,
  straws,
  unavailable,
}: {
  readonly tank: readonly TankLine[];
  readonly straws: number;
  readonly unavailable: boolean;
}) {
  const [query, setQuery] = useState("");
  const findId = useId();

  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return undefined;
    return tank.filter((line) => {
      const text = `${line.sireName} ${line.owner ?? "ours znt"} ${line.where ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [query, tank]);

  const low = tank.filter((line) => line.low);
  const tanks = useMemo(() => {
    const byTank = new Map<string, TankLine[]>();
    for (const line of tank) {
      const name = line.tank ?? NO_TANK;
      byTank.set(name, [...(byTank.get(name) ?? []), line]);
    }
    return [...byTank.entries()]
      .map(([name, lines]) => ({
        name,
        lines: [...lines].sort(
          (a, b) =>
            Number(a.owner !== undefined) - Number(b.owner !== undefined) ||
            (a.owner ?? "").localeCompare(b.owner ?? "") ||
            a.sireName.localeCompare(b.sireName),
        ),
        straws: lines.reduce((total, line) => total + line.strawsOnHand, 0),
      }))
      .sort(
        (a, b) =>
          Number(a.name === NO_TANK) - Number(b.name === NO_TANK) || a.name.localeCompare(b.name),
      );
  }, [tank]);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="office-tank">
      <h2 id="office-tank" className="text-ink">
        Tank
      </h2>
      {unavailable ? (
        <p className="text-density text-danger">The tank could not be read just now.</p>
      ) : tank.length === 0 ? (
        <p className="text-density text-muted">No straws on file.</p>
      ) : (
        <>
          <p className="text-density text-muted">
            <span className="font-semibold tabular-nums text-ink">{straws}</span> straws in all
          </p>

          <div className="flex flex-col gap-1">
            <label htmlFor={findId} className="text-density font-semibold text-ink">
              Find a bull or an owner
            </label>
            <input
              id={findId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Jagger, or Butch"
              className="min-h-target w-full rounded-density border-2 border-edge bg-panel px-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            />
          </div>

          {found !== undefined ? (
            found.length === 0 ? (
              <p className="text-density text-muted">
                Nothing in the tank matches that. Try part of the name.
              </p>
            ) : (
              <ul className={LIST} aria-label="Found in the tank">
                {found.map((line) => (
                  <Line key={line.id} line={line} />
                ))}
              </ul>
            )
          ) : (
            <>
              {low.length === 0 ? null : (
                <div className="flex flex-col gap-2">
                  <h3 className="text-density font-semibold text-danger">To order</h3>
                  <ul className={LIST}>
                    {low.map((line) => (
                      <Line key={line.id} line={line} />
                    ))}
                  </ul>
                </div>
              )}
              {tanks.map((group) => (
                <details
                  key={group.name}
                  className="group rounded-density border-2 border-rule bg-panel"
                >
                  <summary className="flex min-h-target cursor-pointer items-center justify-between gap-3 px-density py-3 text-density font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action">
                    <span>{group.name === NO_TANK ? NO_TANK : tankName(group.name)}</span>
                    <span className="text-muted">
                      <span className="tabular-nums">{group.straws}</span>{" "}
                      {group.straws === 1 ? "straw" : "straws"},{" "}
                      <span className="tabular-nums">{group.lines.length}</span>{" "}
                      {group.lines.length === 1 ? "cane" : "canes"}
                    </span>
                  </summary>
                  <ul className="flex flex-col divide-y divide-rule border-t-2 border-rule">
                    {group.lines.map((line) => (
                      <Line key={line.id} line={line} />
                    ))}
                  </ul>
                </details>
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
