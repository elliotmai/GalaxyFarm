"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { Contact, Ulid } from "@galaxy-farm/core";
import {
  GROUP_SERVICE_LABELS,
  GROUP_SERVICES,
  SEMEN_SOURCE_LABELS,
  SEMEN_SOURCES,
  type GroupService,
  type SemenSource,
} from "@galaxy-farm/module-cattle";
import {
  Button,
  Callout,
  Checkbox,
  EmptyState,
  Modal,
  PageHeader,
  Pill,
  Section,
  Select,
  TextArea,
  TextInput,
  buttonClass,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import { CowForm } from "@/app/_components/cow-form";
import { useRecords } from "@/lib/local/use-records";
import { findDuplicateContacts } from "@/lib/contact-duplicates";
import type { CustomersBoard, OwnerCard } from "@/lib/customer-flow-store";
import type { OwnerCow } from "@/lib/owner-cattle-store";
import {
  CONTACT_METHOD_LABELS,
  CONTACT_METHODS,
  SERVICE_KINDS,
  SERVICE_LABELS,
  STATUS_LABELS,
  type ContactMethod,
  type ServiceKind,
  type ServiceRequest,
} from "@/lib/service-requests";

import {
  addCustomer,
  mergeOwner,
  putInGroup,
  recordContact,
  removeCustomerCow,
  saveCustomerCow,
  turnAway,
} from "./customer-actions";

const LINK = "font-semibold text-action underline-offset-4 hover:underline";

function day(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** yyyy-mm-dd for a date field, in the viewer's own calendar. */
function field(date: Date): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgo(date: Date, now: Date): string {
  const days = Math.floor((now.getTime() - new Date(date).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "1 day";
  return `${days} days`;
}

function cowLine(cow: OwnerCow): string {
  const bits = [cow.color, cow.breed].filter(Boolean).join(" ");
  const born = cow.born === undefined ? undefined : `born ${new Date(cow.born).getFullYear()}`;
  const tag = cow.tag === "No tag" ? "No tag" : `Tag ${cow.tag}`;
  return [tag, bits || undefined, cow.identification, born].filter(Boolean).join(", ");
}

type Ask = ServiceRequest & { readonly owner: OwnerCard };

/* ------------------------------------------------------------------------
 * Getting in touch
 * ---------------------------------------------------------------------- */

function ContactSheet({
  ask,
  reached,
  onClose,
}: {
  readonly ask: Ask;
  readonly reached: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [method, setMethod] = useState<ContactMethod>("call");
  const [on, setOn] = useState(field(new Date()));
  const [note, setNote] = useState("");

  function save() {
    startTransition(async () => {
      const result = await recordContact({ requestId: ask.id, method, reached, on, note });
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({
        message: reached ? `Marked ${ask.owner.name} contacted` : "Try logged",
        tone: "success",
      });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title={
        reached ? `You got in touch with ${ask.owner.name}` : `Couldn't reach ${ask.owner.name}`
      }
      description={
        reached
          ? "They see that you got in touch and when. They never see your note."
          : "They stay on your list, with this try counted."
      }
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} onClick={save}>
            {reached ? "Mark contacted" : "Log the try"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-density">
        <Select
          label="How"
          value={method}
          onChange={(event) => setMethod(event.target.value as ContactMethod)}
          options={CONTACT_METHODS.map((value) => ({ value, label: CONTACT_METHOD_LABELS[value] }))}
        />
        <TextInput
          label="When"
          type="date"
          value={on}
          onChange={(event) => setOn(event.target.value)}
        />
        <TextArea
          label="Note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
          hint={
            reached
              ? "What you agreed: head, timing, calves, anything to remember."
              : "Left a voicemail, number wrong, try after 5."
          }
        />
      </div>
    </Modal>
  );
}

function TurnAwaySheet({ ask, onClose }: { readonly ask: Ask; readonly onClose: () => void }) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [reply, setReply] = useState("");

  // The sheet is the one dialog: its own "Turn away" button is the confirmation.
  // The ask is declined, not deleted, and the account stays.
  async function save() {
    startTransition(async () => {
      const result = await turnAway(ask.id, reply);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `Turned ${ask.owner.name} away`, tone: "success" });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title={`Turn ${ask.owner.name} away`}
      description="Their account stays. They can sign in, read your answer and ask again later."
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" busy={busy} onClick={() => void save()}>
            Turn away
          </Button>
        </div>
      }
    >
      <TextArea
        label="What to tell them"
        value={reply}
        onChange={(event) => setReply(event.target.value)}
        rows={3}
        hint="They see this on their page."
        required
      />
    </Modal>
  );
}

/* ------------------------------------------------------------------------
 * Putting them in a group
 * ---------------------------------------------------------------------- */

interface CowChoice {
  readonly on: boolean;
  readonly sireName: string;
  readonly semenSource: SemenSource | "";
  readonly semenInventoryId: string;
  readonly withCalf: boolean;
}

function AddToGroupSheet({
  ask,
  board,
  onClose,
}: {
  readonly ask: Ask;
  readonly board: CustomersBoard;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const firstGroup = board.groups[0];
  const [groupId, setGroupId] = useState<string>(firstGroup?.id ?? "");
  const [service, setService] = useState<GroupService>("full");
  const [ownerPulls, setOwnerPulls] = useState(false);
  const group = board.groups.find((candidate) => candidate.id === groupId);
  const defaultDrop =
    ask.preferredOn ??
    (group === undefined ? new Date() : new Date(group.startsOn.getTime() - 86_400_000));
  const [dropOn, setDropOn] = useState(field(defaultDrop));
  const [pickUpOn, setPickUpOn] = useState("");
  const [breedingOn, setBreedingOn] = useState("");
  const [site, setSite] = useState("");
  const [reply, setReply] = useState("");
  const [choices, setChoices] = useState<Record<string, CowChoice>>(() =>
    Object.fromEntries(
      ask.owner.cows
        .filter((cow) => cow.status === "expected" || cow.status === "departed")
        .map((cow) => [
          cow.id,
          {
            // New ones ticked; cows from an earlier round only when picked.
            on: cow.status === "expected",
            sireName: "",
            semenSource: "",
            semenInventoryId: "",
            withCalf: cow.calf !== undefined,
          },
        ]),
    ),
  );
  const cows = ask.owner.cows.filter((cow) => choices[cow.id] !== undefined);
  const onSite = service === "on_site";

  function update(id: Ulid, patch: Partial<CowChoice>) {
    setChoices((current) => ({ ...current, [id]: { ...current[id]!, ...patch } }));
  }

  function save() {
    startTransition(async () => {
      const result = await putInGroup({
        requestId: ask.id,
        groupId,
        service,
        ownerPullsCidrs: ownerPulls,
        cows: cows
          .filter((cow) => choices[cow.id]?.on)
          .map((cow) => {
            const choice = choices[cow.id]!;
            return {
              animalId: cow.id,
              sireName: choice.sireName,
              semenSource: choice.semenSource,
              semenInventoryId: choice.semenSource === "stock" ? choice.semenInventoryId : "",
              calfId: choice.withCalf && cow.calf !== undefined ? cow.calf.id : "",
            };
          }),
        droppedOffOn: onSite ? "" : dropOn,
        pickUpOn: onSite ? "" : pickUpOn,
        breedingOn: onSite ? breedingOn : "",
        site: onSite ? site : "",
        reply,
      });
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `${ask.owner.name} is in ${group?.name ?? "the group"}`, tone: "success" });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title={`Add ${ask.owner.name} to a group`}
      description={`${SERVICE_LABELS[ask.kind]}, about ${ask.headCount} head. Their cows stay expected until you mark them arrived.`}
      onClose={onClose}
      size="wide"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {groupId === "" ? (
            <span className="mr-auto text-sm text-muted">
              There is no open group to add them to yet.
            </span>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} onClick={save} disabled={groupId === ""}>
            Add to group
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-density">
        {board.groups.length === 0 ? (
          <Callout tone="action" title="No open group">
            Make the next breeding group under Cattle, then come back.
          </Callout>
        ) : (
          <Select
            label="Group"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
            options={board.groups.map((choice) => ({
              value: choice.id,
              label: `${choice.name}, CIDRs in ${day(choice.startsOn)} (${choice.headCount} head so far)`,
            }))}
          />
        )}
        <Select
          label="What the farm does"
          value={service}
          onChange={(event) => setService(event.target.value as GroupService)}
          options={GROUP_SERVICES.map((value) => ({ value, label: GROUP_SERVICE_LABELS[value] }))}
        />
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
              label="Drop-off"
              type="date"
              value={dropOn}
              onChange={(event) => setDropOn(event.target.value)}
              required
            />
            <TextInput
              label="Pick-up"
              type="date"
              value={pickUpOn}
              onChange={(event) => setPickUpOn(event.target.value)}
              hint="If they said."
            />
          </div>
        )}

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold text-ink">Their cows</legend>
          {cows.length === 0 ? (
            <p className="text-density text-muted">
              No cows listed yet. They can add them from their page, or close this and use Add a cow
              for them.
            </p>
          ) : (
            cows.map((cow) => {
              const choice = choices[cow.id]!;
              return (
                <div
                  key={cow.id}
                  className="flex flex-col gap-2 rounded-density border border-rule p-3"
                >
                  <Checkbox
                    label={
                      cow.status === "departed" ? `${cowLine(cow)} (here before)` : cowLine(cow)
                    }
                    checked={choice.on}
                    onChange={(event) => update(cow.id, { on: event.target.checked })}
                  />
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
                            { value: "", label: "Pick later" },
                            ...board.straws.map((straw) => ({
                              value: straw.id,
                              label: `${straw.sireName} (${
                                straw.ownerName === undefined ? "" : `${straw.ownerName}'s, `
                              }${straw.strawsOnHand} on hand)`,
                            })),
                          ]}
                        />
                      ) : null}
                      {cow.calf === undefined ? null : (
                        <Checkbox
                          label={`Calf at side: ${cow.calf.tag}`}
                          checked={choice.withCalf}
                          onChange={(event) => update(cow.id, { withCalf: event.target.checked })}
                        />
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </fieldset>

        <TextArea
          label="Note to them"
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          rows={2}
          hint="Optional. They see it with the group's days."
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------
 * Customers without an account
 * ---------------------------------------------------------------------- */

function AddCustomerSheet({
  propertyId,
  onClose,
}: {
  readonly propertyId: Ulid;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  const [duplicates, setDuplicates] = useState<readonly Contact[] | undefined>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState<ServiceKind>("breeding");
  const [headCount, setHeadCount] = useState("");
  const [preferredOn, setPreferredOn] = useState("");
  const [notes, setNotes] = useState("");
  const [talkedBy, setTalkedBy] = useState<ContactMethod | "">("call");
  const [talkNote, setTalkNote] = useState("");
  const [error, setError] = useState<string | undefined>();

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    // The same check as the People form: someone already on the list with this
    // name or phone is not sent until the second press, which reads "Add anyway".
    if (duplicates === undefined) {
      const matches = findDuplicateContacts(
        { name, phones: [phone] },
        contacts.filter((contact) => contact.deletedAt === undefined),
        (contact) => ({ name: contact.name, phones: contact.phones.map((entry) => entry.number) }),
      );
      if (matches.length > 0) {
        setDuplicates(matches);
        return;
      }
    }
    startTransition(async () => {
      const result = await addCustomer({
        name,
        phone,
        email,
        kind,
        headCount,
        preferredOn,
        notes,
        talkedBy,
        talkNote,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: result.note ?? `Added ${name.trim()}`, tone: "success" });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title="Add a request"
      description="For somebody who hasn't made an account. If they sign up later, you can merge the two."
      onClose={onClose}
      size="wide"
    >
      <form onSubmit={save} className="flex flex-col gap-density">
        {duplicates === undefined ? null : (
          <Callout
            tone="danger"
            title={`${duplicates.length === 1 ? "Someone" : `${duplicates.length} people`} on the list look${duplicates.length === 1 ? "s" : ""} like this`}
          >
            {duplicates.map((contact) => contact.name).join(", ")} share this name or phone number.
            Check it is not the same person before you add them.
          </Callout>
        )}
        <div className="grid gap-density sm:grid-cols-2">
          <TextInput
            label="First and last name"
            hint="Untagged cattle go by the last name: the Haney blue tag cow."
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setDuplicates(undefined);
            }}
            autoComplete="off"
            required
          />
          <TextInput
            label="Phone (optional)"
            type="tel"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setDuplicates(undefined);
            }}
            autoComplete="off"
          />
          <TextInput
            label="Email (optional)"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
          />
          <Select
            label="What they need"
            value={kind}
            onChange={(event) => setKind(event.target.value as ServiceKind)}
            options={SERVICE_KINDS.map((value) => ({ value, label: SERVICE_LABELS[value] }))}
          />
          <TextInput
            label="About how many head"
            type="number"
            inputMode="numeric"
            min={1}
            value={headCount}
            onChange={(event) => setHeadCount(event.target.value)}
            required
          />
          <TextInput
            label="Would like to start (optional)"
            type="date"
            value={preferredOn}
            onChange={(event) => setPreferredOn(event.target.value)}
          />
        </div>
        <TextArea
          label={kind === "other" ? "What they need" : "Anything else (optional)"}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
        />
        <Select
          label="Have you talked to them?"
          value={talkedBy}
          onChange={(event) => setTalkedBy(event.target.value as ContactMethod | "")}
          options={[
            ...CONTACT_METHODS.map((value) => ({
              value,
              label: `Yes, ${CONTACT_METHOD_LABELS[value].toLowerCase()}`,
            })),
            { value: "", label: "Not yet" },
          ]}
          hint="Once you have, they go straight to Ready for a group."
        />
        {talkedBy === "" ? null : (
          <TextArea
            label="Note"
            value={talkNote}
            onChange={(event) => setTalkNote(event.target.value)}
            rows={2}
            hint="What you agreed: head, timing, calves. Only the farm sees this."
          />
        )}
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            {duplicates === undefined ? "Add customer" : "Add anyway"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CowSheet({
  owner,
  cow,
  onClose,
}: {
  readonly owner: OwnerCard;
  readonly cow?: OwnerCow | undefined;
  readonly onClose: () => void;
}) {
  return (
    <Modal
      title={cow === undefined ? `Add a cow for ${owner.name}` : `Change ${cowLabelOf(cow)}`}
      description="Only color is needed. She stays off pens and feed counts until you mark her arrived."
      onClose={onClose}
      size="wide"
    >
      <CowForm
        cow={cow}
        save={(input) => saveCustomerCow({ ...input, ownerId: owner.id })}
        remove={(id) => removeCustomerCow(owner.id, id)}
        onDone={onClose}
        removeLabel="Take her off their list"
      />
    </Modal>
  );
}

function cowLabelOf(cow: OwnerCow): string {
  return cow.tag === "No tag" ? (cow.color ?? "her") : cow.tag;
}

/* ------------------------------------------------------------------------
 * Cards
 * ---------------------------------------------------------------------- */

function OwnerDetails({ owner }: { readonly owner: OwnerCard }) {
  const [editing, setEditing] = useState<OwnerCow | "new" | undefined>();
  return (
    <div className="flex flex-col gap-1 text-density text-ink">
      <p className="flex flex-wrap gap-2">
        {owner.phones.map((phone) => (
          <span key={phone} className="flex flex-wrap gap-2">
            <a className={buttonClass("secondary")} href={`tel:${phone}`}>
              Call {phone}
            </a>
            <a className={buttonClass("secondary")} href={`sms:${phone}`}>
              Text
            </a>
          </span>
        ))}
        {owner.emails.map((email) => (
          <a key={email} className={LINK} href={`mailto:${email}`}>
            {email}
          </a>
        ))}
      </p>
      {owner.cows.length === 0 ? (
        <p className="text-sm text-muted">No cows listed yet.</p>
      ) : (
        <details>
          <summary className="cursor-pointer text-sm text-muted">
            {owner.cows.length} {owner.cows.length === 1 ? "cow" : "cows"} listed
          </summary>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {owner.cows.map((cow) => (
              <li key={cow.id} className="flex flex-wrap items-baseline gap-x-2">
                <span>
                  {cowLine(cow)}
                  {cow.calf === undefined ? null : <> · calf {cow.calf.tag}</>}
                  {cow.status === "expected" ? null : <> · {cow.status}</>}
                </span>
                {cow.editable ? (
                  <button type="button" className={LINK} onClick={() => setEditing(cow)}>
                    Change
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div>
        <Button variant="secondary" onClick={() => setEditing("new")}>
          Add a cow for them
        </Button>
      </div>
      {editing === undefined ? null : (
        <CowSheet
          owner={owner}
          cow={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

function MergeCallout({
  owner,
  mayMerge,
}: {
  readonly owner: OwnerCard;
  readonly mayMerge: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const match = owner.match;
  if (match === undefined) return null;

  async function merge() {
    // The button says Merge, not Delete. The sign-up's record goes to Trash,
    // and everything it held is moved onto the existing owner first.
    const cows =
      owner.cows.length === 0
        ? ""
        : `, ${owner.cows.length} listed cow${owner.cows.length === 1 ? "" : "s"}`;
    const ok = await confirm({
      tier: "standard",
      action: "Merge",
      recordName: owner.name,
      entity: "new sign-up",
      dependents: [],
      consequence: `Their login, asks, contact log${cows} move to ${match!.existingName}, and their details are added to that card. The duplicate goes to Trash.`,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await mergeOwner(owner.id, match!.existingId);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `Merged into ${match!.existingName}`, tone: "success" });
      router.refresh();
    });
  }

  return (
    <Callout
      tone="action"
      title={`Looks like ${match.existingName}`}
      actions={
        mayMerge ? (
          <Button variant="secondary" busy={busy} onClick={() => void merge()}>
            Merge into {match.existingName}
          </Button>
        ) : undefined
      }
    >
      Same {match.why} as an owner you already have. Merge only once you've checked it's them: they
      would then see that owner's cattle.
    </Callout>
  );
}

function AskCard({
  ask,
  board,
  now,
  mayMerge,
}: {
  readonly ask: Ask;
  readonly board: CustomersBoard;
  readonly now: Date;
  readonly mayMerge: boolean;
}) {
  const [sheet, setSheet] = useState<"contacted" | "missed" | "away" | "group" | undefined>();
  const tries = ask.owner.log.filter((entry) => entry.requestId === ask.id && !entry.reached);
  const reached = ask.owner.log.find((entry) => entry.requestId === ask.id && entry.reached);
  const waiting = ask.status === "requested";

  return (
    <article className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold text-ink">{ask.owner.name}</h3>
        <span className="flex flex-wrap gap-2">
          <Pill tone={ask.owner.returning ? "neutral" : "action"}>
            {ask.owner.returning ? "Returning" : "New"}
          </Pill>
          {waiting ? <Pill tone="action">Waiting {daysAgo(ask.createdAt, now)}</Pill> : null}
        </span>
      </header>
      <p className="text-density text-ink">
        {SERVICE_LABELS[ask.kind]}, about {ask.headCount} head
        {ask.preferredOn === undefined ? null : <>, would like to start {day(ask.preferredOn)}</>}
      </p>
      {ask.notes === undefined ? null : (
        <p className="whitespace-pre-line text-sm text-ink">&ldquo;{ask.notes}&rdquo;</p>
      )}
      <OwnerDetails owner={ask.owner} />
      <MergeCallout owner={ask.owner} mayMerge={mayMerge} />
      {tries.length === 0 ? null : (
        <p className="text-sm text-muted">
          {tries.length} {tries.length === 1 ? "try" : "tries"}, last {day(tries[0]!.at)}
          {tries[0]!.note === undefined ? null : <>: {tries[0]!.note}</>}
        </p>
      )}
      {reached === undefined ? null : (
        <p className="text-sm text-ink">
          <span className="text-muted">
            {CONTACT_METHOD_LABELS[reached.method]} {day(reached.at)}
            {reached.byName === undefined ? "" : ` by ${reached.byName}`}:
          </span>{" "}
          {reached.note ?? "No note."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {waiting ? (
          <>
            <Button variant="primary" onClick={() => setSheet("contacted")}>
              Mark contacted
            </Button>
            <Button variant="secondary" onClick={() => setSheet("missed")}>
              Couldn&apos;t reach
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => setSheet("group")}>
            Add to group
          </Button>
        )}
      </div>
      {/* Kept apart from the buttons that move them along, and in red words
          rather than a button, so it is never the one tapped by mistake. */}
      <div className="flex justify-end border-t border-rule pt-2">
        <button
          type="button"
          onClick={() => setSheet("away")}
          className="inline-flex min-h-target items-center px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          Turn away
        </button>
      </div>
      {sheet === "contacted" || sheet === "missed" ? (
        <ContactSheet
          ask={ask}
          reached={sheet === "contacted"}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet === "away" ? <TurnAwaySheet ask={ask} onClose={() => setSheet(undefined)} /> : null}
      {sheet === "group" ? (
        <AddToGroupSheet ask={ask} board={board} onClose={() => setSheet(undefined)} />
      ) : null}
    </article>
  );
}

function PastCard({ ask }: { readonly ask: Ask }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule py-2 last:border-b-0">
      <span className="text-density text-ink">
        {ask.owner.name}: {SERVICE_LABELS[ask.kind]}, about {ask.headCount} head
        {ask.reply === undefined ? null : (
          <span className="text-muted"> · &ldquo;{ask.reply}&rdquo;</span>
        )}
      </span>
      <Pill
        tone={ask.status === "approved" ? "calm" : ask.status === "declined" ? "danger" : "neutral"}
      >
        {STATUS_LABELS[ask.status]}
      </Pill>
    </li>
  );
}

export function CustomersScreen({
  propertyId,
  board,
  mayMerge,
  unavailable,
  now,
}: {
  readonly propertyId: Ulid;
  readonly board: CustomersBoard;
  readonly mayMerge: boolean;
  readonly unavailable: boolean;
  readonly now: Date;
}) {
  const [adding, setAdding] = useState(false);
  const asks: Ask[] = board.owners.flatMap((owner) => owner.asks.map((ask) => ({ ...ask, owner })));
  const oldestFirst = (a: Ask, b: Ask) =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  const toContact = asks.filter((ask) => ask.status === "requested").sort(oldestFirst);
  const ready = asks.filter((ask) => ask.status === "contacted").sort(oldestFirst);
  const past = asks
    .filter((ask) => ask.status !== "requested" && ask.status !== "contacted")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 30);

  return (
    <>
      <PageHeader
        title="Requests"
        subtitle="Breeding and boarding asks from customers. Call each one, then put their cows in a group. The people themselves are in People."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add a request
          </Button>
        }
      />
      {adding ? (
        <AddCustomerSheet propertyId={propertyId} onClose={() => setAdding(false)} />
      ) : null}

      <div className="mt-6 flex flex-col gap-10">
        {unavailable ? (
          <Callout tone="danger" title="Could not reach the farm's records">
            Try again in a minute.
          </Callout>
        ) : null}

        <Section
          title="To contact"
          description="New sign-ups and new asks, oldest first. Mark each one once you've talked to them."
        >
          {toContact.length === 0 ? (
            <EmptyState
              title="Nobody to call"
              detail="New sign-ups and asks show up here. Somebody who called instead? Use Add a request."
            />
          ) : (
            <div className="flex flex-col gap-4">
              {toContact.map((ask) => (
                <AskCard key={ask.id} ask={ask} board={board} now={now} mayMerge={mayMerge} />
              ))}
            </div>
          )}
        </Section>

        <Section
          title="Ready for a group"
          description="You've talked to them. Add them to a group, or turn them away."
        >
          {ready.length === 0 ? (
            <EmptyState
              title="Nobody waiting on a group"
              detail="Customers you've contacted show up here."
            />
          ) : (
            <div className="flex flex-col gap-4">
              {ready.map((ask) => (
                <AskCard key={ask.id} ask={ask} board={board} now={now} mayMerge={mayMerge} />
              ))}
            </div>
          )}
        </Section>

        {past.length === 0 ? null : (
          <Section title="Lately">
            <ul className="flex flex-col">
              {past.map((ask) => (
                <PastCard key={ask.id} ask={ask} />
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}
