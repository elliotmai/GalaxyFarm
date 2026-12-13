"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { isDialable, type Contact, type Ulid } from "@galaxy-farm/core";
import { ownerDropDay } from "@galaxy-farm/module-cattle";
import {
  Button,
  Callout,
  EmptyState,
  ReadState,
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
  AnimalFace,
  faceOf,
} from "@galaxy-farm/ui";

import { Check } from "@phosphor-icons/react/dist/ssr";

import { CowForm } from "@/app/_components/cow-form";
import { TryAgain } from "@/app/_components/keep-last-good";
import { CustomerDraftButtons } from "@/app/_components/customer-draft";
import {
  DropOffForm,
  type DropCow,
  type DropOffValues,
  type DropStraw,
} from "@/app/(admin)/admin/cattle/_shared/drop-off-form";
import { askReplyDraft } from "@/lib/customer-draft";
import { useRecords } from "@/lib/local/use-records";
import { useLastGood } from "@/lib/use-last-good";
import { findDuplicateContacts } from "@/lib/contact-duplicates";
import type { CustomersBoard, OwnerCard } from "@/lib/customer-flow-store";
import type { OwnerCow } from "@/lib/owner-cattle-store";
import {
  CONTACT_METHOD_LABELS,
  CONTACT_METHODS,
  GROUP_SERVICES,
  GROUP_SERVICE_LABELS,
  SERVICE_KINDS,
  SERVICE_LABELS,
  STATUS_LABELS,
  type ContactMethod,
  type GroupService,
  type ServiceKind,
  type ServiceRequest,
} from "@/lib/service-requests";

import {
  addCustomer,
  mergeOwner,
  putInGroup,
  setAskService,
  recordContact,
  removeCustomerCow,
  saveCustomerCow,
  turnAway,
} from "./customer-actions";

import { formatPhone, phoneHref } from "@/lib/phone-format";
const LINK =
  "relative before:absolute before:-inset-y-3 before:-inset-x-1 before:content-[''] font-semibold text-action underline-offset-4 hover:underline";

/**
 * The three steps of one request, in order (redesign: pain 6). Each is true
 * from the records the screen already has: contacted once the farm has tried
 * or reached them, matched once the owner is a person on file with cattle or a
 * return visit, in a group once the ask is approved.
 */
const STEPS = ["Contacted", "Matched", "In a group"] as const;

function stepsDone(ask: Ask): readonly boolean[] {
  // Contacted is the status the buttons move the ask on from, so the bar and
  // the buttons agree.
  const contacted = ask.status !== "requested";
  const matched = ask.owner.cows.length > 0 || ask.owner.returning;
  const inGroup = ask.status === "approved";
  return [contacted, matched && contacted, inGroup];
}

function StepBar({ ask }: { readonly ask: Ask }) {
  const done = stepsDone(ask);
  const current = done.lastIndexOf(true) + 1;
  return (
    <ol aria-label="Where this request is" className="flex flex-wrap gap-2">
      {STEPS.map((label, index) => {
        const on = done[index] === true;
        return (
          <li
            key={label}
            aria-current={index === current ? "step" : undefined}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${
              on ? "border-ok bg-ok-tint text-ok" : "border-rule text-muted"
            }`}
          >
            <span aria-hidden className="tabular-nums">
              {on ? <Check weight="bold" aria-hidden focusable="false" /> : index + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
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

/**
 * One listed cow on her owner's card. Customer cattle lead with the tag, and
 * the name she was given follows it ("Tag 12, Bessie"), so a cow just added
 * shows her name. With no tag, her name leads in the tag's place.
 */
export function cowLine(cow: OwnerCow): string {
  const bits = [cow.color, cow.breed].filter(Boolean).join(" ");
  const born = cow.born === undefined ? undefined : `born ${new Date(cow.born).getFullYear()}`;
  const untagged = cow.tag === "No tag";
  const tag = untagged ? (cow.name ?? "No tag") : `Tag ${cow.tag}`;
  const name = untagged ? undefined : cow.name;
  return [tag, name, bits || undefined, cow.identification, born].filter(Boolean).join(", ");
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

/**
 * Putting them in a group (request path of the one drop-off form). The group
 * is chosen here; the cows, service, CIDR, days, site and reply come from the
 * shared `DropOffForm`, the same fields the group's Add owner saves.
 */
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
  const formId = useId();
  const firstGroup = board.groups[0];
  const [groupId, setGroupId] = useState<string>(firstGroup?.id ?? "");
  const group = board.groups.find((candidate) => candidate.id === groupId);
  const defaultDrop =
    ask.preferredOn ??
    (group === undefined ? new Date() : new Date(group.startsOn.getTime() - 86_400_000));
  const cows: DropCow[] = ask.owner.cows
    .filter((cow) => cow.status === "expected" || cow.status === "departed")
    .map((cow) => ({
      id: cow.id,
      label: cowLabelOf(cow),
      sub: cow.status === "departed" ? `${cowLine(cow)} · here before` : cowLine(cow),
      // New ones ticked; cows from an earlier round only when picked.
      defaultOn: cow.status === "expected",
      mark: cow.mark,
      calf:
        cow.calf === undefined
          ? undefined
          : {
              id: cow.calf.id,
              label: `${cow.calf.tag === "No tag" ? "calf" : `Tag ${cow.calf.tag}`}`,
            },
    }));
  const straws: DropStraw[] = board.straws.map((straw) => ({
    id: straw.id,
    sireName: straw.sireName,
    strawsOnHand: straw.strawsOnHand,
    ...(straw.ownerName === undefined ? {} : { ownerName: straw.ownerName }),
  }));

  function save(values: DropOffValues) {
    startTransition(async () => {
      const result = await putInGroup({
        requestId: ask.id,
        groupId,
        service: values.service,
        ownerPullsCidrs: values.ownerPullsCidrs,
        cows: values.cows.map((cow) => ({
          animalId: cow.animalId,
          sireName: cow.sireName,
          semenSource: cow.semenSource,
          semenInventoryId: cow.semenInventoryId,
          calfId: cow.calfId,
        })),
        head: values.head,
        droppedOffOn: values.droppedOffOn,
        pickUpOn: values.pickUpOn,
        breedingOn: values.breedingOn,
        site: values.site,
        reply: values.reply,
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
          <Button
            type="submit"
            form={formId}
            variant="primary"
            busy={busy}
            disabled={groupId === ""}
            why={"Pick a group"}
          >
            Add to group
          </Button>
        </div>
      }
    >
      {board.groups.length === 0 ? (
        <Callout tone="action" title="No open group">
          Make the next breeding group under Cattle, then come back.
        </Callout>
      ) : (
        <DropOffForm
          formId={formId}
          cows={cows}
          straws={straws}
          defaultDrop={field(defaultDrop)}
          {...(group === undefined ? {} : { ownerDropDay: field(ownerDropDay(group)) })}
          defaultHead={Math.max(1, cows.filter((cow) => cow.defaultOn).length)}
          defaultService={ask.service}
          showReply
          requestedHead={ask.headCount}
          onSubmit={save}
          above={
            <Select
              label="Group"
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
              options={board.groups.map((choice) => ({
                value: choice.id,
                label: `${choice.name}, CIDRs in ${day(choice.startsOn)} (${choice.headCount} head so far)`,
              }))}
            />
          }
        />
      )}
    </Modal>
  );
}

/**
 * What a breeding ask is for, changed by the farm after the customer sent it
 * (decision 60). Putting them in a group starts from this choice.
 */
function AskService({ ask }: { readonly ask: Ask }) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  if (ask.kind !== "breeding") return null;

  function change(value: GroupService) {
    startTransition(async () => {
      const result = await setAskService(ask.id, value);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `Service set to ${GROUP_SERVICE_LABELS[value]}`, tone: "success" });
      router.refresh();
    });
  }

  return (
    <Select
      label="Service"
      value={ask.service ?? "full"}
      disabled={busy}
      onChange={(event) => change(event.target.value as GroupService)}
      options={GROUP_SERVICES.map((value) => ({ value, label: GROUP_SERVICE_LABELS[value] }))}
    />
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
        {owner.phones.map((phone) =>
          // A box with no number in it ("n/a") is read, not dialed.
          isDialable(phone) ? (
            <span key={phone} className="flex flex-wrap gap-2">
              <a className={buttonClass("secondary")} href={phoneHref("tel", phone)}>
                Call {formatPhone(phone)}
              </a>
              <a className={buttonClass("secondary")} href={phoneHref("sms", phone)}>
                Text
              </a>
            </span>
          ) : (
            <span key={phone} className="self-center">
              {phone}
            </span>
          ),
        )}
        {owner.emails.map((email) => (
          <a
            key={email}
            className={`${LINK} inline-flex min-h-11 items-center`}
            href={`mailto:${email}`}
          >
            {email}
          </a>
        ))}
      </p>
      {owner.cows.length === 0 ? (
        <p className="text-sm text-muted">No cows listed yet.</p>
      ) : (
        // Open while a cow is still expected: the one just added is the thing
        // to check, and her name is on the line under the count.
        <details open={owner.cows.some((cow) => cow.status === "expected")}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-muted">
            {owner.cows.length} {owner.cows.length === 1 ? "cow" : "cows"} listed
          </summary>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {owner.cows.map((cow) => (
              <li key={cow.id} className="flex flex-wrap items-center gap-x-2">
                <AnimalFace {...faceOf(cow.mark, cowLabelOf(cow))} size="sm" />
                <span>
                  {cowLine(cow)}
                  {cow.calf === undefined ? null : <> · calf {cow.calf.tag}</>}
                  {cow.status === "expected" ? null : <> · {cow.status}</>}
                </span>
                {cow.editable ? (
                  <button
                    type="button"
                    className={`${LINK} inline-flex min-h-11 items-center`}
                    onClick={() => setEditing(cow)}
                  >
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

/**
 * The reply to an open ask, for Eli to send (drafts only). It names what was
 * asked, the service chosen for a breeding ask, and what happens next.
 */
function AskDraft({ ask }: { readonly ask: Ask }) {
  const draft = askReplyDraft({
    ownerName: ask.owner.name,
    kind: ask.kind,
    headCount: ask.headCount,
    startsOn: ask.preferredOn === undefined ? undefined : day(ask.preferredOn),
    service: ask.service,
    waiting: ask.status === "requested",
  });
  return (
    <details className="group rounded-density border border-rule">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-action focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
        Draft a reply
      </summary>
      <div className="px-3 pb-3">
        <CustomerDraftButtons email={ask.owner.emails[0]} draft={draft} />
      </div>
    </details>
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
      <StepBar ask={ask} />
      <p className="text-density text-ink">
        {SERVICE_LABELS[ask.kind]}, about {ask.headCount} head
        {ask.preferredOn === undefined ? null : <>, would like to start {day(ask.preferredOn)}</>}
      </p>
      <AskService ask={ask} />
      {ask.notes === undefined ? null : (
        <p className="whitespace-pre-line text-sm text-ink">&ldquo;{ask.notes}&rdquo;</p>
      )}
      <OwnerDetails owner={ask.owner} />
      <MergeCallout owner={ask.owner} mayMerge={mayMerge} />
      <AskDraft ask={ask} />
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
      {/* The next step is always the last thing on the card: one primary
          button and the way out beside it. Turning away sits above, in red
          words, apart from the buttons that move the request along. */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setSheet("away")}
          className="inline-flex min-h-11 items-center px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          Turn away
        </button>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-rule pt-3">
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
  board: latestBoard,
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
  // A refresh that failed keeps the asks that were on screen.
  const board = useLastGood(latestBoard, unavailable);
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

  const lists = (
    <>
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
    </>
  );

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
        {/* "Nobody to call" is only true of a read that worked: a failed one says so, once. */}
        <ReadState
          state={unavailable ? "failed" : "ready"}
          what="the requests"
          retry={<TryAgain />}
          isEmpty={asks.length === 0}
          empty={lists}
        >
          {lists}
        </ReadState>
      </div>
    </>
  );
}
