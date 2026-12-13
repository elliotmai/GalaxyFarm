"use client";

import { useMemo, useState, useTransition } from "react";

import { BreederLinkSection } from "@/app/(admin)/admin/cattle/group/_components/breeder-link-section";
import {
  Button,
  Callout,
  Card,
  EmptyState,
  Modal,
  Pill,
  PlusIcon,
  ReadState,
  Section,
  Select,
  TextInput,
  useConfirmDelete,
  useToast,
  SearchSelect,
} from "@galaxy-farm/ui";
import {
  INVITATION_DAYS,
  ROLES,
  type AccountState,
  type Role,
  type Contact,
  type Ulid,
  type User,
} from "@galaxy-farm/core";

import {
  deletePerson,
  editPerson,
  invitePerson,
  resendInvitation,
  restorePerson,
  sendTestEmail,
  setPersonActive,
  type ActionResult,
} from "@/app/(admin)/admin/settings/_components/user-actions";
import { TryAgain } from "@/app/_components/keep-last-good";
import { formatDay, utcDayInput } from "@/lib/date-input";
import { useRecords } from "@/lib/local/use-records";
import { useLastGood } from "@/lib/use-last-good";

/**
 * The people on the farm (spec §4.3, §7 `/admin/settings`).
 *
 * The one screen in this app that does not read from the device. `users`
 * carries password hashes and invitation tokens, so §4.3 keeps the table off
 * devices entirely and the server refuses to sync it by name — which means
 * everything here goes through a server action and the page re-reads
 * afterwards. Slower than the rest of the app, and correct: this is a screen
 * somebody opens twice a year from the house, not one they use in a barn.
 *
 * Adding somebody never sets their password. The account is created without
 * one and carries a single-use link instead; they choose their own on the way
 * in. The link is emailed to them, and shown here exactly once, because only
 * its hash is kept.
 *
 * **Both, rather than either.** The email is the convenience and the shown
 * link is the guarantee: Resend can be unreachable, a sender domain can be
 * unverified, an address can be wrong by a letter — and in every one of those
 * cases the account has already been created and somebody still has to be able
 * to get in. So the box says which of the two happened.
 *
 * One row per person — name, one line, one chip — and every action on them
 * (edit, reset, test email, switch off, delete) in the side panel the row
 * opens. Five buttons on every row was a wall of "ghost" text on a laptop and
 * a stack of them on a phone.
 */

const ROLE_LABELS: Readonly<Record<Role, string>> = {
  owner: "Owner — everything, including managing people",
  member: "Member — full records, no people or purging",
  customer: "Customer — their own animals only",
  housesitter: "Housesitter — care guide and chores, for a set window",
  kiosk: "Kiosk — a barn screen rather than a person",
  breeder: "Breeder — heats, breedings and feeding for the breeding group, on a link",
};

/**
 * A kiosk is provisioned by pairing (spec §4.4, Settings → Kiosk devices), not
 * by an emailed invitation — a barn screen has no inbox to send one to, and
 * `kioskDevices` carries its own token, never a password. `kiosk` stays a
 * `Role` (§4.3's capability table still needs it) and stays a key in every map
 * above (TypeScript requires the coverage) — it is only missing from the
 * dropdown a person is invited through.
 */
// A breeder is on a link (the Breeders section below, or the breeding group
// screen), not an account, for
// the same reason: nothing to invite.
const INVITABLE_ROLES = ROLES.filter((role) => role !== "kiosk" && role !== "breeder");

const ROLE_SHORT: Readonly<Record<Role, string>> = {
  owner: "Owner",
  member: "Member",
  customer: "Customer",
  housesitter: "Housesitter",
  kiosk: "Kiosk",
  breeder: "Breeder",
};

const STATE_LABELS: Readonly<Record<AccountState, string>> = {
  active: "Signed up",
  invited: "Invited",
  "invitation-expired": "Invitation lapsed",
  deactivated: "Switched off",
};

const STATE_TONES: Readonly<Record<AccountState, "calm" | "action" | "danger" | "neutral">> = {
  active: "calm",
  invited: "action",
  "invitation-expired": "danger",
  deactivated: "neutral",
};

export interface PersonRow {
  readonly user: User;
  readonly state: AccountState;
}

interface Draft {
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly accessFrom: string;
  readonly accessTo: string;
  /** A customer's own contact: their animals are the ones it owns. */
  readonly contactId: string;
}

const BLANK: Draft = {
  name: "",
  email: "",
  role: "member",
  accessFrom: "",
  accessTo: "",
  contactId: "",
};

const dateInput = (value: Date | undefined): string =>
  value === undefined ? "" : value.toISOString().slice(0, 10);

/** An access window's end: a calendar day kept as UTC midnight, so read in UTC. */
const formatWindowDay = (value: Date | undefined): string =>
  value === undefined ? "—" : formatDay(utcDayInput(value));

const formatDate = (value: Date | undefined): string =>
  value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

export function PeopleScreen({
  propertyId,
  people: latestPeople,
  deleted: latestDeleted,
  actorId,
  unavailable = false,
}: {
  readonly propertyId: Ulid;
  readonly people: readonly PersonRow[];
  readonly deleted: readonly PersonRow[];
  readonly actorId: Ulid;
  /** The database could not be reached, so the rows handed in are not the truth. */
  readonly unavailable?: boolean;
}) {
  // A refresh that failed keeps the list that was on screen.
  const people = useLastGood(latestPeople, unavailable);
  const deleted = useLastGood(latestDeleted, unavailable);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const [pending, startTransition] = useTransition();

  const [editing, setEditing] = useState<PersonRow | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  /**
   * The one thing on this screen that cannot be looked up again.
   *
   * Held in state rather than toasted, because a toast disappears after five
   * seconds and this is the only time the link exists — the row keeps a hash
   * of it and nothing else.
   */
  const [link, setLink] = useState<
    | {
        readonly url: string;
        readonly message: string;
        /** What became of the emailed copy, shown inside the same box. */
        readonly email?: { readonly ok: boolean; readonly detail: string } | undefined;
      }
    | undefined
  >();

  /**
   * A caveat on something that worked, or the reason something did not.
   *
   * A box rather than a toast because both are longer than a toast should
   * hold and both are things somebody acts on: the failures name a variable
   * or quote Resend, and the one caveat says an email that reported itself
   * sent will only actually arrive for one address. Five seconds is not
   * enough time to read either, let alone act on it.
   */
  const [note, setNote] = useState<
    | { readonly tone: "action" | "danger"; readonly title: string; readonly detail: string }
    | undefined
  >();

  function run(action: () => Promise<ActionResult>, onDone?: () => void) {
    setNote(undefined);
    startTransition(async () => {
      const result = await action();

      if (!result.ok) {
        if (result.field === undefined) show({ message: result.error, tone: "danger" });
        else setErrors({ [result.field]: result.error });
        return;
      }

      setErrors({});
      if (result.link === undefined) show({ message: result.message, tone: "success" });
      else setLink({ url: result.link, message: result.message, email: result.email });
      onDone?.();
    });
  }

  /**
   * Send one real email, and keep whatever came back on screen.
   *
   * Not routed through `run`: this is the one action whose *failure* is the
   * useful outcome as often as its success. Resend's own words — an
   * unverified domain, a key that has been revoked — are what somebody needs
   * in front of them while they go and fix it, and a danger toast takes them
   * away after five seconds.
   */
  function testEmail(row: PersonRow) {
    setNote(undefined);
    startTransition(async () => {
      const result = await sendTestEmail(row.user.id);

      if (!result.ok) {
        setNote({
          tone: "danger",
          title: `Nothing sent to ${row.user.email}`,
          detail: result.error,
        });
        return;
      }

      show({ message: result.message, tone: "success" });
      if (result.email !== undefined) {
        setNote({ tone: "action", title: "Sent, with one catch", detail: result.email.detail });
      }
    });
  }

  function startInvite() {
    setEditing(undefined);
    setDraft(BLANK);
    setErrors({});
  }

  function startEdit(row: PersonRow) {
    setEditing(row);
    setDraft({
      name: row.user.name,
      email: row.user.email,
      role: row.user.role,
      accessFrom: dateInput(row.user.accessFrom),
      accessTo: dateInput(row.user.accessTo),
      contactId: row.user.contactId ?? "",
    });
    setErrors({});
  }

  function save() {
    if (draft === undefined) return;

    if (editing === undefined) {
      run(
        () =>
          invitePerson({
            name: draft.name,
            email: draft.email,
            role: draft.role,
            accessFrom: draft.accessFrom,
            accessTo: draft.accessTo,
            contactId: draft.contactId,
          }),
        () => setDraft(undefined),
      );
      return;
    }

    run(
      () =>
        editPerson(editing.user.id, {
          name: draft.name,
          role: draft.role,
          accessFrom: draft.accessFrom,
          accessTo: draft.accessTo,
        }),
      () => {
        setDraft(undefined);
        setEditing(undefined);
      },
    );
  }

  async function remove(row: PersonRow) {
    const confirmed = await confirmDelete({
      // Typed tier: a person is an aggregate root, and everything they did on
      // this farm — every treatment logged, every chore ticked — names them by
      // id (§4.5 clause 3).
      tier: "typed",
      recordName: row.user.name,
      entity: "person",
      dependents: [
        {
          entity: "History",
          label: "Everything they recorded, and every chore they ticked off",
          effect: "detached",
        },
      ],
      consequence:
        "The account stops working immediately and any invitation with it. What they recorded stays, still under their name, and the account can be restored below.",
    });
    if (!confirmed) return;

    run(() => deletePerson(row.user.id), undefined);
  }

  /**
   * Issue a fresh link.
   *
   * Confirmed when there is a password to lose. §4.5 clause 3 covers the
   * irreversible non-deletes as well as the deletes, and this is one: the
   * password they have been using stops working the moment this returns, and
   * the only way back is the link that comes out of it. For somebody who never
   * accepted there is nothing to lose, so it just runs.
   */
  async function reissue(row: PersonRow) {
    if (row.state === "active") {
      const confirmed = await confirmDelete({
        tier: "elevated",
        recordName: row.user.name,
        entity: "password",
        action: "Reset it",
        dependents: [],
        consequence:
          "Their current password stops working straight away, and they cannot sign in until they have used the new link. It is emailed to them, and shown to you once in case it does not arrive.",
      });
      if (!confirmed) return;
    }

    run(() => resendInvitation(row.user.id));
  }

  /** The one muted line under a name: role, address, and the one date that matters. */
  function lineFor(row: PersonRow): string {
    return [
      ROLE_SHORT[row.user.role],
      row.user.email,
      row.user.role === "housesitter"
        ? `${formatWindowDay(row.user.accessFrom)} to ${formatWindowDay(row.user.accessTo)}`
        : row.state === "invited" && row.user.inviteExpiresAt !== undefined
          ? `Link good until ${formatDate(row.user.inviteExpiresAt)}`
          : row.state === "active"
            ? row.user.lastSignedInAt === undefined
              ? "Never signed in"
              : `Last in ${formatDate(row.user.lastSignedInAt)}`
            : undefined,
    ]
      .filter((part) => part !== undefined)
      .join(" · ");
  }

  /** Close the panel, then act — so a confirmation or a link box is never under it. */
  function fromPanel(act: () => void) {
    setDraft(undefined);
    setEditing(undefined);
    act();
  }

  const housesitting = draft?.role === "housesitter";
  const contactQuery = useMemo(() => ({ propertyId }), [propertyId]);
  const contacts = useRecords<Contact>("contacts", contactQuery).records.filter((contact) =>
    contact.tags.includes("customer"),
  );

  return (
    <div className="flex flex-col gap-density">
      <Section
        title="People"
        description="Everyone who can sign in. Adding somebody emails them a single-use link to choose their own password, and shows you the link once in case the email does not land."
        actions={
          <Button
            variant="primary"
            disabled={pending || unavailable}
            aria-describedby={unavailable ? "people-unread" : undefined}
            onClick={startInvite}
          >
            <PlusIcon />
            Add person
          </Button>
        }
      >
        {note === undefined ? null : (
          // `break-words`: a Resend failure quotes its own JSON body, and one
          // long unbroken token would push the line past the width of a phone.
          <p
            className={`flex flex-wrap items-center gap-x-2 break-words text-sm ${note.tone === "danger" ? "text-danger" : "text-action"}`}
          >
            <span className="min-w-0 break-words">
              <strong>{note.title}.</strong> {note.detail}
            </span>
            <button
              type="button"
              onClick={() => setNote(undefined)}
              className="inline-flex min-h-target items-center font-semibold underline underline-offset-2"
            >
              Dismiss
            </button>
          </p>
        )}
        {link === undefined ? null : (
          <Callout
            // Danger when the email did not go: the link is no longer a
            // convenience copy, it is the only way that person gets in, and
            // the box has to look different from the one that means "done".
            tone={link.email?.ok === false ? "danger" : "action"}
            title={
              link.email?.ok === false
                ? "Not emailed — copy the link now"
                : "Emailed to them. Copy the link too, just in case"
            }
            actions={
              <>
                <Button
                  variant="primary"
                  onClick={() => void navigator.clipboard?.writeText(link.url)}
                >
                  Copy
                </Button>
                <Button onClick={() => setLink(undefined)}>Done</Button>
              </>
            }
          >
            <p>{link.message}</p>
            {link.email === undefined ? null : (
              // `break-words`: a Resend failure quotes its own JSON body, and
              // one long unbroken token would push the box past a phone.
              <p className="mt-2 break-words font-semibold">{link.email.detail}</p>
            )}
            {/*
              Selectable and wrapping. Somebody is going to paste this into a
              text message on a phone, and a link that overflows its box is a
              link they copy half of.
            */}
            <code className="mt-2 block break-all rounded-density bg-canvas/40 p-2 text-sm">
              {link.url}
            </code>
            <p className="mt-2">
              Works once, lapses in {INVITATION_DAYS} days, and is shown only now. Lost it? Issue a
              new one.
            </p>
          </Callout>
        )}

        {/*
          Empty and "could not be read" both arrive as no rows, and one of them
          would have somebody adding an account that already exists. So the
          empty state waits for a read that worked, and adding is off until then.
        */}
        <ReadState
          id="people-unread"
          state={unavailable ? "failed" : "ready"}
          what="the people list"
          failedNote="Adding a person is off until it loads."
          retry={<TryAgain />}
          isEmpty={people.length === 0}
          empty={
            <EmptyState
              title="Nobody but you"
              detail="Everyone gets a role; a housesitter gets a window as well."
              action={
                <Button variant="primary" onClick={startInvite}>
                  Add the first person
                </Button>
              }
            />
          }
        >
          <ul
            aria-label="People who can sign in"
            className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
          >
            {people.map((row) => (
              <li key={row.user.id}>
                <button
                  type="button"
                  onClick={() => startEdit(row)}
                  aria-label={`Manage ${row.user.name}`}
                  className="flex min-h-[60px] w-full min-w-0 items-center gap-3 py-2 pl-4 pr-3 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-semibold">
                      {row.user.name}
                      {row.user.id === actorId ? (
                        <span className="ml-2 text-sm font-normal text-muted">(you)</span>
                      ) : null}
                    </span>
                    <span className="truncate text-sm text-muted">{lineFor(row)}</span>
                  </span>
                  {/* By exception: a signed-up account is the ordinary case. */}
                  {row.state === "active" ? null : (
                    <Pill tone={STATE_TONES[row.state]} dot={row.state === "invitation-expired"}>
                      {STATE_LABELS[row.state]}
                    </Pill>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </ReadState>
      </Section>

      {/*
        A breeder is somebody too, so they are added here as well as on the
        breeding group screen. They never get an account: a link is the whole
        of their way in, and stopping it is the whole of taking it away.
      */}
      <BreederLinkSection
        title="Breeders"
        description="Dad, or whoever breeds the group. They don't sign in: they get a link that opens mark bred, needs bred, log a heat and the feeding, and nothing else on the farm."
      />

      {deleted.length === 0 ? null : (
        <Section
          title="Deleted accounts"
          description="Kept so what they recorded still has a name on it."
        >
          <Card>
            <ul className="flex flex-col divide-y divide-rule">
              {deleted.map((row) => (
                <li key={row.user.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-ink">{row.user.name}</span>
                    <span className="truncate text-sm text-muted">{row.user.email}</span>
                  </span>
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => run(() => restorePerson(row.user.id))}
                  >
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.user.id ?? "new"}
          placement="side"
          title={editing === undefined ? "Add person" : editing.user.name}
          description={
            editing === undefined
              ? "They are emailed a link, never a password."
              : "A role change takes effect at their next sign-in."
          }
          onClose={() => setDraft(undefined)}
          footer={
            <>
              <Button variant="primary" busy={pending} onClick={save}>
                {editing === undefined ? "Add and email a link" : "Save changes"}
              </Button>
              <Button onClick={() => setDraft(undefined)}>Cancel</Button>
            </>
          }
        >
          <div className="flex flex-col gap-density">
            <TextInput
              label="Name"
              required
              value={draft.name}
              error={errors["name"]}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            <TextInput
              label="Email"
              type="email"
              required
              value={draft.email}
              error={errors["email"]}
              // The address is the account. Changing it would quietly hand a
              // signed-in session to a different person's inbox, so it is set
              // once and a mistake is fixed by deleting and re-adding.
              disabled={editing !== undefined}
              hint={
                editing === undefined
                  ? "This is how they sign in."
                  : "Set when the account was made."
              }
              onChange={(event) => setDraft({ ...draft, email: event.target.value })}
            />
            <Select
              label="Role"
              value={draft.role}
              error={errors["role"]}
              options={INVITABLE_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
              onChange={(event) => setDraft({ ...draft, role: event.target.value as Role })}
            />

            {draft.role === "customer" && editing === undefined ? (
              <SearchSelect
                label="Which customer"
                hint="Their contact. They see the animals it owns, and nothing else."
                value={draft.contactId}
                onChange={(contactId) => setDraft({ ...draft, contactId })}
                placeholder="Choose a customer"
                options={contacts.map((contact) => ({ value: contact.id, label: contact.name }))}
                required
              />
            ) : null}

            {housesitting ? (
              <>
                <p className="text-sm text-muted">
                  No access at all outside these dates. Both are required.
                </p>
                <div className="grid gap-density sm:grid-cols-2">
                  <TextInput
                    label="From"
                    type="date"
                    required
                    value={draft.accessFrom}
                    error={errors["accessFrom"]}
                    onChange={(event) => setDraft({ ...draft, accessFrom: event.target.value })}
                  />
                  <TextInput
                    label="Until"
                    type="date"
                    required
                    value={draft.accessTo}
                    onChange={(event) => setDraft({ ...draft, accessTo: event.target.value })}
                  />
                </div>
              </>
            ) : null}

            {/*
              Everything else that can be done to an account, here rather than
              on its row. Each closes the panel first, so a confirmation or the
              link box it produces is never hidden under it.
            */}
            {editing === undefined ? null : (
              <div className="flex flex-col gap-2 border-t border-rule pt-density">
                <h3 className="text-sm font-semibold text-ink">Account</h3>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={pending} onClick={() => fromPanel(() => void reissue(editing))}>
                    {editing.state === "active" ? "Reset password" : "New link"}
                  </Button>
                  {/*
                    Sends a real email to a real address. Safe to press twice
                    and safe to press on anybody — it says what it is in the
                    subject line — so there is no confirmation in front of it.
                  */}
                  <Button
                    disabled={pending}
                    title={`Send a test email to ${editing.user.email}`}
                    onClick={() => fromPanel(() => testEmail(editing))}
                  >
                    Test email
                  </Button>
                  {editing.user.id === actorId ? (
                    <span className="self-center text-sm text-muted">
                      That is your own account, so it cannot be switched off here.
                    </span>
                  ) : null}
                  <Button
                    disabled={pending || editing.user.id === actorId}
                    why={
                      editing.user.id === actorId
                        ? "You cannot do this to your own account"
                        : undefined
                    }
                    onClick={() =>
                      fromPanel(() =>
                        run(() => setPersonActive(editing.user.id, !editing.user.active)),
                      )
                    }
                  >
                    {editing.user.active ? "Switch off" : "Switch on"}
                  </Button>
                  <Button
                    variant="danger"
                    disabled={pending || editing.user.id === actorId}
                    why={
                      editing.user.id === actorId
                        ? "You cannot do this to your own account"
                        : undefined
                    }
                    onClick={() => fromPanel(() => void remove(editing))}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
