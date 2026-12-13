"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import {
  GROUP_SERVICE_LABELS,
  GROUP_SERVICES,
  MAX_DROP_HEAD,
  type GroupService,
} from "@galaxy-farm/module-cattle";
import {
  Button,
  Callout,
  Checkbox,
  EmptyState,
  Modal,
  SearchSelect,
  Select,
  TextArea,
  TextInput,
  useToast,
} from "@galaxy-farm/ui";

import { addGroupOwner, startGroup } from "@/app/(breeder)/breeder/_actions";
import { PHASE_WORDS } from "@/app/(breeder)/breeder/_components/breeder-screen";
import { TryAgain } from "@/app/_components/keep-last-good";
import type { BreederGroup, BreederGroupOwner, BreederGroupsView } from "@/lib/breeder-groups";
import { toDateInput } from "@/lib/date-input";

/**
 * Setting groups up on the breeder's link (Eli, 2026-12-10): the open groups,
 * who is down for each with how many head and what the farm does for them,
 * and two things to do: start a group, and add an owner to one.
 *
 * An owner already in a group is changed, never added twice, so his row opens
 * the same form with what is on file. The words are the group screen's own
 * ("What the farm does", "Everything here"), so he and the office say one
 * thing.
 */

const NO_SIGNAL = "No signal. Try again in a moment.";

/** "Wednesday, Dec 16" from `YYYY-MM-DD`. A calendar day, so no clock is read. */
function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/** This Wednesday or the next, the day the CIDRs usually go in. */
function nextWednesday(): Date {
  const day = new Date();
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() + ((3 - day.getDay() + 7) % 7));
  return day;
}

export function GroupsScreen({
  view,
  unavailable,
}: {
  view: BreederGroupsView;
  unavailable: boolean;
}) {
  const [creating, setCreating] = useState(false);
  // The owner form: for a group, and for the entry being changed if there is one.
  const [adding, setAdding] = useState<
    { readonly groupId: string; readonly dropOffId?: string } | undefined
  >(undefined);

  if (unavailable) {
    return <Callout tone="danger" title="Could not load the groups" actions={<TryAgain />} />;
  }

  const addingGroup =
    adding === undefined ? undefined : view.groups.find((group) => group.id === adding.groupId);
  // One main button: the group being worked, else the next one.
  const mainId = (view.groups.find((group) => group.current) ?? view.groups[0])?.id;

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Groups</h1>
        <p className="text-density text-muted">
          Who is coming, how many head, and what the farm does for them.
        </p>
      </header>

      {view.groups.length === 0 ? (
        <EmptyState
          title="No open groups"
          detail="Start one with the day the CIDRs go in. Then add who is coming and how many head."
          action={
            <Button
              variant="primary"
              className="!min-h-[3.75rem] text-lg"
              onClick={() => setCreating(true)}
            >
              Start a group
            </Button>
          }
        />
      ) : (
        <>
          {view.groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              main={group.id === mainId}
              onAdd={() => setAdding({ groupId: group.id })}
              onChange={(owner) => setAdding({ groupId: group.id, dropOffId: owner.dropOffId })}
            />
          ))}
          <Button block className="!min-h-[3.75rem] text-lg" onClick={() => setCreating(true)}>
            Start another group
          </Button>
        </>
      )}

      {creating ? <NewGroup onDone={() => setCreating(false)} /> : null}

      {adding === undefined || addingGroup === undefined ? null : (
        <OwnerForm
          key={`${adding.groupId}-${adding.dropOffId ?? "new"}`}
          group={addingGroup}
          customers={view.customers}
          changing={addingGroup.owners.find((owner) => owner.dropOffId === adding.dropOffId)}
          onDone={() => setAdding(undefined)}
        />
      )}
    </>
  );
}

function GroupCard({
  group,
  main,
  onAdd,
  onChange,
}: {
  group: BreederGroup;
  main: boolean;
  onAdd: () => void;
  onChange: (owner: BreederGroupOwner) => void;
}) {
  const headingId = `group-${group.id}`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-density border-2 border-rule bg-panel p-density"
    >
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-ink">
          {group.name}
        </h2>
        <p className="text-density text-muted">
          {group.phase === "before"
            ? `Starts ${longDay(group.startsOn)}`
            : `Day ${group.day}: ${PHASE_WORDS[group.phase]}`}
          {" · "}
          <span className="whitespace-nowrap tabular-nums">{group.headCount} head</span>
        </p>
        {group.notes === undefined ? null : (
          <p className="whitespace-pre-wrap text-density text-ink">{group.notes}</p>
        )}
      </div>

      {group.owners.length === 0 ? (
        <p className="text-density text-muted">Nobody is down for this group yet.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={`Owners in ${group.name}`}>
          {group.owners.map((owner) => {
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-lg font-semibold text-ink">{owner.owner}</span>
                  <span className="shrink-0 text-lg font-semibold tabular-nums text-ink">
                    {owner.head} head
                  </span>
                </span>
                <span className="text-density text-muted">
                  {owner.service}
                  {owner.serviceKey === "own_cidr"
                    ? owner.ownerPullsCidrs
                      ? ", they pull them too"
                      : ", we pull them"
                    : ""}
                  {owner.serviceKey === "on_site" && owner.breedingOn !== undefined
                    ? ` on ${longDay(owner.breedingOn)}`
                    : ""}
                  {owner.pickedUp ? " · picked up" : ""}
                </span>
                {/* Where he is driving to. */}
                {owner.serviceKey === "on_site" && owner.site !== undefined ? (
                  <span className="text-density text-muted">{owner.site}</span>
                ) : null}
                {owner.notes === undefined ? null : (
                  <span className="whitespace-pre-wrap text-density text-ink">{owner.notes}</span>
                )}
              </>
            );
            return (
              <li key={owner.dropOffId}>
                {owner.pickedUp ? (
                  <div className="flex flex-col gap-1 border-2 border-rule px-3 py-2 opacity-70">
                    {body}
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Change ${owner.owner}, ${owner.head} head`}
                    onClick={() => onChange(owner)}
                    className="flex min-h-[4.5rem] w-full flex-col justify-center gap-1 border-2 border-edge bg-canvas px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                  >
                    {body}
                    <span className="text-density font-semibold text-action">Change</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Button
        variant={main ? "primary" : "secondary"}
        block
        className="!min-h-[3.75rem] text-lg"
        aria-label={`Add an owner to ${group.name}`}
        onClick={onAdd}
      >
        Add an owner
      </Button>
    </section>
  );
}

function FormError({ error }: { error: string | undefined }) {
  const box = useRef<HTMLDivElement>(null);
  // The sheet may be scrolled to its foot when the answer comes back.
  useEffect(() => {
    if (error !== undefined) box.current?.scrollIntoView?.({ block: "nearest" });
  }, [error]);
  return (
    <div ref={box} role="alert">
      {error === undefined ? null : <Callout tone="danger" title={error} />}
    </div>
  );
}

function NewGroup({ onDone }: { onDone: () => void }) {
  const formId = useId();
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  // Opened by a tap, so the device's clock is read after the page has drawn.
  const [wednesday] = useState(nextWednesday);
  const [name, setName] = useState(
    `${wednesday.toLocaleDateString("en-US", { month: "long" })} group`,
  );
  const [startsOn, setStartsOn] = useState(toDateInput(wednesday));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  // A second tap or Enter while the first is on its way would start two groups.
  const sending = useRef(false);
  // One ask per open form: a try again after "No signal" finds the group the
  // first try started, and does not hear that the name is taken.
  const [ask] = useState(() => ({ key: crypto.randomUUID(), at: Date.now() }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setError(undefined);
    const called = name.trim();
    start(async () => {
      const result = await startGroup({ name: called, startsOn, notes, ...ask }).catch(() => ({
        ok: false as const,
        error: NO_SIGNAL,
      }));
      sending.current = false;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: `${called} started`, tone: "success" });
      onDone();
      router.refresh();
    });
  }

  return (
    <Modal
      title="Start a group"
      onClose={onDone}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={pending}>
            Start the group
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-density">
        <FormError error={error} />
        <TextInput
          label="Name"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <TextInput
          label="CIDRs go in on"
          hint="Day 0. CIDR out and Lutalyse a week later, breeding on days 9 to 11."
          type="date"
          value={startsOn}
          onChange={(event) => setStartsOn(event.target.value)}
          required
        />
        <TextArea
          label="Notes"
          hint="If there is anything to say about the group."
          value={notes}
          maxLength={5000}
          rows={3}
          onChange={(event) => setNotes(event.target.value)}
        />
      </form>
    </Modal>
  );
}

function OwnerForm({
  group,
  customers,
  changing,
  onDone,
}: {
  group: BreederGroup;
  customers: BreederGroupsView["customers"];
  /** Their entry in this group, when the form was opened from their row. */
  changing: BreederGroupOwner | undefined;
  onDone: () => void;
}) {
  const formId = useId();
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  const [owner, setOwner] = useState(changing?.ownerId ?? "");
  const [phone, setPhone] = useState("");
  // Their entry here, whether the form opened on it or he picked them from the list.
  const [entry, setEntry] = useState(changing);
  // Typed on a number pad: a trailer load is one tap a head on a stepper.
  const [head, setHead] = useState(changing === undefined ? "" : String(changing.head));
  const [service, setService] = useState<GroupService>(changing?.serviceKey ?? "full");
  const [ownerPulls, setOwnerPulls] = useState(changing?.ownerPullsCidrs ?? false);
  // A visit day is not a drop-off day, so cows coming here after all start from day 0.
  const dropDay = (theirs: BreederGroupOwner | undefined) =>
    theirs === undefined || theirs.serviceKey === "on_site" ? group.startsOn : theirs.droppedOffOn;
  const [dropOn, setDropOn] = useState(dropDay(changing));
  const [breedingOn, setBreedingOn] = useState(changing?.breedingOn ?? "");
  const [site, setSite] = useState(changing?.site ?? "");
  const [notes, setNotes] = useState(changing?.notes ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const [ownerError, setOwnerError] = useState<string | undefined>(undefined);
  const [headError, setHeadError] = useState<string | undefined>(undefined);
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  // A field's message can be past the edge of the sheet: bring the field to
  // him, and put him in it when it is one he types in.
  useEffect(() => {
    if (ownerError === undefined && headError === undefined) return;
    const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.scrollIntoView?.({ block: "center" });
    if (field?.getAttribute("role") !== "combobox") field?.focus({ preventScroll: true });
  }, [ownerError, headError]);

  const onFile = customers.find((customer) => customer.id === owner);
  // Opened from their row, the owner is whoever the entry says, list or no list.
  const ownerId = changing?.ownerId ?? onFile?.id;
  const typed = ownerId === undefined ? owner.trim() : "";
  const onSite = service === "on_site";

  /** Picking somebody already in the group shows what is down for them. */
  function pick(next: string) {
    setOwner(next);
    setOwnerError(undefined);
    const theirs = group.owners.find(
      (candidate) => candidate.ownerId === next && !candidate.pickedUp,
    );
    // Nobody's entry before or after: what he has typed so far stays.
    if (theirs === undefined && entry === undefined) return;
    // Theirs, or back to a blank form when he moves off somebody in the group.
    setEntry(theirs);
    setHead(theirs === undefined ? "" : String(theirs.head));
    setService(theirs?.serviceKey ?? "full");
    setOwnerPulls(theirs?.ownerPullsCidrs ?? false);
    setDropOn(dropDay(theirs));
    setBreedingOn(theirs?.breedingOn ?? "");
    setSite(theirs?.site ?? "");
    setNotes(theirs?.notes ?? "");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    setError(undefined);
    if (owner.trim() === "") {
      // A name typed and not tapped is not kept by the picker, so say how.
      setOwnerError("Pick a name from the list, or type one and tap “New owner”.");
      return;
    }
    // Digits only: a number field would take "1e2" and say nothing in the page.
    const bringing = /^\d+$/.test(head.trim()) ? Number(head) : 0;
    if (bringing < 1 || bringing > MAX_DROP_HEAD) {
      setHeadError(`Type how many head, from 1 to ${MAX_DROP_HEAD}.`);
      return;
    }
    sending.current = true;
    start(async () => {
      const result = await addGroupOwner({
        groupId: group.id,
        ...(ownerId === undefined ? { ownerName: typed, phone } : { ownerId }),
        head: bringing,
        service,
        ownerPullsCidrs: service === "own_cidr" && ownerPulls,
        ...(onSite ? { breedingOn, site } : { droppedOffOn: dropOn }),
        notes,
        changing: entry !== undefined,
      }).catch(() => ({ ok: false as const, error: NO_SIGNAL }));
      sending.current = false;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const name = result.owner ?? onFile?.label ?? typed;
      const count = result.head ?? bringing;
      show({
        message: result.changed
          ? `${name}: ${count} head in ${group.name}`
          : `${name} bringing ${count} head to ${group.name}`,
        tone: "success",
      });
      onDone();
      router.refresh();
    });
  }

  return (
    <Modal
      title={changing === undefined ? "Add an owner" : `Change ${changing.owner}`}
      description={group.name}
      onClose={onDone}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={pending}>
            {entry === undefined ? "Add to the group" : "Save the change"}
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form ref={form} id={formId} onSubmit={submit} className="flex flex-col gap-density">
        <FormError error={error} />
        {changing !== undefined ? null : (
          <>
            <SearchSelect
              label="Owner"
              value={owner}
              onChange={pick}
              placeholder="Choose, or type first and last name"
              options={customers.map((customer) => ({ value: customer.id, label: customer.label }))}
              allowCustom={(name) => `New owner: ${name}`}
              error={ownerError}
              required
            />
            {typed === "" ? null : (
              <TextInput
                label="Phone, if you have it"
                type="tel"
                autoComplete="off"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            )}
            {entry === undefined ? null : (
              <Callout tone="action" title={`${entry.owner} is already in this group`}>
                This is what is down for them. Saving changes it; it does not add them twice.
              </Callout>
            )}
          </>
        )}

        <Select
          label="What the farm does"
          value={service}
          onChange={(event) => {
            const next = event.target.value as GroupService;
            setService(next);
            // They do the shots at home and bring the cows to be bred: that is
            // the Friday, unless a day was already picked.
            if (next === "own_cidr_lutalyse" && dropOn === group.startsOn) {
              setDropOn(group.ownerDropDay);
            }
          }}
          options={GROUP_SERVICES.map((value) => ({ value, label: GROUP_SERVICE_LABELS[value] }))}
        />
        {service === "own_cidr_lutalyse" ? (
          <p className="text-density text-ink">
            They give the CIDRs and the Lutalyse at home and bring the cows
            {/* The day in the field below, which he may have moved off the Friday. */}
            {dropOn === "" ? "" : ` on ${longDay(dropOn)}`} to be bred.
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

        {/* How many and when, side by side: the form fits a phone without a scroll. */}
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-3">
          <TextInput
            label="Head count"
            inputMode="numeric"
            autoComplete="off"
            value={head}
            onChange={(event) => {
              setHead(event.target.value);
              setHeadError(undefined);
            }}
            {...(headError === undefined ? {} : { error: headError })}
            required
          />
          {onSite ? (
            <TextInput
              label="Breeding day"
              type="date"
              value={breedingOn}
              onChange={(event) => setBreedingOn(event.target.value)}
              required
            />
          ) : (
            <TextInput
              label="Dropping off"
              type="date"
              value={dropOn}
              onChange={(event) => setDropOn(event.target.value)}
              required
            />
          )}
        </div>
        {onSite ? (
          <TextInput
            label="Where"
            hint="Their address or directions."
            value={site}
            maxLength={500}
            onChange={(event) => setSite(event.target.value)}
            required
          />
        ) : null}

        <TextArea
          label="Notes"
          value={notes}
          maxLength={2000}
          rows={2}
          onChange={(event) => setNotes(event.target.value)}
        />
      </form>
    </Modal>
  );
}
