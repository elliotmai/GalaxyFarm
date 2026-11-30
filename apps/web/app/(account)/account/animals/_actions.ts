"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";
import { SEMEN_SOURCES, type SemenSource } from "@galaxy-farm/module-cattle";

import { farmContact } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import {
  calfFromForm,
  cattleFromForm,
  removeOwnerCow,
  saveOwnerCow,
  setOwnerSire,
  type CattleForm,
} from "@/lib/owner-cattle-store";
import { findUser } from "@/lib/user-store";

/**
 * A customer's own cattle, from "My cattle". The owner they write as is read
 * from their own account here, never taken from the browser.
 */

type Outcome =
  | { readonly ok: true; readonly id?: string | undefined }
  | { readonly ok: false; readonly error: string };

const SIGNED_OUT: Outcome = { ok: false, error: "Sign in again to change your cattle." };

async function owner() {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || actor.role !== "customer" || !can(actor, "records.read.own", now)) {
    return undefined;
  }
  const found = await findUser(actor.id, now);
  const contactId = found?.user.contactId;
  if (contactId === undefined) return undefined;
  if ((await farmContact(actor.propertyId, contactId)) === undefined) return undefined;
  return { propertyId: actor.propertyId, userId: actor.id, ownerId: contactId };
}

function done(): void {
  revalidatePath("/account");
  revalidatePath("/account/animals");
}

export async function saveCow(input: {
  readonly id?: string | undefined;
  readonly cow: CattleForm;
  readonly calf?: (CattleForm & { readonly sex: string }) | null | undefined;
}): Promise<Outcome> {
  const who = await owner();
  if (who === undefined) return SIGNED_OUT;
  if (input.id !== undefined && !isUlid(input.id))
    return { ok: false, error: "That cow is not one of yours." };
  const result = await saveOwnerCow(
    {
      ...who,
      ...(input.id === undefined ? {} : { id: input.id as Ulid }),
      cow: cattleFromForm(input.cow),
      calf: calfFromForm(input.calf),
    },
    new Date(),
  );
  if (!result.ok) return result;
  done();
  return { ok: true, id: result.id };
}

export async function removeCow(id: string): Promise<Outcome> {
  const who = await owner();
  if (who === undefined) return SIGNED_OUT;
  if (!isUlid(id)) return { ok: false, error: "That cow is not one of yours." };
  // crud-guard: allow-unconfirmed — the screen asks before calling this.
  const result = await removeOwnerCow({ ...who, id: id as Ulid }, new Date());
  if (!result.ok) return result;
  done();
  return { ok: true };
}

export async function changeSire(input: {
  readonly dropOffId: string;
  readonly animalId: string;
  readonly sireName: string;
  readonly semenSource: string;
}): Promise<Outcome> {
  const who = await owner();
  if (who === undefined) return SIGNED_OUT;
  if (!isUlid(input.dropOffId) || !isUlid(input.animalId)) {
    return { ok: false, error: "That cow is not in a group of yours now." };
  }
  const source = (SEMEN_SOURCES as readonly string[]).includes(input.semenSource)
    ? (input.semenSource as SemenSource)
    : null;
  const result = await setOwnerSire(
    {
      ...who,
      dropOffId: input.dropOffId as Ulid,
      animalId: input.animalId as Ulid,
      sireName: String(input.sireName ?? ""),
      semenSource: source,
    },
    new Date(),
  );
  if (!result.ok) return result;
  done();
  return { ok: true };
}
