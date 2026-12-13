"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Button, EmptyState, PageBody, PageHeader } from "@galaxy-farm/ui";
import { isUlid, type Ulid } from "@galaxy-farm/core";

import { PrintSheet, useMadeAt } from "@/app/_components/print-sheet";
import { useSyncStatus } from "@/app/_components/sync-provider";

import { blankSheet, ourHerd, OURS, type BlankSheet } from "./sheet";
import { useGroup } from "./use-group";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * His breeding sheet, blank, to print (AI-R17, spec decision 96).
 *
 * One sheet for each owner in the group, and one for the farm's own cows in
 * it, each on a page of its own: the
 * group's details on top and a row per cow for what was done to her, with the
 * bull last. What the app already knows is printed (her tag, her color, the
 * bull planned for her, the steps her owner does at home) and the rest is
 * left for a pencil. The screen is the preview: what is here is what prints.
 */
export function SheetScreen({ propertyId, actorId }: { propertyId: Ulid; actorId: Ulid }) {
  const params = useSearchParams();
  const groupParam = params.get("group") ?? "";
  const ownerParam = params.get("owner") ?? "";
  const api = useGroup(propertyId, actorId, isUlid(groupParam) ? groupParam : undefined);
  const madeAt = useMadeAt();
  const { lastSyncedAt } = useSyncStatus();
  // A group named in the address and not on this device prints nothing. The
  // hook falls back to the running group, which would put another group's
  // cows on paper under a sheet somebody asked for by id.
  const named = groupParam !== "";
  const group = named && api.group?.id !== groupParam ? undefined : api.group;

  const name = (ownerId: Ulid) => api.contacts.find((contact) => contact.id === ownerId)?.name;
  const drops = api.drops
    .filter((drop) => ownerParam === "" || drop.id === ownerParam)
    .sort((a, b) => (name(a.ownerId) ?? "").localeCompare(name(b.ownerId) ?? ""));
  const withOurs =
    group !== undefined && group.animalIds.length > 0 && (ownerParam === "" || ownerParam === OURS);
  const sheets =
    group === undefined
      ? []
      : [
          // Ours first: it is the sheet he starts the round with.
          ...(withOurs
            ? [
                {
                  id: OURS,
                  sheet: blankSheet({
                    group,
                    drop: ourHerd(group),
                    owner: undefined,
                    animals: api.animals,
                    contacts: api.contacts,
                  }),
                },
              ]
            : []),
          ...drops.map((drop) => ({
            id: drop.id as string,
            sheet: blankSheet({
              group,
              drop,
              // A contact not on this device yet still gets a sheet, headed "Owner".
              owner: api.contacts.find((contact) => contact.id === drop.ownerId) ?? {
                name: "Owner",
                phones: [],
              },
              animals: api.animals,
              contacts: api.contacts,
            }),
          })),
        ];

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title={sheets.length === 1 ? "Breeding sheet" : "Breeding sheets"}
          subtitle={
            group === undefined
              ? undefined
              : sheets.length === 1
                ? `${group.name}, one page`
                : `${group.name}, ${sheets.length} sheets, a page each`
          }
          actions={
            sheets.length === 0 ? undefined : (
              <Button variant="primary" onClick={() => window.print()}>
                Print
              </Button>
            )
          }
        />
        <div>
          <Link
            href="/admin/cattle/group#group"
            className="-my-3 inline-flex min-h-target items-center py-3 text-sm font-semibold text-action underline underline-offset-2"
          >
            Back to the group
          </Link>
        </div>

        {api.loading ? (
          <RecordsWait />
        ) : group === undefined ? (
          named ? (
            <EmptyState
              title="That breeding group is not on this device"
              detail="It may not have synced here yet. Open Breeding groups and print from the group's own page."
            />
          ) : (
            <EmptyState
              title="No breeding group to print for"
              detail="Start a group and add its owners first. Each owner then has a sheet here."
            />
          )
        ) : sheets.length === 0 ? (
          <EmptyState
            title={
              ownerParam === "" ? "No owners in this group yet" : "That owner is not in this group"
            }
            detail="Add the owner under Owners and cattle, then print their sheet from their card."
          />
        ) : (
          <div className="flex flex-col gap-density">
            {sheets.map(({ id, sheet }) => (
              <PrintSheet
                key={id}
                title={sheet.owner}
                subtitle={sheet.group}
                facts={sheet.facts}
                madeAt={madeAt}
                syncedAt={lastSyncedAt}
              >
                <SheetTable sheet={sheet} />
              </PrintSheet>
            ))}
          </div>
        )}
      </div>
    </PageBody>
  );
}

const CELL = "border border-edge px-2 py-1 align-top";

/** A row per cow, a column per thing done to her. Empty cells are for a pencil. */
export function SheetTable({ sheet }: { readonly sheet: BlankSheet }) {
  return (
    <>
      {/* Wider than a phone: the preview scrolls sideways, the paper does not. */}
      <div data-print-part="scroll" className="overflow-x-auto">
        <table data-print-part="rows" className="w-full min-w-[52rem] border-collapse text-left">
          <colgroup>
            {/* What is left over goes to Notes, the widest box he writes in. */}
            <col className="w-[24%]" />
            {sheet.steps.map((step) => (
              <col key={step.key} className="w-[7.5%]" />
            ))}
            <col className="w-[8.5%]" />
            <col className="w-[10.5%]" />
            <col className="w-[12%]" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={CELL}>
                Cow
              </th>
              {sheet.steps.map((step) => (
                <th key={step.key} scope="col" className={CELL}>
                  {step.label}
                  <span className="block text-sm font-normal text-muted">{step.day}</span>
                </th>
              ))}
              <th scope="col" className={CELL}>
                Heat seen
              </th>
              <th scope="col" className={CELL}>
                Bred
                <span className="block text-sm font-normal text-muted">day and time</span>
              </th>
              <th scope="col" className={CELL}>
                Bull
              </th>
              <th scope="col" className={CELL}>
                Notes
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row) => (
              <tr key={row.id} className="h-10">
                {row.cow === undefined ? (
                  <td className={CELL} />
                ) : (
                  <th scope="row" className={CELL}>
                    <span data-print-part="cow" className="font-heading text-xl font-semibold">
                      {row.cow}
                    </span>
                    {/* On her line, not under it: a row is one line high, so a dozen fit a page. */}
                    {row.detail === undefined ? null : (
                      <>
                        {" "}
                        <span data-print-part="detail" className="text-sm font-normal text-muted">
                          {row.detail}
                        </span>
                      </>
                    )}
                  </th>
                )}
                {sheet.steps.map((step) => (
                  <td key={step.key} className={CELL}>
                    {/* On the blank rows too: a cow written in by hand is the same owner's. */}
                    {step.atHome ? <span className="text-sm text-muted">at home</span> : null}
                  </td>
                ))}
                <td className={CELL} />
                <td className={CELL} />
                <td className={CELL}>
                  {row.planned === undefined ? null : (
                    <span className="text-sm text-muted">Plan: {row.planned}</span>
                  )}
                </td>
                <td className={CELL} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheet.note === undefined ? null : (
        <p className="whitespace-pre-wrap text-density text-ink">
          <span className="font-semibold">Note: </span>
          {sheet.note}
        </p>
      )}
    </>
  );
}
