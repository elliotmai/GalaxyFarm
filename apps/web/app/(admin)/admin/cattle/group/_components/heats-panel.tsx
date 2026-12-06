"use client";

import { ClipboardText } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";

import { Button, EmptyState, Pill, Section, TextInput, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  bredInGroup,
  carrying,
  groupCattle,
  needsBred,
  openHeat,
  tankLocation,
  type GroupFacts,
} from "@galaxy-farm/module-cattle";

import { BullPicker } from "@/app/(breeder)/breeder/_components/bull-picker";
import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";
import type { BreederStraw } from "@/lib/breeder-store";

import {
  cowLabel,
  formatTime,
  fromDateTimeInput,
  nowInput,
  ownerCowLabel,
  TAG_TILE,
  tagDetailIn,
} from "./format";
import { heatReport } from "./heat-report";
import type { BredChoice, GroupApi, HeatKind } from "./use-group";

/**
 * Heat checks: every cow in the group by tag. Tap her tag, then say what was
 * seen, or that she was bred. Cows bred this round, or carrying a calf from
 * before, are grayed out.
 */
export function HeatsPanel({ api, facts }: { api: GroupApi; facts: GroupFacts<Animal> }) {
  const { show } = useToast();
  const [picked, setPicked] = useState<Ulid | undefined>(undefined);
  // Whether the bull picker is open for the picked cow. Only the picker's
  // Breed button marks her bred, the same as on the breeder's page.
  const [choosing, setChoosing] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  // The text, shown to select by hand when the browser would not copy it.
  const [unsent, setUnsent] = useState<string | undefined>(undefined);

  const now = new Date();
  const herd = groupCattle(facts);
  const { inHeat, watch } = needsBred(facts, now);
  const cow = herd.find((candidate) => candidate.id === picked);
  // The picker's rows: the straws in our tank, as the breeder's page lists them.
  const tank: BreederStraw[] = api.tank.map((straw) => ({
    id: straw.id,
    sireName: straw.sireName,
    strawsOnHand: straw.strawsOnHand,
    where: tankLocation(straw),
    ...(straw.ownerContactId === undefined ? {} : { ownerId: straw.ownerContactId }),
  }));
  // Ours first, then each owner's: in the pen they stand in their owner's
  // bunch, and two owners can both have a cow tagged 12.
  const herdByOwner = [
    { key: "ours", label: "Ours", cows: herd.filter((c) => c.ownership !== "client") },
    ...[...new Set(herd.filter((c) => c.ownership === "client").map((c) => c.ownerId))].map(
      (ownerId) => ({
        key: ownerId ?? "unknown",
        label: api.contacts.find((contact) => contact.id === ownerId)?.name ?? "Owner not recorded",
        cows: herd.filter((c) => c.ownership === "client" && c.ownerId === ownerId),
      }),
    ),
  ]
    .map((band) => ({
      ...band,
      cows: band.cows.filter((c) =>
        matchesTag(c, query, band.key === "ours" ? "ours" : band.label),
      ),
    }))
    .filter((band) => band.cows.length > 0);
  const shown = herdByOwner.reduce((sum, band) => sum + band.cows.length, 0);

  const at = () => fromDateTimeInput(when) ?? new Date();

  /** The heats as a text for Dad, who breeds them and won't open the app. */
  async function copyHeats() {
    const text = heatReport(facts, api.contacts, new Date());
    if (text === undefined) return;
    try {
      await navigator.clipboard.writeText(text);
      setUnsent(undefined);
      show({ message: "Heats copied. Paste them into a text to Dad.", tone: "success" });
    } catch {
      setUnsent(text);
      show({ message: "Could not copy. Select the text below instead.", tone: "warning" });
    }
  }

  async function heat(kind: HeatKind) {
    if (cow === undefined) return;
    setBusy(true);
    const result = await api.logHeat(cow.id, at(), kind);
    setBusy(false);
    if (!result.ok) {
      show({ message: `Could not log ${ownerCowLabel(cow, api.contacts)}'s heat`, tone: "danger" });
      return;
    }
    show({
      message: `${ownerCowLabel(cow, api.contacts)}: ${kind === "standing" ? "standing heat" : "heat patch"} logged`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoHeat(result.value.id) },
    });
    setPicked(undefined);
    setWhen("");
  }

  async function bred(choice: BredChoice) {
    if (cow === undefined) return;
    setBusy(true);
    const result = await api.markBred(cow.id, at(), choice);
    setBusy(false);
    if (!result.ok) {
      show({ message: `Could not mark ${ownerCowLabel(cow, api.contacts)} bred`, tone: "danger" });
      return;
    }
    show({
      message: `${ownerCowLabel(cow, api.contacts)} marked bred`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoBred(result.value.id) },
    });
    setPicked(undefined);
    setChoosing(false);
    setWhen("");
  }

  if (herd.length === 0) {
    return (
      <EmptyState
        title="No cattle in the group yet"
        detail="Add owners and their cattle, and tick our own, under Owners and cattle."
      />
    );
  }

  return (
    <div className="flex flex-col gap-density">
      <Section title="Tap a tag" description="Then say what you saw.">
        <div className="flex flex-col gap-4">
          {herd.length < SEARCH_FROM ? null : (
            <TagSearch value={query} onChange={setQuery} count={herd.length} shown={shown} />
          )}
          {herdByOwner.map((band) => (
            <div key={band.key} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted">
                {band.label}
                <span className="font-normal tabular-nums"> · {band.cows.length}</span>
              </h3>
              <div className="flex flex-wrap gap-2">
                {band.cows.map((candidate) => {
                  const done =
                    carrying(facts, candidate.id) ||
                    bredInGroup(facts, candidate.id, facts.breedings) !== undefined;
                  const hot = openHeat(facts, candidate.id, now);
                  const chosen = candidate.id === picked;
                  // Said in words as well as color, so it reads in sun glare
                  // and to anybody who can't tell the red from the blue.
                  const state =
                    hot?.standing === true
                      ? "Standing"
                      : hot !== undefined
                        ? "Heat"
                        : done
                          ? "Bred"
                          : undefined;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      aria-pressed={chosen}
                      aria-label={`${cowLabel(candidate)}${state === undefined ? "" : `, ${state}`}`}
                      onClick={() => {
                        setPicked(chosen ? undefined : candidate.id);
                        setChoosing(false);
                      }}
                      className={[
                        TAG_TILE,
                        chosen
                          ? "border-action ring-4 ring-action/40"
                          : hot?.standing === true
                            ? "border-danger"
                            : hot !== undefined
                              ? "border-action"
                              : done
                                ? "border-rule opacity-60"
                                : "border-edge",
                      ].join(" ")}
                    >
                      <EarTag animal={candidate} />
                      {tagDetailIn(candidate, api.animals) === undefined ? null : (
                        <span className="px-2 text-center text-xs text-muted">
                          {tagDetailIn(candidate, api.animals)}
                        </span>
                      )}
                      {state === undefined && !chosen ? null : (
                        <span
                          className={[
                            "px-2 py-0.5 text-center text-xs font-semibold",
                            chosen
                              ? "bg-action text-action-ink"
                              : hot?.standing === true
                                ? "bg-danger text-panel"
                                : hot !== undefined
                                  ? "bg-action/15 text-ink"
                                  : "bg-canvas text-muted",
                          ].join(" ")}
                        >
                          {chosen ? "Picked" : state}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Section>

      {cow === undefined ? null : (
        <div className="flex flex-col gap-density rounded-density border-2 border-action bg-panel p-density">
          <p className="font-heading text-2xl font-semibold">
            {ownerCowLabel(cow, api.contacts)}
            {cow.ownership === "own" ? (
              <span className="ml-3 align-middle">
                <Pill tone="identity">Ours</Pill>
              </span>
            ) : null}
          </p>
          {choosing ? null : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button variant="primary" block busy={busy} onClick={() => void heat("standing")}>
                Seen standing
              </Button>
              <Button block disabled={busy} onClick={() => void heat("patch")}>
                Heat patch rubbed
              </Button>
              <Button block disabled={busy} onClick={() => setChoosing(true)}>
                Bred her
              </Button>
            </div>
          )}
          <TextInput
            label="When"
            hint="Leave blank for right now."
            type="datetime-local"
            value={when}
            max={nowInput()}
            onChange={(event) => setWhen(event.target.value)}
          />
          {choosing ? (
            <BullPicker
              cow={{
                id: cow.id,
                tag: cow.tagNumber ?? cow.name ?? "No tag",
                label: cowLabel(cow),
                ownerId: cow.ownerId,
                strawId: api.plannedFor(cow.id)?.semenInventoryId,
                sire: api.plannedFor(cow.id)?.sireName,
              }}
              tank={tank}
              mode="breed"
              pending={busy}
              onSubmit={(choice) =>
                void bred({
                  ...(choice.strawId === undefined ? {} : { strawId: choice.strawId as Ulid }),
                  ...(choice.note === undefined ? {} : { note: choice.note }),
                })
              }
              onCancel={() => setChoosing(false)}
            />
          ) : null}
        </div>
      )}

      <Section
        title="Needs bred"
        description="Standing heats first. Breed about twelve hours after she was first seen."
        actions={
          inHeat.length === 0 ? undefined : (
            <Button onClick={() => void copyHeats()}>
              <ClipboardText aria-hidden focusable="false" size="1.15em" weight="bold" />
              Copy heats
            </Button>
          )
        }
      >
        {inHeat.length === 0 ? (
          <p className="text-muted">Nobody in heat right now.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {inHeat.map(({ cow: hot, heat }) => (
              <li
                key={hot.id}
                className="flex items-center justify-between gap-density px-density py-2"
              >
                <span className="flex flex-col">
                  <span className="flex items-baseline gap-3">
                    <span className="font-heading text-2xl font-semibold tabular-nums">
                      {ownerCowLabel(hot, api.contacts)}
                    </span>
                    {heat.standing ? (
                      <Pill tone="danger">Standing</Pill>
                    ) : (
                      <Pill tone="action">Patch</Pill>
                    )}
                  </span>
                  <span className="text-sm text-muted">First seen {formatTime(heat.first)}</span>
                </span>
                <Button
                  onClick={() => {
                    setPicked(hot.id);
                    setChoosing(true);
                  }}
                  aria-label={`Mark ${ownerCowLabel(hot, api.contacts)} bred`}
                >
                  Mark bred
                </Button>
              </li>
            ))}
          </ul>
        )}
        {unsent === undefined || inHeat.length === 0 ? null : (
          <textarea
            readOnly
            aria-label="Heats to send"
            value={unsent}
            rows={Math.min(16, unsent.split("\n").length)}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-3 w-full rounded-density border border-rule bg-canvas p-3 font-mono text-sm text-ink"
          />
        )}
        {watch.length === 0 ? null : (
          <p className="mt-3 text-sm text-muted">
            Still to watch:{" "}
            <span className="text-ink">
              {watch.map((c) => ownerCowLabel(c, api.contacts)).join(", ")}
            </span>
          </p>
        )}
      </Section>
    </div>
  );
}
