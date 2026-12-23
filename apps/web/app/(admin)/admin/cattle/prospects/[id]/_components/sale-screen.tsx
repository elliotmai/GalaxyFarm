"use client";

import { useState } from "react";
import { Heart, Question, Star, X } from "@phosphor-icons/react/dist/ssr";

import { Button, EmptyState, PageBody, PageHeader, TextInput, useHashTab } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  cattleSaleSchema,
  lotOrder,
  matchesFilter,
  matchesSearch,
  neighbor,
  priceByRating,
  saleLotSchema,
  saleTotals,
  type CattleSale,
  type LotFilter,
  type SaleLot,
} from "@galaxy-farm/module-cattle";

import { RecordsWait } from "@/app/_components/records-wait";
import { LotSheet } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/lot-sheet";
import { PriceEntry } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/price-entry";
import { RegistrationsSheet } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/registrations-sheet";
import { SavedCopies } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/saved-copies";
import { ToolsSheet } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/tools-sheet";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * One sale: the lots to go through, three passes, and the price list after
 * (Eli, 2026-12-20). The list is the whole screen: big rows, filter chips a
 * thumb can reach, a search that takes a lot number, and the two things done
 * most, Enter prices and Tools, in the header.
 */

const FILTERS: readonly { id: LotFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "shortlist", label: "My picks" },
  { id: "like", label: "Like" },
  { id: "maybe", label: "Maybe" },
  { id: "unseen", label: "Not looked at" },
  { id: "pass", label: "Pass" },
  { id: "unpriced", label: "No result yet" },
];
const FILTER_IDS = FILTERS.map((entry) => entry.id);

/** Whole dollars: a lot made $9,500, and cents on a list only add noise. */
const money = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;

export function SaleScreen({
  saleId,
  propertyId,
  actorId,
}: {
  readonly saleId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: sales, loading } = useRecords<CattleSale>("cattleSales", query);
  const { records: everyLot, loading: lotsLoading } = useRecords<SaleLot>("saleLots", query);
  const saleApi = useMutations<CattleSale>(
    "cattleSales",
    "cattleSales",
    cattleSaleSchema,
    propertyId,
    actorId,
  );
  const lotApi = useMutations<SaleLot>("saleLots", "saleLots", saleLotSchema, propertyId, actorId);

  const [filter, setFilter] = useHashTab<LotFilter>("show", FILTER_IDS, "all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<Ulid | undefined>();
  const [jump, setJump] = useState("");
  const [jumpMiss, setJumpMiss] = useState<string | undefined>();
  // In the address, so a finished background job's toast can open the sale on
  // its panel, and Back closes the panel.
  const [panelId, selectPanel] = useHashTab<"none" | "prices" | "tools" | "registrations">(
    "panel",
    ["none", "prices", "tools", "registrations"],
    "none",
  );
  const panel = panelId === "none" ? undefined : panelId;
  const setPanel = (next: "prices" | "tools" | "registrations" | undefined) =>
    selectPanel(next ?? "none");

  const sale = sales.find((entry) => entry.id === saleId);
  if (loading || lotsLoading)
    return (
      <PageBody>
        <RecordsWait label="Loading the sale" />
      </PageBody>
    );
  if (sale === undefined) {
    return (
      <PageBody>
        <EmptyState
          title="That sale is not on this device"
          detail="It may have been deleted. Check Trash in Settings."
        />
      </PageBody>
    );
  }

  const lots = everyLot.filter((lot) => lot.saleId === sale.id).sort(lotOrder);
  const shown = lots.filter((lot) => matchesFilter(lot, filter) && matchesSearch(lot, search));
  const totals = saleTotals(lots);
  const opened = lots.find((lot) => lot.id === openId);
  const count = (id: LotFilter) => lots.filter((lot) => matchesFilter(lot, id)).length;

  async function change(lot: SaleLot, patch: Partial<SaleLot>): Promise<string | undefined> {
    const result = await lotApi.update(lot.id, patch);
    if (result.ok) return undefined;
    return result.error.kind === "validation"
      ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
      : "Could not save that";
  }

  const subtitle = [
    sale.saleDate?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    `${totals.lots} lots`,
    `${totals.liked} liked`,
    totals.resulted === 0 ? undefined : `${totals.resulted} with a result`,
    totals.medianCents === undefined ? undefined : `median ${money(totals.medianCents)}`,
    totals.bought === 0 ? undefined : `bought ${totals.bought} for ${money(totals.spentCents)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const byRating = priceByRating(lots);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Sale prospects"
          title={sale.name}
          subtitle={subtitle}
          actions={
            <>
              <Button
                variant="primary"
                onClick={() => setPanel("prices")}
                disabled={lots.length === 0}
                why="Load the lots first"
              >
                Enter prices
              </Button>
              <Button onClick={() => setPanel("tools")}>Tools</Button>
            </>
          }
        />

        {lots.length === 0 ? (
          <EmptyState
            title="No lots yet"
            detail="Open Tools to read the sale page, load a CSV, or add lots by hand."
            action={
              <Button variant="primary" onClick={() => setPanel("tools")}>
                Open Tools
              </Button>
            }
          />
        ) : (
          <>
            {/* Cattle do not go through the ring in lot order (Eli, 2026-12-22):
                type the number you just heard and the lot opens. */}
            <form
              role="search"
              aria-label="Go to a lot"
              className="flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const wanted = jump
                  .trim()
                  .toLowerCase()
                  .replace(/^0+(?=\d)/, "");
                if (wanted === "") return;
                const lot = lots.find(
                  (entry) => entry.lotNumber.toLowerCase().replace(/^0+(?=\d)/, "") === wanted,
                );
                if (lot === undefined) {
                  setJumpMiss(jump.trim());
                  return;
                }
                setJumpMiss(undefined);
                setJump("");
                setOpenId(lot.id);
              }}
            >
              <TextInput
                className="flex-1"
                label="Go to lot"
                inputMode="numeric"
                enterKeyHint="go"
                placeholder="Lot number"
                autoComplete="off"
                value={jump}
                onChange={(event) => {
                  setJump(event.target.value);
                  setJumpMiss(undefined);
                }}
                {...(jumpMiss === undefined ? {} : { error: `No lot ${jumpMiss} in this sale` })}
              />
              <Button
                type="submit"
                variant="primary"
                disabled={jump.trim() === ""}
                why="Type a lot number"
              >
                Go
              </Button>
            </form>
            <SavedCopies sale={sale} lots={lots} />
            <div
              role="group"
              aria-label="Show"
              className="-mx-1 flex items-center gap-1 overflow-x-auto px-1"
            >
              {FILTERS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={filter === entry.id}
                  onClick={() => setFilter(entry.id)}
                  className={[
                    "inline-flex min-h-11 shrink-0 items-center gap-1.5 border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                    filter === entry.id
                      ? "border-action bg-action/15 text-ink"
                      : "border-edge bg-panel text-ink hover:bg-raised",
                  ].join(" ")}
                >
                  {entry.label}
                  <span className="gf-numeric text-xs opacity-80">{count(entry.id)}</span>
                </button>
              ))}
            </div>
            <TextInput
              label="Find a lot"
              hideLabel
              type="search"
              placeholder="Lot number, name, tag, sire…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {shown.length === 0 ? (
              <EmptyState
                title="Nothing here"
                detail="No lot matches. Try All, or clear the search."
              />
            ) : (
              <ul
                aria-label="Lots"
                className="flex flex-col divide-y divide-edge border border-edge bg-panel"
              >
                {shown.map((lot) => (
                  <li key={lot.id}>
                    <LotRow lot={lot} onOpen={() => setOpenId(lot.id)} />
                  </li>
                ))}
              </ul>
            )}

            {byRating.length === 0 ? null : (
              <section
                aria-label="What each rating cost"
                className="border border-edge bg-panel px-density py-3"
              >
                <h2 className="font-semibold text-ink">What your ratings cost</h2>
                <ul className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink">
                  {byRating.map((row) => (
                    <li key={row.rating}>
                      <span className="gf-numeric font-semibold">{row.rating}/5</span> averaged{" "}
                      <span className="gf-numeric">{money(row.averageCents)}</span>{" "}
                      <span className="text-muted">({row.count})</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {opened === undefined ? null : (
        <LotSheet
          lot={opened}
          propertyId={propertyId}
          actorId={actorId}
          onChange={(patch) => change(opened, patch)}
          onPrevious={(() => {
            const id = neighbor(shown, opened.id, -1);
            return id === undefined ? undefined : () => setOpenId(id);
          })()}
          onNext={(() => {
            const id = neighbor(shown, opened.id, 1);
            return id === undefined ? undefined : () => setOpenId(id);
          })()}
          onClose={() => setOpenId(undefined)}
        />
      )}
      {panel === "prices" ? (
        <PriceEntry lots={lots} onSave={change} onClose={() => setPanel(undefined)} />
      ) : null}
      {panel === "tools" ? (
        <ToolsSheet
          sale={sale}
          lots={lots}
          saleApi={saleApi}
          lotApi={lotApi}
          onClose={() => setPanel(undefined)}
          onRegistrations={() => setPanel("registrations")}
          onDeleted={() => {
            setPanel(undefined);
            window.location.assign("/admin/cattle/prospects");
          }}
        />
      ) : null}
      {panel === "registrations" ? (
        <RegistrationsSheet
          saleId={sale.id}
          saleName={sale.name}
          lots={lots}
          propertyId={propertyId}
          lotApi={lotApi}
          onClose={() => setPanel(undefined)}
        />
      ) : null}
    </PageBody>
  );
}

function LotRow({ lot, onOpen }: { readonly lot: SaleLot; readonly onOpen: () => void }) {
  const VerdictIcon =
    lot.verdict === "like"
      ? Heart
      : lot.verdict === "maybe"
        ? Question
        : lot.verdict === "pass"
          ? X
          : undefined;
  const line = [lot.breed, lot.sex, lot.color, lot.bredStatus].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[64px] w-full items-center gap-3 px-density py-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
    >
      <span className="gf-numeric w-12 shrink-0 text-xl font-semibold text-ink">
        {lot.lotNumber}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={`truncate font-semibold ${lot.verdict === "pass" ? "text-muted line-through" : "text-ink"}`}
        >
          {lot.name}
        </span>
        <span className="truncate text-sm text-muted">{line === "" ? "—" : line}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-sm">
        {lot.soldPrice === undefined ? (
          lot.result === "no_sale" ? (
            <span className="text-muted">No sale</span>
          ) : null
        ) : (
          <span className="gf-numeric font-semibold text-ink">{money(lot.soldPrice.cents)}</span>
        )}
        <span className="flex items-center gap-1.5 text-ink">
          {lot.rating === undefined ? null : (
            <span className="inline-flex items-center gap-0.5">
              <Star size={14} weight="fill" aria-hidden />
              <span className="gf-numeric">{lot.rating}</span>
            </span>
          )}
          {VerdictIcon === undefined ? null : (
            <VerdictIcon
              size={18}
              weight={lot.verdict === "like" ? "fill" : "regular"}
              aria-label={lot.verdict}
            />
          )}
          {lot.bought ? <span className="font-semibold text-ok">Bought</span> : null}
        </span>
      </span>
    </button>
  );
}
