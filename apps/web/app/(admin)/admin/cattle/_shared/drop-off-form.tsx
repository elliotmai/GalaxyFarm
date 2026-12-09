"use client";

import { useState, type ReactNode } from "react";

import type { TagColor } from "@galaxy-farm/core";
import { AnimalRow, Checkbox, Select, TextArea, TextInput } from "@galaxy-farm/ui";
import {
  GROUP_SERVICE_LABELS,
  GROUP_SERVICES,
  SEMEN_SOURCE_LABELS,
  SEMEN_SOURCES,
  type GroupService,
  type SemenSource,
} from "@galaxy-farm/module-cattle";

import { HeadStepper } from "@/app/_components/head-stepper";

/**
 * The one drop-off form (redesign: pain 4). The walk-in path (a group's Add
 * owner) and the request path (Add to group from /admin/requests) both use it,
 * so every field is in one place: the service, CIDR pulled by the owner, the
 * drop-off, pick-up and breeding days, the site, the head count, each cow of
 * theirs with her sire, semen, straw and calf, and the reply to the customer
 * (request path only).
 *
 * It holds the drop-off's own fields. The caller owns who the owner is and the
 * group, and saves the values it is given (the walk-in writer and the request
 * writer take the same fields).
 */

export interface DropCow {
  readonly id: string;
  /** Her name as the farm says it, e.g. "Waller 52". */
  readonly label: string;
  /** Short line under her name: "Here before", "Ours", a note. */
  readonly sub?: string | undefined;
  /** A calf at side, who goes with her. */
  readonly calf?: { readonly id: string; readonly label: string } | undefined;
  /** Ticked when the form opens. */
  readonly defaultOn?: boolean | undefined;
  readonly ours?: boolean | undefined;
  readonly color?: string | undefined;
  readonly tag?: { readonly number: string; readonly color?: TagColor | undefined } | undefined;
}

export interface DropStraw {
  readonly id: string;
  readonly sireName: string;
  readonly strawsOnHand: number;
  /** A customer's name when the straws are theirs; unset for the farm's own. */
  readonly ownerName?: string | undefined;
}

export interface DropCowValues {
  readonly animalId: string;
  readonly sireName: string;
  readonly semenSource: SemenSource | "";
  readonly semenInventoryId: string;
  readonly calfId: string;
}

export interface DropOffValues {
  readonly service: GroupService;
  readonly ownerPullsCidrs: boolean;
  /** yyyy-mm-dd; empty when the service is on-site. */
  readonly droppedOffOn: string;
  readonly pickUpOn: string;
  /** yyyy-mm-dd, on-site only. */
  readonly breedingOn: string;
  readonly site: string;
  readonly head: number;
  readonly reply: string;
  /** Only the cows ticked. */
  readonly cows: readonly DropCowValues[];
}

interface CowChoice {
  readonly on: boolean;
  readonly sireName: string;
  readonly semenSource: SemenSource | "";
  readonly semenInventoryId: string;
  readonly withCalf: boolean;
}

export interface DropOffFormProps {
  readonly formId: string;
  /** Her cows of theirs; reset the form by changing `key` when the owner changes. */
  readonly cows: readonly DropCow[];
  readonly straws: readonly DropStraw[];
  readonly defaultDrop: string;
  /**
   * The Friday, for an owner who does their own CIDRs and Lutalyse: the day
   * their cows arrive for breeding (Eli, 2026-12-09).
   */
  readonly ownerDropDay?: string | undefined;
  readonly defaultHead: number;
  /** The service to start on; the farm's usual, "Everything here", when left out. */
  readonly defaultService?: GroupService | undefined;
  /** Show the reply box (the request path answers the customer). */
  readonly showReply?: boolean | undefined;
  /**
   * The request path: the head count is the one they asked for, shown as
   * words, not a stepper (the request's own count is kept on the ask).
   */
  readonly requestedHead?: number | undefined;
  /** Fields above the cows: the owner, the group, duplicate warnings. */
  readonly above?: ReactNode;
  readonly onSubmit: (values: DropOffValues) => void;
}

export function DropOffForm({
  formId,
  cows,
  straws,
  defaultDrop,
  ownerDropDay,
  defaultHead,
  defaultService = "full",
  showReply = false,
  requestedHead,
  above,
  onSubmit,
}: DropOffFormProps) {
  const [service, setService] = useState<GroupService>(defaultService);
  const [ownerPulls, setOwnerPulls] = useState(false);
  const [dropOn, setDropOn] = useState(defaultDrop);
  const [pickUpOn, setPickUpOn] = useState("");
  const [breedingOn, setBreedingOn] = useState("");
  const [site, setSite] = useState("");
  const [reply, setReply] = useState("");
  const [head, setHead] = useState(defaultHead);
  const [choices, setChoices] = useState<Record<string, CowChoice>>(() =>
    Object.fromEntries(
      cows.map((cow) => [
        cow.id,
        {
          on: cow.defaultOn === true,
          sireName: "",
          semenSource: "",
          semenInventoryId: "",
          withCalf: cow.calf !== undefined,
        },
      ]),
    ),
  );
  const onSite = service === "on_site";

  function update(id: string, patch: Partial<CowChoice>) {
    setChoices((current) => ({ ...current, [id]: { ...current[id]!, ...patch } }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const ticked = cows.filter((cow) => choices[cow.id]?.on);
    onSubmit({
      service,
      ownerPullsCidrs: service === "own_cidr" && ownerPulls,
      droppedOffOn: onSite ? "" : dropOn,
      pickUpOn: onSite ? "" : pickUpOn,
      breedingOn: onSite ? breedingOn : "",
      site: onSite ? site : "",
      head,
      reply,
      cows: ticked.map((cow) => {
        const choice = choices[cow.id]!;
        return {
          animalId: cow.id,
          sireName: choice.sireName,
          semenSource: choice.semenSource,
          semenInventoryId: choice.semenSource === "stock" ? choice.semenInventoryId : "",
          calfId: choice.withCalf && cow.calf !== undefined ? cow.calf.id : "",
        };
      }),
    });
  }

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-density">
      {above}
      <Select
        label="What the farm does"
        value={service}
        onChange={(event) => {
          const next = event.target.value as GroupService;
          setService(next);
          // They do the shots at home and just bring the cows for breeding:
          // the drop-off is the Friday, unless somebody already picked a day.
          if (
            next === "own_cidr_lutalyse" &&
            ownerDropDay !== undefined &&
            dropOn === defaultDrop
          ) {
            setDropOn(ownerDropDay);
          }
        }}
        options={GROUP_SERVICES.map((value) => ({ value, label: GROUP_SERVICE_LABELS[value] }))}
      />
      {service === "own_cidr_lutalyse" ? (
        <p className="text-sm text-ink">
          They give the CIDRs and the Lutalyse at home and bring the cows on the Friday to be bred.
          We do not do or log either shot, and heat checks for their cows start the morning they
          arrive.
        </p>
      ) : null}
      {service === "own_cidr" ? (
        <Checkbox
          label="They pull the CIDRs too"
          checked={ownerPulls}
          onChange={(event) => setOwnerPulls(event.target.checked)}
          hint="Leave it off and the farm pulls them with the Lutalyse shot."
        />
      ) : null}

      {onSite ? (
        <div className="grid gap-density sm:grid-cols-2">
          <TextInput
            label="Breeding day at their farm"
            type="date"
            value={breedingOn}
            onChange={(event) => setBreedingOn(event.target.value)}
            required
          />
          <TextInput
            label="Where"
            value={site}
            onChange={(event) => setSite(event.target.value)}
            hint="Their address or directions."
            required
          />
        </div>
      ) : (
        <div className="grid gap-density sm:grid-cols-2">
          <TextInput
            label="Dropping off"
            type="date"
            value={dropOn}
            onChange={(event) => setDropOn(event.target.value)}
            required
          />
          <TextInput
            label="Picking up"
            type="date"
            value={pickUpOn}
            onChange={(event) => setPickUpOn(event.target.value)}
            hint="If they said."
          />
        </div>
      )}

      {requestedHead === undefined ? (
        <HeadStepper label="How many head" value={head} min={1} onChange={setHead} />
      ) : (
        <p className="text-density text-ink">
          About {requestedHead} head, as they asked. Cows are ticked below as they are listed.
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-ink">Their cows</legend>
        {cows.length === 0 ? (
          <p className="text-density text-muted">
            No cows of theirs on file yet. The head count above is what they are bringing; pick each
            cow at the trailer.
          </p>
        ) : (
          cows.map((cow) => {
            const choice = choices[cow.id]!;
            return (
              <div
                key={cow.id}
                className="flex flex-col gap-2 rounded-density border border-rule p-3"
              >
                <button
                  type="button"
                  aria-pressed={choice.on}
                  onClick={() => update(cow.id, { on: !choice.on })}
                  className={`min-h-11 w-full rounded-density text-left focus-visible:outline-2 focus-visible:outline-action ${
                    choice.on ? "" : "opacity-70"
                  }`}
                >
                  <AnimalRow
                    face={{
                      name: cow.label,
                      coat: cow.color,
                      tag: cow.tag,
                    }}
                    title={cow.label}
                    sub={cow.sub}
                    chip={
                      <span className="rounded-full border border-rule px-2 py-0.5 text-sm font-semibold text-ink">
                        {choice.on ? "Coming" : "Not this time"}
                      </span>
                    }
                  />
                </button>
                {choice.on ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <TextInput
                      label="Sire"
                      value={choice.sireName}
                      onChange={(event) => update(cow.id, { sireName: event.target.value })}
                      hint="They can change it until she's bred."
                    />
                    <Select
                      label="Semen"
                      value={choice.semenSource}
                      onChange={(event) =>
                        update(cow.id, { semenSource: event.target.value as SemenSource | "" })
                      }
                      options={[
                        { value: "", label: "Not decided" },
                        ...SEMEN_SOURCES.map((value) => ({
                          value,
                          label: SEMEN_SOURCE_LABELS[value],
                        })),
                      ]}
                    />
                    {choice.semenSource === "stock" ? (
                      <Select
                        label="Straw"
                        value={choice.semenInventoryId}
                        onChange={(event) =>
                          update(cow.id, { semenInventoryId: event.target.value })
                        }
                        options={[
                          { value: "", label: "Choose a straw" },
                          ...straws.map((straw) => ({
                            value: straw.id,
                            label: `${straw.sireName}${straw.ownerName === undefined ? "" : ` (${straw.ownerName}'s)`}, ${straw.strawsOnHand} left`,
                          })),
                        ]}
                      />
                    ) : null}
                  </div>
                ) : null}
                {choice.on && cow.calf !== undefined ? (
                  <Checkbox
                    label={`Her calf, ${cow.calf.label}, goes with her`}
                    checked={choice.withCalf}
                    onChange={(event) => update(cow.id, { withCalf: event.target.checked })}
                  />
                ) : null}
              </div>
            );
          })
        )}
      </fieldset>

      {showReply ? (
        <TextArea
          label="Reply to them"
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          rows={2}
          hint="Shown on their page with the group."
        />
      ) : null}
    </form>
  );
}
