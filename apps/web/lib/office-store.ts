import { and, asc, desc, eq, isNull } from "drizzle-orm";

import { encodeUlid, type Contact, type Ulid } from "@galaxy-farm/core";
import { breederLinks, officeNotes, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  currentGroup,
  isLowSemenInventory,
  tankLocation,
  type BreedingGroup,
  type GroupDropOff,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";

import { database } from "@/lib/credential-store";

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

export interface OfficeView {
  readonly tank: readonly TankLine[];
  readonly straws: number;
  readonly movements: readonly Movement[];
}

export const EMPTY_OFFICE_VIEW: OfficeView = { tank: [], straws: 0, movements: [] };

/** Two weeks either side is what fits on the board and still matters. */
const WINDOW_MS = 14 * 24 * 3600_000;

export async function officeView(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<OfficeView> {
  const [straws, groups, drops, contacts] = await Promise.all([
    repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId }),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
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

  const group = currentGroup(groups, now);
  const near = (date: Date | undefined): date is Date =>
    date !== undefined && Math.abs(new Date(date).getTime() - now.getTime()) <= WINDOW_MS;
  const movements = drops
    .filter((drop) => group === undefined || drop.groupId === group.id)
    .flatMap((drop): Movement[] => {
      const owner = nameOf.get(drop.ownerId) ?? "A customer";
      const head = drop.animalIds.length;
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

  return {
    tank,
    straws: straws.reduce((total, straw) => total + straw.strawsOnHand, 0),
    movements,
  };
}
