"use client";

import { BREEDING_DAYS, STEP_DAYS, groupDay } from "@galaxy-farm/module-cattle";

import type { GroupRow } from "@/lib/office-store";

/**
 * The season's groups, drawn the way he draws them on the board: CIDR in,
 * Lutalyse, and the AI days. A group that is over is crossed off.
 */

function md(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function OfficeGroups({ groups }: { readonly groups: readonly GroupRow[] }) {
  if (groups.length === 0) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="office-groups">
      <h2 id="office-groups" className="text-ink">
        Groups
      </h2>
      <table className="w-full border-collapse rounded-density border-2 border-rule bg-panel text-left">
        <thead>
          <tr className="border-b-2 border-rule">
            <th scope="col" className="px-3 py-2 text-density font-semibold text-ink">
              CIDR in
            </th>
            <th scope="col" className="px-3 py-2 text-density font-semibold text-ink">
              Lut
            </th>
            <th scope="col" className="px-3 py-2 text-density font-semibold text-ink">
              AI
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const cidr = groupDay(group, STEP_DAYS.cidr_in);
            const lut = groupDay(group, STEP_DAYS.lutalyse);
            const from = groupDay(group, BREEDING_DAYS.from);
            const to = groupDay(group, BREEDING_DAYS.to);
            const over = to.getTime() < today.getTime();
            return (
              <tr
                key={group.id}
                className={`border-b border-rule last:border-b-0 font-heading text-2xl tabular-nums ${
                  over ? "text-muted line-through" : "text-ink"
                }`}
                aria-label={`${group.name}${over ? ", over" : ""}`}
              >
                <td className="px-3 py-2">{md(cidr)}</td>
                <td className="px-3 py-2">{md(lut)}</td>
                <td className="px-3 py-2">
                  {md(from)} to {md(to)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
