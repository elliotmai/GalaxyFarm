"use client";

import { X } from "@phosphor-icons/react/dist/ssr";

import { Button, Checkbox, Select, TextArea, TextInput } from "@galaxy-farm/ui";
import {
  CONTACT_TAGS,
  fullName,
  stateFrom,
  type Contact,
  type ContactTag,
} from "@galaxy-farm/core";

import { STATE_OPTIONS } from "@/lib/state-options";

/**
 * The one form, used to add and to correct (spec §4.5 clause 1).
 *
 * Shared rather than written twice: an edit form that has drifted from the
 * create form is how a field ends up enterable and uncorrectable, which is the
 * exact shape of §4.5's "no record that can only be fixed by opening a SQL
 * client".
 *
 * Phones and emails are lists because people have more than one and the labels
 * matter — "cell", "office", "the barn phone that nobody answers". A single
 * text box holding "555-1234 / 555-9876 (office)" is a field no screen can dial
 * and no report can group.
 */

export const TAG_LABELS: Readonly<Record<ContactTag, string>> = {
  vet: "Vet",
  ai_tech: "AI tech",
  customer: "Customer",
  buyer: "Buyer",
  seller: "Seller",
  feed_vendor: "Feed vendor",
  supply_vendor: "Supply vendor",
  processor: "Processor",
  hauler: "Hauler",
  emergency: "Emergency",
  friend_family: "Friend / family",
  dealer: "Dealer",
  mechanic: "Mechanic",
};

export interface LabeledValue {
  readonly label: string;
  readonly value: string;
}

export interface ContactDraft {
  readonly firstName: string;
  readonly lastName: string;
  readonly company: string;
  readonly tags: readonly ContactTag[];
  readonly phones: readonly LabeledValue[];
  readonly emails: readonly LabeledValue[];
  readonly address: string;
  /** Postal code, or "" for not said. */
  readonly state: string;
  readonly notes: string;
  readonly doNotBook: boolean;
}

export const BLANK_CONTACT: ContactDraft = {
  firstName: "",
  lastName: "",
  company: "",
  tags: [],
  phones: [{ label: "Cell", value: "" }],
  emails: [],
  address: "",
  state: "",
  notes: "",
  doNotBook: false,
};

/**
 * First and last name for a contact saved before they were asked for: the
 * last word of the name is the last name. A business with no person's name
 * (the name is its company) keeps both blank.
 */
function splitName(contact: Contact): { readonly first: string; readonly last: string } {
  if (contact.firstName !== undefined || contact.lastName !== undefined) {
    return { first: contact.firstName ?? "", last: contact.lastName ?? "" };
  }
  if (contact.company !== undefined && contact.company === contact.name)
    return { first: "", last: "" };
  const words = contact.name.trim().split(/\s+/);
  if (words.length === 1) return { first: words[0] ?? "", last: "" };
  return { first: words.slice(0, -1).join(" "), last: words[words.length - 1] ?? "" };
}

export function draftFrom(contact: Contact): ContactDraft {
  const { first, last } = splitName(contact);
  return {
    firstName: first,
    lastName: last,
    company: contact.company ?? "",
    tags: contact.tags,
    phones: contact.phones.map((phone) => ({ label: phone.label, value: phone.number })),
    emails: contact.emails.map((email) => ({ label: email.label, value: email.address })),
    address: contact.address ?? "",
    state: contact.state ?? "",
    notes: contact.notes ?? "",
    doNotBook: contact.doNotBook === true,
  };
}

/**
 * The draft, as the schema wants it.
 *
 * Rows left blank are dropped rather than saved empty — a person adds a second
 * phone row, thinks better of it, and saves; storing `{label: "", number: ""}`
 * would put a nameless blank line on their card forever.
 *
 * Cleared text fields travel as an explicit `undefined` rather than being left
 * out. On an edit, a field the patch never mentions keeps its old value, so a
 * company somebody deleted would come straight back.
 */
export function contactFields(draft: ContactDraft) {
  const text = (value: string) => (value.trim() === "" ? undefined : value.trim());

  // The whole name is the person's, or the company's when there is no person.
  const person = fullName(draft.firstName, draft.lastName);
  return {
    name: person === "" ? draft.company.trim() : person,
    firstName: text(draft.firstName),
    lastName: text(draft.lastName),
    company: text(draft.company),
    tags: [...draft.tags],
    phones: draft.phones
      .filter((phone) => phone.value.trim() !== "")
      .map((phone) => ({ label: phone.label.trim(), number: phone.value.trim() })),
    emails: draft.emails
      .filter((email) => email.value.trim() !== "")
      .map((email) => ({ label: email.label.trim(), address: email.value.trim() })),
    address: text(draft.address),
    state: stateFrom(draft.state),
    notes: text(draft.notes),
    doNotBook: draft.doNotBook ? true : undefined,
  };
}

/**
 * `compact` is the quick add from Customers: name, phones and emails show, and
 * company, roles, address, notes and "don't book" sit under "More". The full
 * form (People, and editing) shows everything at once.
 */
export function ContactForm({
  draft,
  errors,
  onChange,
  compact = false,
}: {
  readonly draft: ContactDraft;
  readonly errors: Readonly<Record<string, string>>;
  readonly onChange: (next: ContactDraft) => void;
  readonly compact?: boolean;
}) {
  const toggleTag = (tag: ContactTag) =>
    onChange({
      ...draft,
      tags: draft.tags.includes(tag)
        ? draft.tags.filter((held) => held !== tag)
        : [...draft.tags, tag],
    });

  const company = (
    <TextInput
      label="Company"
      hint="For a business with no one person's name, leave the names blank."
      value={draft.company}
      error={errors["company"]}
      onChange={(event) => onChange({ ...draft, company: event.target.value })}
    />
  );

  const roles = (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink">What they are to the farm</legend>
      <p className="text-sm text-muted">
        Tag <em>Emergency</em> to put them on the housesitter guide.
      </p>
      {/* Three across at most: the form sits in a side panel on a laptop,
          which is narrower than the viewport a breakpoint reads. */}
      <div className="grid grid-cols-2 gap-x-density sm:grid-cols-3">
        {CONTACT_TAGS.map((tag) => (
          <Checkbox
            key={tag}
            label={TAG_LABELS[tag]}
            checked={draft.tags.includes(tag)}
            onChange={() => toggleTag(tag)}
          />
        ))}
      </div>
      {errors["tags"] === undefined ? null : (
        <p className="text-sm text-danger">{errors["tags"]}</p>
      )}
    </fieldset>
  );

  const rest = (
    <>
      <TextInput
        label="Address"
        value={draft.address}
        error={errors["address"]}
        onChange={(event) => onChange({ ...draft, address: event.target.value })}
      />

      <Select
        label="State their cattle come from"
        hint="A customer from another state is told what the trip here needs when they drop off."
        value={draft.state}
        error={errors["state"]}
        onChange={(event) => onChange({ ...draft, state: event.target.value })}
        placeholder="Not set"
        placeholderChoosable
        options={STATE_OPTIONS}
      />

      <TextArea
        label="Farm notes"
        rows={3}
        hint="Only the farm sees these, never them. Gate codes, what they charge, how their cattle usually come in."
        value={draft.notes}
        error={errors["notes"]}
        onChange={(event) => onChange({ ...draft, notes: event.target.value })}
      />

      <Checkbox
        label="Don't take their cattle"
        hint="Shown wherever they could be picked as an owner. Only the farm sees it."
        checked={draft.doNotBook}
        onChange={(event) => onChange({ ...draft, doNotBook: event.target.checked })}
      />
    </>
  );

  const phones = (
    <RowEditor
      legend="Phone numbers"
      addLabel="Add number"
      valueLabel="Number"
      valueType="tel"
      defaultRowLabel="Other"
      rows={draft.phones}
      error={errors["phones"]}
      onChange={(phones) => onChange({ ...draft, phones })}
    />
  );

  const emails = (
    <RowEditor
      legend="Email addresses"
      addLabel="Add address"
      valueLabel="Address"
      valueType="email"
      defaultRowLabel="Email"
      rows={draft.emails}
      error={errors["emails"]}
      onChange={(emails) => onChange({ ...draft, emails })}
    />
  );

  return (
    <div className="flex flex-col gap-density">
      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
        <TextInput
          label="First name"
          autoComplete="off"
          value={draft.firstName}
          error={errors["name"] ?? errors["firstName"]}
          onChange={(event) => onChange({ ...draft, firstName: event.target.value })}
        />
        <TextInput
          label="Last name"
          autoComplete="off"
          hint="Untagged cattle go by it: the Haney blue tag cow. Each cow can pick other names on her own form."
          value={draft.lastName}
          error={errors["lastName"]}
          onChange={(event) => onChange({ ...draft, lastName: event.target.value })}
        />
        {compact ? null : company}
      </div>

      {compact ? null : roles}
      {phones}
      {emails}

      {compact ? (
        <details className="flex flex-col gap-density">
          <summary className="inline-flex min-h-target w-fit cursor-pointer items-center rounded-density px-1 font-medium text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action">
            More
          </summary>
          <div className="flex flex-col gap-density">
            {company}
            {roles}
            {rest}
          </div>
        </details>
      ) : (
        rest
      )}
    </div>
  );
}

/**
 * A list of labeled values, added to and taken away from in place.
 *
 * Removing a row asks nothing. §4.5 clause 3 covers deletions somebody cannot
 * walk back, and this one is not saved until the form is — making it ask twice
 * would teach people to click through the dialogs that matter.
 */
function RowEditor({
  legend,
  addLabel,
  valueLabel,
  valueType,
  defaultRowLabel,
  rows,
  error,
  onChange,
}: {
  readonly legend: string;
  readonly addLabel: string;
  readonly valueLabel: string;
  readonly valueType: "tel" | "email";
  readonly defaultRowLabel: string;
  readonly rows: readonly LabeledValue[];
  readonly error?: string | undefined;
  readonly onChange: (next: LabeledValue[]) => void;
}) {
  const update = (index: number, patch: Partial<LabeledValue>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink">{legend}</legend>

      {rows.map((row, index) => (
        <div key={index} className="flex items-end gap-2">
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr]">
            <TextInput
              label="Label"
              hideLabel
              placeholder="Cell, office, after hours"
              value={row.label}
              onChange={(event) => update(index, { label: event.target.value })}
            />
            <TextInput
              label={valueLabel}
              hideLabel
              type={valueType}
              placeholder={valueLabel}
              value={row.value}
              onChange={(event) => update(index, { value: event.target.value })}
            />
          </div>
          <Button
            variant="ghost"
            type="button"
            aria-label={`Remove this ${valueLabel.toLowerCase()}`}
            // crud-guard: allow-unconfirmed — a row out of an unsaved form
            onClick={() => onChange(rows.filter((_, at) => at !== index))}
          >
            <X aria-hidden size={18} weight="regular" />
          </Button>
        </div>
      ))}

      {error === undefined ? null : <p className="text-sm text-danger">{error}</p>}

      <div>
        <Button
          type="button"
          onClick={() => onChange([...rows, { label: defaultRowLabel, value: "" }])}
        >
          {addLabel}
        </Button>
      </div>
    </fieldset>
  );
}
