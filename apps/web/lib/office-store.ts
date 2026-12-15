import { and, asc, desc, eq, isNull } from "drizzle-orm";

import { encodeUlid, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  breederLinks,
  officeInk,
  officeNotes,
  repositoryFor,
  type Database,
} from "@galaxy-farm/infra-db";
import {
  dropHead,
  currentGroup,
  isFinished,
  isLowSemenInventory,
  tankLocation,
  type BreedingGroup,
  type GroupDropOff,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";
import { feedPurchaseSchema, type FeedPurchase, type FeedType } from "@galaxy-farm/module-feed";

import { database } from "@/lib/credential-store";
import { cleanInk, type InkStroke } from "@/lib/office-ink";
import { tombstoned, writeRecords } from "@/lib/server-write";

/**
 * The ZNT office (spec §5.2): the whiteboard, the tank and who is coming and
 * going, for the office screen on Dad's tablet and the ZNT page. Read and
 * written here on the server only; the tablet holds nothing.
 */

/* ------------------------------------------------------------------------
 * The whiteboard
 * ---------------------------------------------------------------------- */

export interface OfficeNote {
  readonly id: Ulid;
  readonly body: string;
  readonly pinned: boolean;
  readonly byName?: string | undefined;
  readonly createdAt: Date;
}

export const NOTE_MAX = 500;

/** Pinned first, then newest first: the board as it would be read. */
export async function listNotes(
  propertyId: Ulid,
  db: Database = database(),
): Promise<OfficeNote[]> {
  const rows = await db
    .select()
    .from(officeNotes)
    .where(and(eq(officeNotes.propertyId, propertyId), isNull(officeNotes.deletedAt)))
    .orderBy(desc(officeNotes.pinned), desc(officeNotes.createdAt))
    .limit(60);
  return rows.map((row) => ({
    id: row.id as Ulid,
    body: row.body,
    pinned: row.pinned,
    ...(row.byName === null ? {} : { byName: row.byName }),
    createdAt: row.createdAt,
  }));
}

export async function addNote(
  input: {
    readonly propertyId: Ulid;
    readonly body: string;
    readonly byName?: string | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<{ ok: true; id: Ulid } | { ok: false; reason: string }> {
  const body = input.body.trim();
  if (body === "") return { ok: false, reason: "Write something first." };
  if (body.length > NOTE_MAX) {
    return { ok: false, reason: `Keep it under ${NOTE_MAX} letters, like the board.` };
  }
  const id = encodeUlid(now.getTime());
  await db.insert(officeNotes).values({
    id,
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    body,
    pinned: false,
    byName: input.byName?.trim() || null,
  });
  return { ok: true, id };
}

export async function pinNote(
  propertyId: Ulid,
  id: Ulid,
  pinned: boolean,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(officeNotes)
    .set({ pinned, updatedAt: now })
    .where(and(eq(officeNotes.propertyId, propertyId), eq(officeNotes.id, id)));
}

/** Wiped, not deleted: a tombstone, so a wipe by mistake can be undone. */
export async function wipeNote(
  propertyId: Ulid,
  id: Ulid,
  by: string,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(officeNotes)
    .set({ deletedAt: now, deletedBy: by, deletedReason: "wiped", updatedAt: now })
    .where(
      and(
        eq(officeNotes.propertyId, propertyId),
        eq(officeNotes.id, id),
        isNull(officeNotes.deletedAt),
      ),
    );
}

export async function unwipeNote(
  propertyId: Ulid,
  id: Ulid,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(officeNotes)
    .set({ deletedAt: null, deletedBy: null, deletedReason: null, updatedAt: now })
    .where(and(eq(officeNotes.propertyId, propertyId), eq(officeNotes.id, id)));
}

/** The name a breeder link was made for: what his notes are signed with. */
export async function breederLinkName(
  propertyId: Ulid,
  linkId: Ulid,
  db: Database = database(),
): Promise<string | undefined> {
  const [row] = await db
    .select({ name: breederLinks.name })
    .from(breederLinks)
    .where(and(eq(breederLinks.propertyId, propertyId), eq(breederLinks.id, linkId)))
    .orderBy(asc(breederLinks.createdAt))
    .limit(1);
  return row?.name;
}

/* ------------------------------------------------------------------------
 * The tank, and who is coming and going
 * ---------------------------------------------------------------------- */

export interface TankLine {
  readonly id: Ulid;
  readonly sireName: string;
  readonly strawsOnHand: number;
  readonly low: boolean;
  readonly where?: string | undefined;
  /** The tank it sits in (Gold, ABS, Willis), for finding it in the office. */
  readonly tank?: string | undefined;
  /** A customer's name; unset when the straws are the farm's own. */
  readonly owner?: string | undefined;
}

export interface Movement {
  readonly id: Ulid;
  readonly owner: string;
  readonly kind: "arriving" | "leaving";
  readonly on: Date;
  readonly head: number;
}

/** A group as he draws it on the board: the day the CIDRs go in. */
export interface GroupRow {
  readonly id: Ulid;
  readonly name: string;
  readonly startsOn: Date;
}

/** Hay coming in: what it is counted in, and who brings it. */
export interface HayView {
  readonly feedTypeId: Ulid;
  readonly name: string;
  readonly unit: string;
  readonly vendors: readonly { readonly id: Ulid; readonly name: string }[];
  /** The last five people who brought hay, newest first: one tap, not a list of every contact. */
  readonly recent: readonly { readonly id: Ulid; readonly name: string }[];
  /** Whoever brought the last load, offered first. */
  readonly lastVendorId?: Ulid | undefined;
  readonly last?:
    { readonly quantity: number; readonly on: Date; readonly from?: string } | undefined;
}

export interface OfficeView {
  readonly tank: readonly TankLine[];
  readonly straws: number;
  readonly movements: readonly Movement[];
  readonly groups: readonly GroupRow[];
  readonly hay?: HayView | undefined;
}

export const EMPTY_OFFICE_VIEW: OfficeView = { tank: [], straws: 0, movements: [], groups: [] };

/** Two weeks either side is what fits on the board and still matters. */
const WINDOW_MS = 14 * 24 * 3600_000;

export async function officeView(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<OfficeView> {
  const [straws, groups, drops, contacts, feeds, purchases] = await Promise.all([
    repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId }),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
    repositoryFor<FeedType>(db, "feedTypes").list({ propertyId }),
    repositoryFor<FeedPurchase>(db, "feedPurchases").list({ propertyId }),
  ]);

  const nameOf = new Map(contacts.map((contact) => [contact.id, contact.name]));
  const tank = straws
    // A customer's empty cane is theirs to refill, not ours to chase; our own
    // empty or low lines stay up, because somebody has to order them.
    .filter((straw) =>
      straw.ownerContactId === undefined
        ? straw.strawsOnHand > 0 || isLowSemenInventory(straw)
        : straw.strawsOnHand > 0,
    )
    .map((straw): TankLine => {
      const owner =
        straw.ownerContactId === undefined
          ? undefined
          : (nameOf.get(straw.ownerContactId) ?? "A customer");
      return {
        id: straw.id,
        sireName: straw.sireName,
        strawsOnHand: straw.strawsOnHand,
        low:
          straw.ownerContactId === undefined &&
          (isLowSemenInventory(straw) || straw.strawsOnHand === 0),
        where: tankLocation(straw),
        ...(straw.tank === undefined ? {} : { tank: straw.tank }),
        ...(owner === undefined ? {} : { owner }),
      };
    })
    // Running low first: that is the line somebody has to act on.
    .sort((a, b) => Number(b.low) - Number(a.low) || a.sireName.localeCompare(b.sireName));

  const group = currentGroup(groups, now, drops);
  const near = (date: Date | undefined): date is Date =>
    date !== undefined && Math.abs(new Date(date).getTime() - now.getTime()) <= WINDOW_MS;
  const movements = drops
    .filter((drop) => group === undefined || drop.groupId === group.id)
    .flatMap((drop): Movement[] => {
      const owner = nameOf.get(drop.ownerId) ?? "A customer";
      const head = dropHead(drop);
      const out: Movement[] = [];
      const arriving = new Date(drop.droppedOffOn);
      if (arriving.getTime() >= now.getTime() - 24 * 3600_000 && near(arriving)) {
        out.push({ id: `${drop.id}:in` as Ulid, owner, kind: "arriving", on: arriving, head });
      }
      if (drop.pickedUpOn === undefined && near(drop.pickUpOn)) {
        out.push({
          id: `${drop.id}:out` as Ulid,
          owner,
          kind: "leaving",
          on: new Date(drop.pickUpOn),
          head,
        });
      }
      return out;
    })
    .sort((a, b) => a.on.getTime() - b.on.getTime());

  // The season as the board holds it: this group and the next ones, and the
  // last couple gone by, crossed off.
  const seasonFrom = now.getTime() - 60 * 24 * 3600_000;
  const groupRows = groups
    .filter((one) => new Date(one.startsOn).getTime() >= seasonFrom)
    // Finished groups (every cow home) leave the board.
    .filter((one) => !isFinished(one, drops, now))
    .sort((a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime())
    .slice(0, 8)
    .map((one): GroupRow => ({ id: one.id, name: one.name, startsOn: new Date(one.startsOn) }));

  return {
    tank,
    straws: straws.reduce((total, straw) => total + straw.strawsOnHand, 0),
    movements,
    groups: groupRows,
    hay: hayView(feeds, purchases, contacts),
  };
}

function hayView(
  feeds: readonly FeedType[],
  purchases: readonly FeedPurchase[],
  contacts: readonly Contact[],
): HayView | undefined {
  const hay = feeds.find((feed) => feed.active && feed.category === "hay");
  if (hay === undefined) return undefined;
  const loads = purchases
    .filter((load) => load.feedTypeId === hay.id)
    .sort((a, b) => new Date(b.purchasedOn).getTime() - new Date(a.purchasedOn).getTime());
  const last = loads[0];
  const nameOf = new Map(contacts.map((contact) => [contact.id, contact.name]));
  const from = last?.vendorContactId === undefined ? undefined : nameOf.get(last.vendorContactId);
  return {
    feedTypeId: hay.id,
    name: hay.name,
    unit: hay.unit,
    vendors: contacts
      .map((contact) => ({ id: contact.id, name: contact.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    recent: [...new Set(loads.flatMap((load) => load.vendorContactId ?? []))]
      .flatMap((id) => {
        const name = nameOf.get(id);
        return name === undefined ? [] : [{ id, name }];
      })
      .slice(0, 5),
    ...(last?.vendorContactId === undefined ? {} : { lastVendorId: last.vendorContactId }),
    ...(last === undefined
      ? {}
      : {
          last: {
            quantity: last.quantity,
            on: new Date(last.purchasedOn),
            ...(from === undefined ? {} : { from }),
          },
        }),
  };
}

const HAY_NOTE = "Logged on the office screen";

/** How long a load put in on the office screen can be taken back there. */
const HAY_UNDO_MS = 15 * 60_000;

/**
 * A load of hay dropped off (Eli: Randy brings it, and it is ours). Counted
 * now; the bill, if any, is added on the Feed screen later.
 */
export async function logHay(
  input: {
    readonly propertyId: Ulid;
    readonly deviceId: string;
    readonly feedTypeId: Ulid;
    readonly quantity: number;
    readonly vendorContactId?: Ulid | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<{ ok: true; id: Ulid } | { ok: false; reason: string }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 500) {
    return { ok: false, reason: "Count the bales: between 1 and 500." };
  }
  const feed = await repositoryFor<FeedType>(db, "feedTypes").findById(input.feedTypeId);
  if (feed === undefined || feed.propertyId !== input.propertyId) {
    return { ok: false, reason: "That feed is not on file." };
  }
  if (input.vendorContactId !== undefined) {
    const vendor = await repositoryFor<Contact>(db, "contacts").findById(input.vendorContactId);
    if (vendor === undefined || vendor.propertyId !== input.propertyId) {
      return { ok: false, reason: "Pick who brought it from the list." };
    }
  }
  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    feedTypeId: input.feedTypeId,
    quantity: input.quantity,
    purchasedOn: now,
    ...(input.vendorContactId === undefined ? {} : { vendorContactId: input.vendorContactId }),
    notes: HAY_NOTE,
  };
  if (!feedPurchaseSchema.safeParse(record).success) {
    return { ok: false, reason: "That load could not be saved." };
  }
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [{ entity: "feedPurchases", operation: "create", recordId: record.id, after: record }],
    now,
  );
  return outcome.ok ? { ok: true, id: record.id } : { ok: false, reason: outcome.error };
}

/**
 * The Undo behind "Put in" (audit E6): a load just counted on the office
 * screen, taken back. Only a load that screen wrote, and only for a quarter of
 * an hour: after that it is the Feed screen's to change, where the bill is.
 */
export async function takeBackHay(
  input: { readonly propertyId: Ulid; readonly deviceId: string; readonly id: Ulid },
  now: Date,
  db: Database = database(),
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const load = await repositoryFor<FeedPurchase>(db, "feedPurchases").findById(input.id);
  if (
    load === undefined ||
    load.propertyId !== input.propertyId ||
    load.deletedAt !== undefined ||
    load.notes !== HAY_NOTE ||
    // `purchasedOn` is the moment it was put in; the server stamps `createdAt` itself.
    now.getTime() - new Date(load.purchasedOn).getTime() > HAY_UNDO_MS
  ) {
    return { ok: false, reason: "That load can only be changed on the Feed screen now." };
  }
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [
      {
        entity: "feedPurchases",
        operation: "delete",
        recordId: load.id,
        before: load,
        after: tombstoned(load, input.deviceId, "Taken back on the office screen", now),
      },
    ],
    now,
  );
  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.error };
}

/* ------------------------------------------------------------------------
 * The ink on the whiteboard
 * ---------------------------------------------------------------------- */

export async function readInk(propertyId: Ulid, db: Database = database()): Promise<InkStroke[]> {
  const [row] = await db
    .select()
    .from(officeInk)
    .where(and(eq(officeInk.propertyId, propertyId), isNull(officeInk.deletedAt)))
    .limit(1);
  return row === undefined ? [] : (cleanInk(row.strokes) ?? []);
}

/** The whole drawing, replaced: a stroke added, erased or the board cleared. */
export async function saveInk(
  propertyId: Ulid,
  strokes: readonly InkStroke[],
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .insert(officeInk)
    .values({ id: propertyId, propertyId, createdAt: now, updatedAt: now, strokes: [...strokes] })
    .onConflictDoUpdate({
      target: officeInk.id,
      set: { strokes: [...strokes], updatedAt: now },
    });
}
