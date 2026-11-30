"use server";

import { headers } from "next/headers";

import { can, isUlid } from "@galaxy-farm/core";

import { currentActor } from "@/lib/auth";
import {
  createBreederLink,
  listBreederLinks,
  revokeBreederLink,
  type BreederLink,
} from "@/lib/breeder-store";

/**
 * The breeder's links, from the breeding group screen. Making one hands back
 * the address once; only the token's hash is kept, so a lost link is revoked
 * and a new one made, never looked up again.
 */

async function manager() {
  const actor = await currentActor();
  return actor !== undefined && can(actor, "settings.manage", new Date()) ? actor : undefined;
}

export async function breederLinks(): Promise<BreederLink[]> {
  const actor = await manager();
  return actor === undefined ? [] : listBreederLinks(actor.propertyId);
}

export async function makeBreederLink(
  name: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const actor = await manager();
  if (actor === undefined)
    return { ok: false, error: "Only the farm's owner or members can do this." };
  const { token } = await createBreederLink(
    actor.propertyId,
    String(name).slice(0, 80),
    new Date(),
  );
  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const proto = head.get("x-forwarded-proto") ?? "https";
  return { ok: true, url: `${proto}://${host}/breeder/link#t=${token}` };
}

export async function revokeLink(id: string): Promise<{ ok: boolean }> {
  const actor = await manager();
  if (actor === undefined || !isUlid(id)) return { ok: false };
  // crud-guard: allow-unconfirmed — the screen confirms with useConfirmDelete before calling this.
  await revokeBreederLink(actor.propertyId, id, new Date());
  return { ok: true };
}
