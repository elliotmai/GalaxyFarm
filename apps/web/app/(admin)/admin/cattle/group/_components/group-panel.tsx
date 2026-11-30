"use client";

import { useId, useState } from "react";

import {
  Button,
  Checkbox,
  EmptyState,
  Modal,
  SearchSelect,
  Section,
  Select,
  TagInput,
  TextInput,
  useToast,
} from "@galaxy-farm/ui";
import { TIMES_OF_DAY, type TimeOfDay, type Ulid } from "@galaxy-farm/core";
import {
  byTag,
  LBS_PER_HEAD,
  type BreedingGroup,
  type GroupDropOff,
} from "@galaxy-farm/module-cattle";

import { fromDateInput, toDateInput } from "@/lib/date-input";

import { BreederLinkSection } from "./breeder-link-section";
import { formatDay, tagOf } from "./format";
import type { GroupApi } from "./use-group";

/**
 * Who is in the group: each owner's drop-off and their cattle by tag, the
 * farm's own cows ticked in, and the feeding plan that keeps them all fed.
 */
export function GroupPanel({ api, group }: { api: GroupApi; group: BreedingGroup }) {
  const [adding, setAdding] = useState(false);
  const ours = api.animals
    .filter(
      (animal) =>
        animal.species === "cattle" &&
        animal.sex === "female" &&
        animal.ownership !== "client" &&
        animal.status === "active",
    )
    .sort(byTag);

  return (
    <div className="flex flex-col gap-density">
      <Section
        title="Owners"
        description="Each owner's cattle, by the tag in their ear."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add an owner
          </Button>
        }
      >
        {api.drops.length === 0 ? (
          <EmptyState
            title="No owners yet"
            detail="Add each owner as they drop cattle off, then their cattle by tag."
          />
        ) : (
          <div className="flex flex-col gap-density">
            {api.drops.map((drop) => (
              <DropOff key={drop.id} drop={drop} api={api} />
            ))}
          </div>
        )}
      </Section>

      <Section title="Our cows" description="Tick the ones going through this round.">
        {ours.length === 0 ? (
          <p className="text-muted">No cows of ours on the farm.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-density sm:grid-cols-4">
            {ours.map((cow) => (
              <Checkbox
                key={cow.id}
                label={tagOf(cow)}
                checked={group.animalIds.includes(cow.id)}
                onChange={() => void api.toggleOurs(cow.id)}
              />
            ))}
          </div>
        )}
      </Section>

      <Feeding api={api} />

      <BreederLinkSection />

      {adding ? <AddOwner api={api} group={group} onDone={() => setAdding(false)} /> : null}
    </div>
  );
}

function DropOff({ drop, api }: { drop: GroupDropOff; api: GroupApi }) {
  const { show } = useToast();
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const owner = api.contacts.find((contact) => contact.id === drop.ownerId);
  const cows = api.animals.filter((animal) => drop.animalIds.includes(animal.id)).sort(byTag);
  const phone = owner?.phones[0]?.number;
  const known = new Set(cows.map((cow) => tagOf(cow)));

  async function add() {
    const fresh = tags.map((tag) => tag.trim()).filter((tag) => tag !== "" && !known.has(tag));
    if (fresh.length === 0) return;
    setBusy(true);
    const count = await api.addCattle(drop, fresh);
    setBusy(false);
    setTags([]);
    show({ message: `${count} added for ${owner?.name ?? "this owner"}`, tone: "success" });
  }

  async function pickUp() {
    await api.pickUp(drop, new Date());
    show({
      message: `${owner?.name ?? "Owner"}'s cattle picked up`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoPickUp(drop) },
    });
  }

  return (
    <article className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-start justify-between gap-density">
        <div className="flex flex-col">
          <h3 className="font-heading text-xl font-semibold">{owner?.name ?? "Owner"}</h3>
          <p className="text-sm text-muted">
            {phone === undefined ? null : (
              <>
                <a className="text-ink underline" href={`tel:${phone}`}>
                  {phone}
                </a>
                {" · "}
              </>
            )}
            Dropped off {formatDay(drop.droppedOffOn)}
            {drop.pickedUpOn !== undefined
              ? ` · picked up ${formatDay(drop.pickedUpOn)}`
              : drop.pickUpOn !== undefined
                ? ` · pick up ${formatDay(drop.pickUpOn)}`
                : ""}
          </p>
        </div>
        {drop.pickedUpOn === undefined ? (
          cows.length === 0 ? null : (
            <Button onClick={() => void pickUp()}>Picked up</Button>
          )
        ) : (
          <Button variant="ghost" onClick={() => void api.undoPickUp(drop)}>
            Not picked up yet
          </Button>
        )}
      </header>

      {cows.length === 0 ? null : (
        <p className="font-heading text-xl font-semibold tabular-nums">
          {cows.map((cow) => tagOf(cow)).join(", ")}
          <span className="ml-2 font-body text-sm font-normal text-muted">{cows.length} head</span>
        </p>
      )}

      {drop.pickedUpOn === undefined ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <TagInput
              label="Add cattle by tag"
              hint="Type a tag and press Enter. Several at once is fine."
              value={tags}
              onChange={setTags}
            />
          </div>
          <Button
            variant="primary"
            busy={busy}
            disabled={tags.length === 0}
            onClick={() => void add()}
          >
            Add
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function AddOwner({
  api,
  group,
  onDone,
}: {
  api: GroupApi;
  group: BreedingGroup;
  onDone: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const [owner, setOwner] = useState("");
  const [phone, setPhone] = useState("");
  const [droppedOffOn, setDroppedOffOn] = useState(toDateInput(new Date()));
  const [pickUpOn, setPickUpOn] = useState("");
  const [busy, setBusy] = useState(false);

  const customers = api.contacts.filter((contact) => contact.tags.includes("customer"));
  const existing = api.contacts.find((contact) => contact.id === owner);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = existing?.name ?? owner.trim();
    const dropped = fromDateInput(droppedOffOn);
    if (name === "" || dropped === undefined) return;
    setBusy(true);
    const result = await api.addDropOff({
      ownerId: existing?.id as Ulid | undefined,
      ownerName: name,
      phone: existing === undefined && phone.trim() !== "" ? phone : undefined,
      droppedOffOn: dropped,
      pickUpOn: fromDateInput(pickUpOn),
    });
    setBusy(false);
    if (!result.ok) {
      show({ message: "Could not add the owner", tone: "danger" });
      return;
    }
    show({ message: `${name} added to ${group.name}`, tone: "success" });
    onDone();
  }

  return (
    <Modal
      title="Add an owner"
      description="Their cattle are added by tag afterwards."
      onClose={onDone}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add owner
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <SearchSelect
          label="Owner"
          value={owner}
          onChange={setOwner}
          placeholder="Choose or type a name"
          options={customers.map((contact) => ({ value: contact.id, label: contact.name }))}
          allowCustom={(typed) => `New owner: ${typed}`}
          required
        />
        {existing === undefined ? (
          <TextInput
            label="Phone"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        ) : null}
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="Dropped off"
            type="date"
            value={droppedOffOn}
            onChange={(event) => setDroppedOffOn(event.target.value)}
            required
          />
          <TextInput
            label="Picking up"
            hint="If they said."
            type="date"
            value={pickUpOn}
            onChange={(event) => setPickUpOn(event.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}

const TIME_WORDS: Readonly<Record<TimeOfDay, string>> = {
  morning: "Morning",
  midday: "Midday",
  evening: "Evening",
  night: "Night",
};

/** The client cattle, fed in the pasture at five pounds a head a day. */
function Feeding({ api }: { api: GroupApi }) {
  const { show } = useToast();
  const pastures = api.zones.filter((zone) => zone.type === "pasture");
  const [chosenZone, setZoneId] = useState("");
  const [chosenFeed, setFeedTypeId] = useState("");
  // The lists arrive after the first render, so the first of each is the
  // choice until someone picks.
  const zoneId = chosenZone || (pastures[0]?.id ?? "");
  const feedTypeId = chosenFeed || (api.feeds[0]?.id ?? "");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("morning");
  const [busy, setBusy] = useState(false);
  const head = new Set(
    api.drops.filter((drop) => drop.pickedUpOn === undefined).flatMap((drop) => drop.animalIds),
  ).size;

  if (api.plan !== undefined) {
    const line = api.plan.lines[0];
    const zone = api.zones.find((candidate) => candidate.id === api.plan?.placeZoneId);
    const feed = api.feeds.find((candidate) => candidate.id === line?.feedTypeId);
    return (
      <Section
        title="Feeding"
        description="On the chore list as a feeding. Tick it there when they are fed."
      >
        <p className="text-density">
          {api.plan.animalIds.length} head · {LBS_PER_HEAD} lb a head of {feed?.name ?? "feed"} ·{" "}
          {zone?.name ?? "pasture"} ·{" "}
          {line === undefined ? "" : TIME_WORDS[line.timeOfDay].toLowerCase()}
        </p>
      </Section>
    );
  }

  async function start() {
    if (zoneId === "" || feedTypeId === "") return;
    setBusy(true);
    const result = await api.startFeeding({
      zoneId: zoneId as Ulid,
      feedTypeId: feedTypeId as Ulid,
      timeOfDay,
    });
    setBusy(false);
    if (result === undefined) return;
    show(
      result.ok
        ? { message: "Feeding added to the chores", tone: "success" }
        : { message: "Could not start the feeding", tone: "danger" },
    );
  }

  return (
    <Section
      title="Feeding"
      description={`The owners' cattle, ${LBS_PER_HEAD} lb a head a day, out in the pasture. It shows up as a feeding on the chore list.`}
    >
      {head === 0 ? (
        <p className="text-muted">Add some cattle first.</p>
      ) : (
        <div className="flex flex-col gap-density">
          <div className="grid grid-cols-1 gap-density sm:grid-cols-3">
            <Select
              label="Pasture"
              value={zoneId}
              onChange={(event) => setZoneId(event.target.value)}
              options={pastures.map((zone) => ({ value: zone.id, label: zone.name }))}
            />
            <Select
              label="Feed"
              value={feedTypeId}
              onChange={(event) => setFeedTypeId(event.target.value)}
              options={api.feeds.map((feed) => ({ value: feed.id, label: feed.name }))}
            />
            <Select
              label="When"
              value={timeOfDay}
              onChange={(event) => setTimeOfDay(event.target.value as TimeOfDay)}
              options={TIMES_OF_DAY.map((time) => ({ value: time, label: TIME_WORDS[time] }))}
            />
          </div>
          <div>
            <Button
              variant="primary"
              busy={busy}
              disabled={zoneId === "" || feedTypeId === ""}
              onClick={() => void start()}
            >
              Feed {head} head, {head * LBS_PER_HEAD} lb a day
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}
