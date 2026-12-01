import { createHash } from "node:crypto";

import {
  animalSchema,
  can,
  contactSchema,
  encodeUlid,
  ROLES,
  TAG_COLORS,
  type Animal,
  type Contact,
  type Role,
  type TagColor,
  type Ulid,
  splitFullName,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  breedingGroupSchema,
  currentGroup,
  GROUP_SERVICE_LABELS,
  GROUP_SERVICES,
  groupDropOffSchema,
  phaseOf,
  type BreedingGroup,
  type GroupDropOff,
  type GroupService,
  type HeatRecord,
} from "@galaxy-farm/module-cattle";

import { apiTokenDeviceId, type ApiToken } from "@/lib/api-token-store";
import { resolveTimeZone, wallClock, zonedNoon } from "@/lib/board-api";
import { breederLogHeat, breederMarkBred, breederView } from "@/lib/breeder-store";
import { database } from "@/lib/credential-store";
import { writeRecords, type RecordWrite } from "@/lib/server-write";
import { propertyFor } from "@/lib/weather-service";

/**
 * The breeding groups through the board API (spec §4.3 "Connected apps",
 * §5.2 "Breeding groups"), for Hive's chatbot: who is coming in which group,
 * adding an owner and their cattle, putting our own cows in, and logging the
 * heats and breedings the breeder's link logs.
 *
 * Only a person signed in to Hive who is an owner or member here may use
 * these: a minted board token is a fridge screen and the household screen is
 * a wall, and neither has any business with customers or their cows. Every
 * write goes through `writeRecords` (or the breeder's own functions), so it
 * reaches every screen on its next pull, stamped `hive:<user>`.
 *
 * Each write takes `dryRun`, answering with exactly what it would do, so the
 * chatbot can show a person the change before they say yes. A write that
 * creates records takes `key` and `at` too: the ids are worked out from them,
 * so sending the same write twice adds nothing the second time.
 */

/* ------------------------------------------------------------------------
 * Who may
 * ---------------------------------------------------------------------- */

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && (ROLES as readonly string[]).includes(value);

/** May this caller read or change the breeding groups? */
export function groupAccess(
  token: ApiToken,
  capability: "records.read" | "records.write" | "breeding.log",
  now: Date,
): boolean {
  if (token.via !== "hive" || !isRole(token.role)) return false;
  return can({ id: token.id, role: token.role, propertyId: token.propertyId }, capability, now);
}

/* ------------------------------------------------------------------------
 * Helpers
 * ---------------------------------------------------------------------- */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` as a clock in `timeZone` reads `instant`. */
export function dayIn(instant: Date, timeZone: string): string {
  const wall = wallClock(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${wall.getFullYear()}-${pad(wall.getMonth() + 1)}-${pad(wall.getDate())}`;
}

function validDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** A ULID worked out from the write's key, so a retry makes the same one. */
export function keyedId(key: string | undefined, at: number, n: number): Ulid {
  if (key === undefined) return encodeUlid(at + n) as Ulid;
  const bytes = createHash("sha256").update(`${key}:${n}`).digest();
  let i = 0;
  return encodeUlid(at, () => (bytes[i++ % bytes.length] ?? 0) / 256) as Ulid;
}

const norm = (value: string | undefined) => (value ?? "").trim().toLowerCase();
const lastDigits = (value: string) => value.replace(/\D/g, "").slice(-10);
const tagOf = (animal: Pick<Animal, "tagNumber" | "name">) =>
  animal.tagNumber ?? animal.name ?? "No tag";
const live = <T extends { readonly deletedAt?: Date | undefined }>(record: T) =>
  record.deletedAt === undefined;

async function farmZone(propertyId: Ulid, db: Database): Promise<string> {
  return resolveTimeZone((await propertyFor(propertyId, db))?.timezone);
}

/* ------------------------------------------------------------------------
 * Reading the groups
 * ---------------------------------------------------------------------- */

export interface BoardGroupCow {
  readonly id: string;
  readonly tag: string;
  readonly status: string;
  readonly tagColor?: string | undefined;
}

export interface BoardGroup {
  readonly id: string;
  readonly name: string;
  readonly startsOn: string;
  readonly phase: string;
  readonly day: number;
  /** The group Today shows: underway, or the next to start. */
  readonly current: boolean;
  readonly headCount: number;
  readonly ours: readonly BoardGroupCow[];
  readonly owners: readonly {
    readonly dropOffId: string;
    readonly ownerId: string;
    readonly owner: string;
    readonly service: string;
    readonly droppedOffOn: string;
    readonly pickUpOn?: string | undefined;
    readonly pickedUpOn?: string | undefined;
    readonly cows: readonly BoardGroupCow[];
    readonly notes?: string | undefined;
  }[];
  readonly notes?: string | undefined;
}

export interface BoardGroups {
  readonly today: string;
  readonly groups: readonly BoardGroup[];
  /** The farm's customers, to pick an owner from. */
  readonly customers: readonly {
    readonly id: string;
    readonly name: string;
    readonly phone?: string;
  }[];
}

/** The open groups (not closed), soonest first, with who is in each. */
export async function boardGroups(
  token: ApiToken,
  now: Date,
  db: Database = database(),
): Promise<BoardGroups> {
  const propertyId = token.propertyId;
  const [timeZone, groups, drops, animals, contacts] = await Promise.all([
    farmZone(propertyId, db),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
  ]);
  const open = groups.filter((group) => live(group) && group.closedOn === undefined);
  const wallNow = wallClock(now, timeZone);
  const wallGroup = (group: BreedingGroup) => ({
    ...group,
    startsOn: wallClock(group.startsOn, timeZone),
  });
  const current = currentGroup(open.map(wallGroup), wallNow);
  const animalById = new Map(animals.filter(live).map((animal) => [animal.id, animal]));
  const cow = (id: Ulid): BoardGroupCow[] => {
    const animal = animalById.get(id);
    if (animal === undefined) return [];
    return [
      {
        id: animal.id,
        tag: tagOf(animal),
        status: animal.status,
        ...(animal.tagColor === undefined ? {} : { tagColor: animal.tagColor }),
      },
    ];
  };
  const nameOf = (id: Ulid) =>
    contacts.find((contact) => contact.id === id)?.name ?? "Owner not recorded";

  return {
    today: dayIn(now, timeZone),
    groups: open
      .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())
      .map((group): BoardGroup => {
        const { phase, day } = phaseOf(wallGroup(group), wallNow);
        const owners = drops
          .filter((drop) => live(drop) && drop.groupId === group.id)
          .sort((a, b) => a.droppedOffOn.getTime() - b.droppedOffOn.getTime())
          .map((drop) => ({
            dropOffId: drop.id,
            ownerId: drop.ownerId,
            owner: nameOf(drop.ownerId),
            service: GROUP_SERVICE_LABELS[drop.service ?? "full"],
            droppedOffOn: dayIn(drop.droppedOffOn, timeZone),
            ...(drop.pickUpOn === undefined ? {} : { pickUpOn: dayIn(drop.pickUpOn, timeZone) }),
            ...(drop.pickedUpOn === undefined
              ? {}
              : { pickedUpOn: dayIn(drop.pickedUpOn, timeZone) }),
            cows: drop.animalIds.flatMap(cow),
            ...(drop.notes === undefined ? {} : { notes: drop.notes }),
          }));
        const ours = group.animalIds.flatMap(cow);
        return {
          id: group.id,
          name: group.name,
          startsOn: dayIn(group.startsOn, timeZone),
          phase,
          day,
          current: current?.id === group.id,
          headCount:
            ours.length +
            owners
              .filter((owner) => owner.pickedUpOn === undefined)
              .reduce((sum, owner) => sum + owner.cows.length, 0),
          ours,
          owners,
          ...(group.notes === undefined ? {} : { notes: group.notes }),
        };
      }),
    customers: contacts
      .filter((contact) => live(contact) && contact.tags.includes("customer"))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((contact) => ({
        id: contact.id,
        name: contact.name,
        ...(contact.phones[0] === undefined ? {} : { phone: contact.phones[0].number }),
      })),
  };
}

/* ------------------------------------------------------------------------
 * Writes: shared shapes
 * ---------------------------------------------------------------------- */

export type GroupWriteOutcome<T> =
  | ({ readonly ok: true; readonly saved: boolean } & T)
  | { readonly ok: false; readonly error: string };

interface Keyed {
  readonly key?: string | undefined;
  /** When the write was first asked for (ms): the time part of its ids. */
  readonly at?: number | undefined;
  readonly dryRun?: boolean | undefined;
}

function keyProblem(input: Keyed): string | undefined {
  if (input.key !== undefined && !/^[A-Za-z0-9_-]{8,80}$/.test(input.key))
    return "That key will not do.";
  if (
    input.at !== undefined &&
    (!Number.isInteger(input.at) || input.at < 0 || input.at > 0xffffffffffff)
  ) {
    return "That time will not do.";
  }
  return undefined;
}

/* ------------------------------------------------------------------------
 * A new group
 * ---------------------------------------------------------------------- */

export interface NewGroupInput extends Keyed {
  readonly name: string;
  /** Day 0, `YYYY-MM-DD`: the day the CIDRs go in. */
  readonly startsOn: string;
  readonly notes?: string | undefined;
}

export async function createBoardGroup(
  token: ApiToken,
  input: NewGroupInput,
  now: Date,
  db: Database = database(),
): Promise<
  GroupWriteOutcome<{
    readonly group: { readonly id: string; readonly name: string; readonly startsOn: string };
  }>
> {
  const problem = keyProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };
  const name = (input.name ?? "").trim();
  if (name === "" || name.length > 120) return { ok: false, error: "Name the group." };
  if (!validDay(input.startsOn ?? ""))
    return { ok: false, error: "Give the start day as YYYY-MM-DD." };
  const notes = input.notes?.trim() || undefined;
  if ((notes?.length ?? 0) > 5000) return { ok: false, error: "Keep the notes shorter." };

  const propertyId = token.propertyId;
  const timeZone = await farmZone(propertyId, db);
  const at = input.at ?? now.getTime();
  const id = keyedId(input.key, at, 0);
  const repo = repositoryFor<BreedingGroup>(db, "breedingGroups");
  const already = await repo.findById(id);
  if (already !== undefined) {
    return {
      ok: true,
      saved: false,
      group: { id, name: already.name, startsOn: dayIn(already.startsOn, timeZone) },
    };
  }
  const clash = (await repo.list({ propertyId })).find(
    (group) => live(group) && group.closedOn === undefined && norm(group.name) === norm(name),
  );
  if (clash !== undefined)
    return { ok: false, error: `There is already an open group called ${clash.name}.` };

  const group: BreedingGroup = {
    id,
    propertyId,
    createdAt: now,
    updatedAt: now,
    name,
    startsOn: zonedNoon(input.startsOn, timeZone),
    animalIds: [],
    ...(notes === undefined ? {} : { notes }),
  };
  if (!breedingGroupSchema.safeParse(group).success)
    return { ok: false, error: "That group could not be saved." };
  const out = { group: { id, name, startsOn: input.startsOn } };
  if (input.dryRun === true) return { ok: true, saved: false, ...out };
  const saved = await writeRecords(
    db,
    propertyId,
    apiTokenDeviceId(token),
    [{ entity: "breedingGroups", operation: "create", recordId: id, after: group }],
    now,
  );
  return saved.ok ? { ok: true, saved: true, ...out } : saved;
}

/* ------------------------------------------------------------------------
 * An owner and their cattle
 * ---------------------------------------------------------------------- */

export interface AddOwnerInput extends Keyed {
  /** A customer already on file (from the groups read)... */
  readonly ownerId?: string | undefined;
  /** ...or their name: an existing customer by that name or phone, else new. */
  readonly ownerName?: string | undefined;
  readonly phone?: string | undefined;
  /** `YYYY-MM-DD`; the group's start day when not said. */
  readonly droppedOffOn?: string | undefined;
  readonly pickUpOn?: string | undefined;
  /** Tags on the cows they are bringing, if known. */
  readonly tags?: readonly string[] | undefined;
  /** How many head they are bringing in all, tagged or not. */
  readonly head?: number | undefined;
  readonly tagColor?: string | undefined;
  readonly service?: string | undefined;
  readonly ownerPullsCidrs?: boolean | undefined;
  readonly notes?: string | undefined;
}

export interface AddOwnerResult {
  readonly group: { readonly id: string; readonly name: string };
  readonly owner: { readonly id: string; readonly name: string; readonly new: boolean };
  readonly dropOff: {
    readonly id: string;
    readonly new: boolean;
    readonly droppedOffOn: string;
    readonly pickUpOn?: string | undefined;
    readonly service: string;
  };
  /** Cows put on, by tag or stand-in name. */
  readonly added: readonly { readonly tag: string; readonly returning: boolean }[];
  /** Tags already on their drop-off in this group. */
  readonly already: readonly string[];
  /** Their head in this group once saved. */
  readonly headCount: number;
}

const MAX_HEAD = 200;

export function addOwnerProblem(input: AddOwnerInput): string | undefined {
  const keyed = keyProblem(input);
  if (keyed !== undefined) return keyed;
  if ((input.ownerId ?? "").trim() === "" && (input.ownerName ?? "").trim() === "") {
    return "Say whose cattle they are.";
  }
  if ((input.ownerName?.trim().length ?? 0) > 120) return "Keep the name under 120 characters.";
  const phone = input.phone?.trim() ?? "";
  if (phone !== "" && (lastDigits(phone).length < 7 || phone.length > 40))
    return "That phone number looks wrong.";
  for (const day of [input.droppedOffOn, input.pickUpOn]) {
    if (day !== undefined && !validDay(day)) return "Give days as YYYY-MM-DD.";
  }
  const tags = input.tags ?? [];
  if (
    !Array.isArray(tags) ||
    tags.length > MAX_HEAD ||
    tags.some((tag) => typeof tag !== "string" || tag.trim().length > 40)
  ) {
    return "Tags are up to 40 characters each.";
  }
  if (
    input.head !== undefined &&
    (!Number.isInteger(input.head) || input.head < 0 || input.head > MAX_HEAD)
  ) {
    return `Say how many head, up to ${MAX_HEAD}.`;
  }
  if (tags.every((tag) => tag.trim() === "") && (input.head ?? 0) === 0) {
    return "Give their cows' tags or how many head.";
  }
  if (input.tagColor !== undefined && !(TAG_COLORS as readonly string[]).includes(input.tagColor)) {
    return `Tag colour is one of ${TAG_COLORS.join(", ")}.`;
  }
  if (
    input.service !== undefined &&
    !(GROUP_SERVICES as readonly string[]).includes(input.service)
  ) {
    return `Service is one of ${GROUP_SERVICES.join(", ")}.`;
  }
  if (input.service === "on_site")
    return "Breeding at their farm needs the group screen: it takes a site and a day.";
  if ((input.notes?.length ?? 0) > 2000) return "Keep the note under 2,000 characters.";
  return undefined;
}

/**
 * Put an owner and the cows they are bringing into a group, as the group
 * screen's Add owner does, except that the cows are *expected* rather than
 * off the trailer: they are not fed or counted on the place until somebody
 * marks them arrived there.
 *
 * Tags name cows: one this owner has brought before is the same animal again
 * (so her history stays one), anything else is a new cow of theirs. Head
 * beyond the tags get stand-in names ("Butch cow 3") until their tags are put
 * in. An owner already in the group gets the cows added to their drop-off.
 */
export async function addBoardOwner(
  token: ApiToken,
  groupId: string,
  input: AddOwnerInput,
  now: Date,
  db: Database = database(),
): Promise<GroupWriteOutcome<AddOwnerResult>> {
  const problem = addOwnerProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };
  const propertyId = token.propertyId;
  const at = input.at ?? now.getTime();
  const [timeZone, group, contacts, drops, animals] = await Promise.all([
    farmZone(propertyId, db),
    repositoryFor<BreedingGroup>(db, "breedingGroups").findById(groupId as Ulid),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
  ]);
  if (group === undefined || group.propertyId !== propertyId || !live(group)) {
    return { ok: false, error: "No such group. Read the groups again for its id." };
  }
  if (group.closedOn !== undefined) return { ok: false, error: `${group.name} is closed.` };

  const writes: RecordWrite[] = [];
  const customers = contacts.filter(
    (contact) => live(contact) && contact.tags.includes("customer"),
  );

  // The owner.
  let owner: Contact | undefined;
  let newOwner = false;
  if ((input.ownerId ?? "").trim() !== "") {
    owner = customers.find((contact) => contact.id === input.ownerId);
    if (owner === undefined) return { ok: false, error: "No customer with that id." };
  } else {
    const name = input.ownerName!.trim();
    const phone = input.phone?.trim() ?? "";
    const byPhone =
      phone === ""
        ? []
        : customers.filter((contact) =>
            contact.phones.some((entry) => lastDigits(entry.number) === lastDigits(phone)),
          );
    const byName = customers.filter((contact) => norm(contact.name) === norm(name));
    const found = byPhone.length === 1 ? byPhone : byName;
    if (found.length > 1) {
      return {
        ok: false,
        error: `More than one customer is called ${name}: ${found.map((c) => `${c.name} (id ${c.id})`).join(", ")}. Send the ownerId.`,
      };
    }
    owner = found[0];
    if (owner === undefined) {
      newOwner = true;
      owner = {
        id: keyedId(input.key, at, 0),
        propertyId,
        createdAt: now,
        updatedAt: now,
        name,
        // Their cattle go by the last name: the Waller 52 cow (Eli, 2026-12-01).
        ...splitFullName(name),
        tags: ["customer"],
        phones: phone === "" ? [] : [{ label: "Mobile", number: phone }],
        emails: [],
        notes: "Added from Hive",
      };
      if (!contactSchema.safeParse(owner).success)
        return { ok: false, error: "Those owner details could not be saved." };
      writes.push({ entity: "contacts", operation: "create", recordId: owner.id, after: owner });
    }
  }

  // Their drop-off in this group: the open one, or a new one.
  const existing = drops.find(
    (drop) =>
      live(drop) &&
      drop.groupId === group.id &&
      drop.ownerId === owner.id &&
      drop.pickedUpOn === undefined,
  );
  const droppedOffOn =
    input.droppedOffOn !== undefined
      ? zonedNoon(input.droppedOffOn, timeZone)
      : (existing?.droppedOffOn ?? group.startsOn);
  const pickUpOn =
    input.pickUpOn !== undefined ? zonedNoon(input.pickUpOn, timeZone) : existing?.pickUpOn;
  const service: GroupService =
    (input.service as GroupService | undefined) ?? existing?.service ?? "full";
  const notes = input.notes?.trim() || existing?.notes;

  // The cows.
  const theirs = animals.filter(
    (animal) =>
      live(animal) &&
      animal.species === "cattle" &&
      animal.ownership === "client" &&
      animal.ownerId === owner.id,
  );
  const onDrop = new Set(existing?.animalIds ?? []);
  const tags = [
    ...new Map(
      (input.tags ?? [])
        .map((tag) => tag.trim())
        .filter((tag) => tag !== "")
        .map((tag) => [norm(tag), tag]),
    ).values(),
  ];
  const added: { tag: string; returning: boolean }[] = [];
  const already: string[] = [];
  const animalIds = [...(existing?.animalIds ?? [])];
  const fresh = {
    propertyId,
    createdAt: now,
    updatedAt: now,
    species: "cattle",
    sex: "female",
    dobIsEstimate: true,
    status: "expected",
    ownership: "client",
    ownerId: owner.id,
    safetyLevel: 1,
    photoKeys: [],
  } as const;
  let n = 1;
  for (const tag of tags) {
    const known = theirs.find((animal) => norm(animal.tagNumber) === norm(tag));
    if (known !== undefined && onDrop.has(known.id)) {
      already.push(tagOf(known));
      continue;
    }
    if (known !== undefined) {
      animalIds.push(known.id);
      added.push({ tag: tagOf(known), returning: true });
      if (known.status === "departed") {
        writes.push({
          entity: "animals",
          operation: "update",
          recordId: known.id,
          before: known,
          after: { ...known, status: "expected", updatedAt: now },
        });
      }
      continue;
    }
    const cow = {
      ...fresh,
      id: keyedId(input.key, at, n++),
      tagNumber: tag,
      ...(input.tagColor === undefined ? {} : { tagColor: input.tagColor as TagColor }),
    } as Animal;
    if (!animalSchema.safeParse(cow).success)
      return { ok: false, error: `Tag ${tag} could not be saved.` };
    animalIds.push(cow.id);
    added.push({ tag, returning: false });
    writes.push({ entity: "animals", operation: "create", recordId: cow.id, after: cow });
  }
  const untagged = Math.max(0, (input.head ?? 0) - tags.length);
  if (untagged > 0) {
    const first = owner.name.trim().split(/\s+/)[0] || "Their";
    const standIns = theirs.filter(
      (animal) =>
        animal.tagNumber === undefined && animal.name?.startsWith(`${first} cow `) === true,
    ).length;
    let named = 0;
    for (let k = 1; k <= untagged; k++) {
      // Made by this same write before (a retried confirm): already theirs.
      const made = animals.find((animal) => animal.id === keyedId(input.key, at, 100 + k));
      if (input.key !== undefined && made !== undefined) {
        if (!animalIds.includes(made.id)) animalIds.push(made.id);
        already.push(tagOf(made));
        continue;
      }
      named++;
      const cow = {
        ...fresh,
        id: keyedId(input.key, at, 100 + k),
        name: `${first} cow ${standIns + named}`,
      } as Animal;
      if (!animalSchema.safeParse(cow).success)
        return { ok: false, error: "Those cows could not be saved." };
      animalIds.push(cow.id);
      added.push({ tag: cow.name!, returning: false });
      writes.push({ entity: "animals", operation: "create", recordId: cow.id, after: cow });
    }
  }

  const dropId = existing?.id ?? keyedId(input.key, at, 99);
  const drop: GroupDropOff = {
    ...(existing ?? {
      id: dropId,
      propertyId,
      createdAt: now,
      groupId: group.id,
      ownerId: owner.id,
    }),
    updatedAt: now,
    droppedOffOn,
    ...(pickUpOn === undefined ? {} : { pickUpOn }),
    animalIds,
    service,
    ...(service === "own_cidr"
      ? { ownerPullsCidrs: input.ownerPullsCidrs ?? existing?.ownerPullsCidrs ?? false }
      : {}),
    ...(notes === undefined ? {} : { notes }),
  } as GroupDropOff;
  if (!groupDropOffSchema.safeParse(drop).success) {
    return { ok: false, error: "Those days do not work: the pick-up is before the drop-off." };
  }
  writes.push(
    existing === undefined
      ? { entity: "groupDropOffs", operation: "create", recordId: dropId, after: drop }
      : {
          entity: "groupDropOffs",
          operation: "update",
          recordId: dropId,
          before: existing,
          after: drop,
        },
  );

  const result: AddOwnerResult = {
    group: { id: group.id, name: group.name },
    owner: { id: owner.id, name: owner.name, new: newOwner },
    dropOff: {
      id: dropId,
      new: existing === undefined,
      droppedOffOn: dayIn(droppedOffOn, timeZone),
      ...(pickUpOn === undefined ? {} : { pickUpOn: dayIn(pickUpOn, timeZone) }),
      service: GROUP_SERVICE_LABELS[service],
    },
    added,
    already,
    headCount: animalIds.length,
  };
  if (input.dryRun === true) return { ok: true, saved: false, ...result };
  if (added.length === 0) return { ok: true, saved: false, ...result };
  const saved = await writeRecords(db, propertyId, apiTokenDeviceId(token), writes, now);
  return saved.ok ? { ok: true, saved: true, ...result } : saved;
}

/* ------------------------------------------------------------------------
 * Our own cows
 * ---------------------------------------------------------------------- */

export interface AddOursInput extends Keyed {
  readonly tags: readonly string[];
}

/** Put some of the farm's own cows in a group, by tag. */
export async function addBoardOurCows(
  token: ApiToken,
  groupId: string,
  input: AddOursInput,
  now: Date,
  db: Database = database(),
): Promise<
  GroupWriteOutcome<{
    readonly group: { readonly id: string; readonly name: string };
    readonly added: readonly string[];
    readonly already: readonly string[];
    readonly unknown: readonly string[];
    readonly elsewhere: readonly string[];
  }>
> {
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((tag) => typeof tag === "string" && tag.trim() !== "")
    : [];
  if (tags.length === 0 || tags.length > MAX_HEAD)
    return { ok: false, error: "Give the tags of the cows to put in." };
  const propertyId = token.propertyId;
  const [group, groups, animals] = await Promise.all([
    repositoryFor<BreedingGroup>(db, "breedingGroups").findById(groupId as Ulid),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
  ]);
  if (group === undefined || group.propertyId !== propertyId || !live(group)) {
    return { ok: false, error: "No such group. Read the groups again for its id." };
  }
  if (group.closedOn !== undefined) return { ok: false, error: `${group.name} is closed.` };
  const ours = animals.filter(
    (animal) =>
      live(animal) &&
      animal.species === "cattle" &&
      animal.ownership !== "client" &&
      animal.sex === "female" &&
      (animal.status === "active" || animal.status === "retired"),
  );
  const added: string[] = [];
  const already: string[] = [];
  const unknown: string[] = [];
  const elsewhere: string[] = [];
  const ids = [...group.animalIds];
  for (const tag of tags) {
    const cow = ours.find(
      (animal) =>
        norm(animal.tagNumber) === norm(tag) ||
        norm(animal.secondTag) === norm(tag) ||
        norm(animal.name) === norm(tag),
    );
    if (cow === undefined) {
      unknown.push(tag.trim());
      continue;
    }
    if (ids.includes(cow.id)) {
      already.push(tagOf(cow));
      continue;
    }
    const other = groups.find(
      (candidate) =>
        candidate.id !== group.id &&
        live(candidate) &&
        candidate.closedOn === undefined &&
        candidate.animalIds.includes(cow.id),
    );
    if (other !== undefined) elsewhere.push(`${tagOf(cow)} (also in ${other.name})`);
    ids.push(cow.id);
    added.push(tagOf(cow));
  }
  const out = { group: { id: group.id, name: group.name }, added, already, unknown, elsewhere };
  if (input.dryRun === true || added.length === 0) return { ok: true, saved: false, ...out };
  const after: BreedingGroup = { ...group, animalIds: ids, updatedAt: now };
  const saved = await writeRecords(
    db,
    propertyId,
    apiTokenDeviceId(token),
    [{ entity: "breedingGroups", operation: "update", recordId: group.id, before: group, after }],
    now,
  );
  return saved.ok ? { ok: true, saved: true, ...out } : saved;
}

/* ------------------------------------------------------------------------
 * Heats and breedings, in the group being worked now
 * ---------------------------------------------------------------------- */

export interface BreedingLogInput extends Keyed {
  readonly kind: "heat" | "bred";
  readonly tags: readonly string[];
  /** When: an ISO instant. Now when not said. */
  readonly when?: string | undefined;
  /** For a heat: seen standing (true) or a rubbed patch (false). */
  readonly standing?: boolean | undefined;
  readonly note?: string | undefined;
}

/**
 * Log heats or breedings for cows in the current group, by tag, through the
 * breeder's own functions. A cow already bred this round is not bred again,
 * and a heat already logged for her within the hour is not logged twice.
 */
export async function logBoardBreeding(
  token: ApiToken,
  input: BreedingLogInput,
  now: Date,
  db: Database = database(),
): Promise<
  GroupWriteOutcome<{
    readonly group?: string | undefined;
    readonly logged: readonly string[];
    readonly skipped: readonly string[];
    readonly unknown: readonly string[];
    readonly when: string;
  }>
> {
  if (input.kind !== "heat" && input.kind !== "bred")
    return { ok: false, error: "Say heat or bred." };
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((tag) => typeof tag === "string" && tag.trim() !== "")
    : [];
  if (tags.length === 0 || tags.length > MAX_HEAD)
    return { ok: false, error: "Give the cows' tags." };
  const when = input.when === undefined ? now : new Date(input.when);
  if (Number.isNaN(when.getTime()))
    return { ok: false, error: "That time did not read as a time." };
  if (when.getTime() > now.getTime() + 5 * 60_000)
    return { ok: false, error: "That time is in the future." };
  if (when.getTime() < now.getTime() - 30 * 86_400_000)
    return { ok: false, error: "That is more than a month ago." };
  if ((input.note?.length ?? 0) > 500)
    return { ok: false, error: "Keep the note under 500 characters." };

  const propertyId = token.propertyId;
  const view = await breederView(propertyId, now, db);
  if (view.group === undefined)
    return { ok: false, error: "No breeding group is being worked now." };
  const cows = [...view.cows, ...view.visits.flatMap((visit) => visit.cows)];
  const heats =
    input.kind === "heat"
      ? (await repositoryFor<HeatRecord>(db, "heatRecords").list({ propertyId })).filter(live)
      : [];
  const logged: string[] = [];
  const skipped: string[] = [];
  const unknown: string[] = [];
  const todo: { id: Ulid; tag: string }[] = [];
  for (const tag of tags) {
    const cow = cows.find(
      (entry) => norm(entry.tag) === norm(tag) || norm(entry.secondTag) === norm(tag),
    );
    if (cow === undefined) {
      unknown.push(tag.trim());
      continue;
    }
    if (todo.some((entry) => entry.id === cow.id)) continue;
    if (input.kind === "bred" && cow.done) {
      skipped.push(`${cow.tag} (already bred or carrying)`);
      continue;
    }
    if (
      input.kind === "heat" &&
      heats.some(
        (heat) =>
          heat.animalId === cow.id &&
          Math.abs(heat.observedAt.getTime() - when.getTime()) < 60 * 60_000,
      )
    ) {
      skipped.push(`${cow.tag} (heat already logged then)`);
      continue;
    }
    todo.push({ id: cow.id, tag: cow.tag });
  }
  const out = { group: view.group.name, when: when.toISOString(), skipped, unknown };
  if (input.dryRun === true || todo.length === 0) {
    return { ok: true, saved: false, logged: todo.map((cow) => cow.tag), ...out };
  }
  const deviceId = apiTokenDeviceId(token);
  for (const cow of todo) {
    const result =
      input.kind === "heat"
        ? await breederLogHeat(
            {
              propertyId,
              deviceId,
              animalId: cow.id,
              observedAt: when,
              standing: input.standing !== false,
            },
            db,
          )
        : await breederMarkBred(
            { propertyId, deviceId, animalId: cow.id, at: when, note: input.note },
            db,
          );
    if (!result.ok) {
      return {
        ok: false,
        error: `Stopped at ${cow.tag}: ${result.reason}${logged.length > 0 ? ` Logged before it: ${logged.join(", ")}.` : ""}`,
      };
    }
    logged.push(cow.tag);
  }
  return { ok: true, saved: true, logged, ...out };
}
