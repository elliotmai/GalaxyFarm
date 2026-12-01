"use client";

import { useState } from "react";

import { Button, EmptyState, Pill, Section, TextInput, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  bredInGroup,
  carrying,
  groupCattle,
  liveHeat,
  needsBred,
  type GroupFacts,
} from "@galaxy-farm/module-cattle";

import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";

import {
  cowLabel,
  formatTime,
  fromDateTimeInput,
  nowInput,
  ownerCowLabel,
  TAG_TILE,
} from "./format";
import type { GroupApi, HeatKind } from "./use-group";

/**
 * Heat checks: every cow in the group by tag. Tap her tag, then say what was
 * seen, or that she was bred. Cows bred this round, or carrying a calf from
 * before, are greyed out.
 */
export function HeatsPanel({ api, facts }: { api: GroupApi; facts: GroupFacts<Animal> }) {
  const { show } = useToast();
  const [picked, setPicked] = useState<Ulid | undefined>(undefined);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");

  const now = new Date();
  const herd = groupCattle(facts);
  const { inHeat, watch } = needsBred(facts, now);
  const cow = herd.find((candidate) => candidate.id === picked);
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

  async function bred() {
    if (cow === undefined) return;
    setBusy(true);
    const result = await api.markBred(cow.id, at());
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
                  const hot = liveHeat(facts, candidate.id, now);
                  const chosen = candidate.id === picked;
                  // Said in words as well as colour, so it reads in sun glare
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
                      onClick={() => setPicked(chosen ? undefined : candidate.id)}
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
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button variant="primary" block busy={busy} onClick={() => void heat("standing")}>
              Seen standing
            </Button>
            <Button block disabled={busy} onClick={() => void heat("patch")}>
              Heat patch rubbed
            </Button>
            <Button block disabled={busy} onClick={() => void bred()}>
              Bred her
            </Button>
          </div>
          <TextInput
            label="When"
            hint="Leave blank for right now."
            type="datetime-local"
            value={when}
            max={nowInput()}
            onChange={(event) => setWhen(event.target.value)}
          />
        </div>
      )}

      <Section
        title="Needs bred"
        description="Standing heats first. Breed about twelve hours after she was first seen."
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
                  onClick={() => setPicked(hot.id)}
                  aria-label={`Mark ${ownerCowLabel(hot, api.contacts)} bred`}
                >
                  Mark bred
                </Button>
              </li>
            ))}
          </ul>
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
