"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { currentActor } from "@/lib/auth";
import { writeSavedView } from "@/lib/view-store";
import {
  VIEW_COOKIE,
  VIEW_COOKIE_MAX_AGE,
  VIEW_SETTINGS,
  viewCookieValue,
  type ViewSetting,
} from "@/lib/view-setting";

/**
 * Saves the Simple or Full setting for whoever is signed in, on their row so
 * it follows them to every device, and in this device's cookie as the
 * fallback when the row cannot be read. Only an owner or a member has a choice
 * to make: every other way in has one view. A paired screen is not a person,
 * so it has none either.
 */
export async function saveView(view: ViewSetting): Promise<{ ok: boolean }> {
  const actor = await currentActor();
  if (
    actor === undefined ||
    actor.deviceId !== undefined ||
    (actor.role !== "owner" && actor.role !== "member")
  ) {
    return { ok: false };
  }
  if (!VIEW_SETTINGS.includes(view)) return { ok: false };
  try {
    await writeSavedView(actor.id, view);
  } catch (error) {
    console.error("[view:save]", error);
    return { ok: false };
  }
  (await cookies()).set(VIEW_COOKIE, viewCookieValue(view, actor.id), {
    path: "/",
    maxAge: VIEW_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true };
}

/** The Simple view's way back: Full from now on, and straight to Today. */
export async function openFullApp(): Promise<void> {
  await saveView("full");
  redirect("/admin");
}
