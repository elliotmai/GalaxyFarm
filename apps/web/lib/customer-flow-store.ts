import {
  contactSchema,
  encodeUlid,
  type Animal,
  type Contact,
  type Ulid,
  splitFullName,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  dropHead,
  GROUP_SERVICES,
  groupDropOffSchema,
  SEMEN_SOURCES,
  type BreedingGroup,
  type GroupCowPlan,
  type GroupDropOff,
  type GroupService,
  type SemenInventory,
  withCalves,
  isFinished,
} from "@galaxy-farm/module-cattle";

import { database } from "@/lib/credential-store";
import { ownerCows, type OwnerCow } from "@/lib/owner-cattle-store";
import { ownerMatches, type OwnerMatch } from "@/lib/portal-store";
import {
  allRequests,
  contactLog,
  createRequest,
  logContact,
  markRequestAdded,
  reopenRequest,
} from "@/lib/request-store";
import { writeRecords, type WriteOutcome } from "@/lib/server-write";
import {
  OPEN_STATUSES,
  SERVICE_LABELS,
  requestProblem,
  type ContactMethod,
  type CustomerContactLog,
  type RequestInput,
  type ServiceRequest,
} from "@/lib/service-requests";

/**
 * The farm's side of the customer flow (spec §5.7, Eli 2026-11-30): who to
 * get in touch with, what each owner has listed, and putting them in a group.
 * Read and written on the server, like the asks themselves.
 */

export interface GroupChoice {
  readonly id: Ulid;
  readonly name: string;
  readonly startsOn: Date;
  readonly headCount: number;
}

export interface StrawChoice {
  readonly id: Ulid;
  readonly sireName: string;
  readonly strawsOnHand: number;
  /** A customer's name when the straws are theirs; unset for the farm's own. */
  readonly ownerName?: string | undefined;
}

export interface OwnerCard {
  readonly id: Ulid;
  readonly name: string;
  readonly phones: readonly string[];
  readonly emails: readonly string[];
  readonly signedUp: boolean;
  readonly cows: readonly OwnerCow[];
  readonly asks: readonly ServiceRequest[];
  readonly log: readonly CustomerContactLog[];
  /** Has this owner been in a group before? */
  readonly returning: boolean;
  readonly match?: OwnerMatch | undefined;
}

/** Asks the farm has not answered, for the Today screen's "Needs you". */
export interface OpenAskSummary {
  readonly count: number;
  /** One line per ask: "Pat Test · Breeding, 5 head". Read in the order they came in. */
  readonly lines: readonly string[];
  /** The read failed; the screen says nothing rather than "no requests". */
  readonly unavailable: boolean;
}

/** Never rejects through the page: a failed read is reported on the summary. */
export async function openAskSummary(
  propertyId: Ulid,
  db: Database = database(),
): Promise<OpenAskSummary> {
  try {
    const [asks, contacts] = await Promise.all([
      allRequests(propertyId, db),
      repositoryFor<Contact>(db, "contacts").list({ propertyId }),
    ]);
    const open = asks
      .filter((ask) => (OPEN_STATUSES as readonly string[]).includes(ask.status))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return {
      count: open.length,
      lines: open.map((ask) => {
        const who = contacts.find((contact) => contact.id === ask.contactId)?.name ?? "A customer";
        return `${who} · ${SERVICE_LABELS[ask.kind]}, ${ask.headCount} head`;
      }),
      unavailable: false,
    };
  } catch (error) {
    console.error("[today:asks]", error);
    return { count: 0, lines: [], unavailable: true };
  }
}

export interface CustomersBoard {
  readonly owners: readonly OwnerCard[];
  readonly groups: readonly GroupChoice[];
  readonly straws: readonly StrawChoice[];
}

export async function customersBoard(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<CustomersBoard> {
  const [contacts, asks, log, groups, drops, straws] = await Promise.all([
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
    allRequests(propertyId, db),
    contactLog(propertyId, undefined, db),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId }),
  ]);
  const customers = contacts.filter((contact) => contact.tags.includes("customer"));
  const matches = new Map(ownerMatches(customers).map((match) => [match.signedUpId, match]));
  const withAsks = new Set(asks.map((ask) => ask.contactId));
  // Only owners with something going on get a card: an ask, or a sign-up.
  const shown = customers.filter((contact) => withAsks.has(contact.id) || matches.has(contact.id));
  const owners = await Promise.all(
    shown.map(async (contact): Promise<OwnerCard> => ({
      id: contact.id,
      name: contact.name,
      phones: contact.phones.map((phone) => phone.number),
      emails: contact.emails.map((email) => email.address),
      signedUp: contact.notes?.startsWith("Signed up from the customer portal") ?? false,
      cows: await ownerCows(propertyId, contact.id, db, now),
      asks: asks.filter((ask) => ask.contactId === contact.id),
      log: log.filter((entry) => entry.contactId === contact.id),
      returning: drops.some((drop) => drop.ownerId === contact.id),
      match: matches.get(contact.id),
    })),
  );
  const openGroups = groups
    .filter((group) => group.closedOn === undefined || group.closedOn > now)
    // A finished group can take no new customers (day 12 on, every cow home).
    .filter((group) => !isFinished(group, drops, now))
    .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())
    .map((group) => ({
      id: group.id,
      name: group.name,
      startsOn: group.startsOn,
      headCount:
        group.animalIds.length +
        drops
          .filter((drop) => drop.groupId === group.id)
          .reduce((sum, drop) => sum + dropHead(drop), 0),
    }));
  return {
    owners: owners.sort((a, b) => a.name.localeCompare(b.name)),
    groups: openGroups,
    straws: straws
      .filter((straw) => straw.strawsOnHand > 0)
      .map((straw) => ({
        id: straw.id,
        sireName: straw.sireName,
        strawsOnHand: straw.strawsOnHand,
        ...(straw.ownerContactId === undefined
          ? {}
          : {
              ownerName:
                contacts.find((contact) => contact.id === straw.ownerContactId)?.name ??
                "A customer",
            }),
      }))
      .sort((a, b) => a.sireName.localeCompare(b.sireName)),
  };
}

export interface AddToGroupInput {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly requestId: Ulid;
  readonly groupId: Ulid;
  readonly service: GroupService;
  readonly ownerPullsCidrs?: boolean | undefined;
  readonly cows: readonly GroupCowPlan[];
  /** How many head they are bringing, as asked on the request. */
  readonly expectedHead?: number | undefined;
  readonly droppedOffOn: Date;
  readonly pickUpOn?: Date | undefined;
  readonly breedingOn?: Date | undefined;
  readonly site?: string | undefined;
  readonly reply?: string | undefined;
}

/** What is wrong with an Add to group as sent, if anything. */
export function addToGroupProblem(input: AddToGroupInput): string | undefined {
  if (!(GROUP_SERVICES as readonly string[]).includes(input.service)) {
    return "Choose what the farm does for them.";
  }
  if (input.cows.length === 0) return "Tick at least one cow.";
  if (
    input.cows.some(
      (cow) => cow.semenSource !== undefined && !SEMEN_SOURCES.includes(cow.semenSource),
    )
  ) {
    return "Choose where each cow's semen comes from.";
  }
  if (Number.isNaN(input.droppedOffOn.getTime())) return "Give the drop-off day.";
  if (input.service === "on_site") {
    if (input.breedingOn === undefined || Number.isNaN(input.breedingOn.getTime())) {
      return "Give the day the farm goes to breed them.";
    }
    if ((input.site?.trim() ?? "") === "") return "Say where their farm is.";
  }
  return undefined;
}

/**
 * Put an owner and the cows they pick into a group, once the farm has been in
 * touch. Makes the drop-off every group screen reads, with the service, each
 * cow's sire, semen and calf, and marks the ask added. The cows stay expected
 * until the farm marks them arrived.
 */
export async function addToGroup(
  input: AddToGroupInput,
  now: Date,
  db: Database = database(),
): Promise<WriteOutcome> {
  const problem = addToGroupProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };

  const ask = (await allRequests(input.propertyId, db)).find(
    (entry) => entry.id === input.requestId,
  );
  if (ask === undefined) return { ok: false, error: "That ask is gone." };
  if (ask.status !== "contacted") {
    return {
      ok: false,
      error:
        ask.status === "requested"
          ? "Mark that you got in touch with them first."
          : "That ask is no longer open.",
    };
  }
  const group = await repositoryFor<BreedingGroup>(db, "breedingGroups").findById(input.groupId);
  if (
    group === undefined ||
    group.propertyId !== input.propertyId ||
    group.deletedAt !== undefined
  ) {
    return { ok: false, error: "Choose a group." };
  }
  const theirs = new Set(
    (await ownerCows(input.propertyId, ask.contactId, db, now)).flatMap((cow) =>
      cow.calf === undefined ? [cow.id] : [cow.id, cow.calf.id],
    ),
  );
  if (
    input.cows.some(
      (cow) => !theirs.has(cow.animalId) || (cow.calfId !== undefined && !theirs.has(cow.calfId)),
    )
  ) {
    return { ok: false, error: "Those cows are not all theirs." };
  }

  const id = encodeUlid(now.getTime()) as Ulid;
  const onSite = input.service === "on_site";
  const drop: GroupDropOff = {
    id,
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    groupId: group.id,
    ownerId: ask.contactId,
    // Breeding at their farm: nothing is dropped off, so the day is the visit.
    droppedOffOn: onSite ? input.breedingOn! : input.droppedOffOn,
    ...(onSite || input.pickUpOn === undefined ? {} : { pickUpOn: input.pickUpOn }),
    // Cows only: a calf at side is on her plan below, one head with her, and
    // comes and goes with her (Eli, 2026-12-02).
    animalIds: input.cows.map((cow) => cow.animalId),
    ...(input.expectedHead === undefined ? {} : { expectedHead: input.expectedHead }),
    service: input.service,
    ...(input.service === "own_cidr" ? { ownerPullsCidrs: input.ownerPullsCidrs === true } : {}),
    ...(onSite ? { breedingOn: input.breedingOn, site: input.site!.trim() } : {}),
    cows: input.cows.map((cow) => ({
      animalId: cow.animalId,
      ...(cow.sireName?.trim() ? { sireName: cow.sireName.trim() } : {}),
      ...(cow.semenSource === undefined ? {} : { semenSource: cow.semenSource }),
      ...(cow.semenSource === "stock" && cow.semenInventoryId !== undefined
        ? { semenInventoryId: cow.semenInventoryId }
        : {}),
      ...(cow.calfId === undefined ? {} : { calfId: cow.calfId }),
    })),
  };
  if (!groupDropOffSchema.safeParse(drop).success) {
    return { ok: false, error: "Those days do not work: the pick-up is before the drop-off." };
  }
  // Cows home from an earlier round come back as the same animals, so their
  // history stays one; they are expected again until they arrive.
  const coming = new Set(withCalves(drop, drop.animalIds));
  const returning = (
    await repositoryFor<Animal>(db, "animals").list({ propertyId: input.propertyId })
  ).filter((animal) => coming.has(animal.id) && animal.status === "departed");

  // Claim the ask first, so two people adding it at once make one drop-off.
  const claimed = await markRequestAdded(
    { propertyId: input.propertyId, id: ask.id, groupId: group.id, reply: input.reply },
    now,
    db,
  );
  if (!claimed) return { ok: false, error: "That ask is no longer open." };
  const saved = await writeRecords(
    db,
    input.propertyId,
    `person:${input.actorId}`,
    [
      { entity: "groupDropOffs", operation: "create", recordId: id, after: drop },
      ...returning.map((animal) => ({
        entity: "animals",
        operation: "update" as const,
        recordId: animal.id,
        before: animal,
        after: { ...animal, status: "expected" as const, updatedAt: now },
      })),
    ],
    now,
  );
  if (!saved.ok) {
    await reopenRequest({ propertyId: input.propertyId, id: ask.id }, now, db);
    return saved;
  }
  return { ok: true };
}

/* ------------------------------------------------------------------------
 * Customers the farm adds itself
 * ---------------------------------------------------------------------- */

export interface CustomerByHandInput {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly name: string;
  readonly phone?: string | undefined;
  readonly email?: string | undefined;
  readonly ask: RequestInput;
  /** Set when the farm has already talked to them, which it usually has. */
  readonly talked?:
    | { readonly method: ContactMethod; readonly at: Date; readonly note?: string | undefined }
    | undefined;
}

const lastDigits = (value: string) => value.replace(/\D/g, "").slice(-10);

/** Checks a customer the farm adds, the way the sheet does. */
export function customerByHandProblem(input: CustomerByHandInput): string | undefined {
  const name = input.name.trim();
  if (name === "" || name.length > 120) return "Give their name.";
  const phone = input.phone?.trim() ?? "";
  const email = input.email?.trim() ?? "";
  if (phone !== "" && lastDigits(phone).length < 7) return "That phone number looks short.";
  if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "That email looks wrong.";
  return requestProblem(input.ask);
}

/**
 * A customer who will never make an account, or has not yet (Eli 2026-11-30):
 * the farm adds the owner and their ask itself, then their cows. Somebody
 * already on file with the same phone or email gets the ask instead of a
 * second owner. If they sign up later, the Customers page offers to merge the
 * sign-up into this owner, and they then see these cows.
 */
export async function addCustomerByHand(
  rawInput: CustomerByHandInput,
  now: Date,
  db: Database = database(),
): Promise<
  | { readonly ok: true; readonly ownerId: Ulid; readonly existing: boolean }
  | { readonly ok: false; readonly error: string }
> {
  // A breeding ask needs a drop-off service (decision 60). The by-hand form does not
  // ask for one, so it takes the same default the customer form pre-selects.
  const input: CustomerByHandInput =
    rawInput.ask.kind === "breeding" && rawInput.ask.service === undefined
      ? { ...rawInput, ask: { ...rawInput.ask, service: "full" } }
      : rawInput;
  const problem = customerByHandProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };
  const name = input.name.trim();
  const phone = input.phone?.trim() || undefined;
  const email = input.email?.trim().toLowerCase() || undefined;

  const contacts = await repositoryFor<Contact>(db, "contacts").list({
    propertyId: input.propertyId,
  });
  const onFile = contacts.find(
    (contact) =>
      contact.tags.includes("customer") &&
      ((email !== undefined &&
        contact.emails.some((entry) => entry.address.toLowerCase() === email)) ||
        (phone !== undefined &&
          contact.phones.some((entry) => lastDigits(entry.number) === lastDigits(phone)))),
  );

  let ownerId = onFile?.id;
  if (ownerId === undefined) {
    ownerId = encodeUlid(now.getTime()) as Ulid;
    const owner: Contact = {
      id: ownerId,
      propertyId: input.propertyId,
      createdAt: now,
      updatedAt: now,
      name,
      // Their cattle go by the last name: the Waller 52 cow (Eli, 2026-12-01).
      ...splitFullName(name),
      tags: ["customer"],
      phones: phone === undefined ? [] : [{ label: "Mobile", number: phone }],
      emails: email === undefined ? [] : [{ label: "Email", address: email }],
    };
    if (!contactSchema.safeParse(owner).success) {
      return { ok: false, error: "Those details could not be saved." };
    }
    const saved = await writeRecords(
      db,
      input.propertyId,
      `farm:${input.actorId}`,
      [{ entity: "contacts", operation: "create", recordId: ownerId, after: owner }],
      now,
    );
    if (!saved.ok) return saved;
  }

  // The farm entered it, so the farm is who made it; nobody needs telling.
  const ask = await createRequest(
    {
      ...input.ask,
      propertyId: input.propertyId,
      userId: input.actorId,
      contactId: ownerId,
      customerName: onFile?.name ?? name,
      quiet: true,
    },
    now,
    db,
  );
  if (input.talked !== undefined) {
    await logContact(
      {
        propertyId: input.propertyId,
        requestId: ask.id,
        byUserId: input.actorId,
        method: input.talked.method,
        reached: true,
        at: input.talked.at,
        note: input.talked.note,
      },
      now,
      db,
    );
  }
  return { ok: true, ownerId, existing: onFile !== undefined };
}
