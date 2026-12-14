import { eq } from "drizzle-orm";

import { users } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import { withDeadline } from "@/lib/deadline";
import { savedView, VIEW_SETTINGS, type ViewSetting } from "@/lib/view-setting";

/**
 * The person's saved Simple or Full view, kept on their row so it follows them
 * to every device they sign in on (design requirements 2026-12-10, section 1).
 *
 * A row with nothing saved, or a read that fails, falls back to the cookie
 * this device kept before the setting moved to the row, and then to Full:
 * the full app is never locked away from anybody.
 */
export async function readSavedView(
  userId: string,
  cookie: string | undefined,
): Promise<ViewSetting> {
  try {
    const [row] = await withDeadline(
      database().select({ view: users.view }).from(users).where(eq(users.id, userId)).limit(1),
      "the saved view",
      1_500,
    );
    const view = row?.view;
    if ((VIEW_SETTINGS as readonly (string | null | undefined)[]).includes(view)) {
      return view as ViewSetting;
    }
  } catch (error) {
    console.error("[view:read]", error);
  }
  return savedView(cookie, userId);
}

/** Saves it on their row. Throws when it cannot, so the screen can say so. */
export async function writeSavedView(userId: string, view: ViewSetting): Promise<void> {
  await withDeadline(
    database().update(users).set({ view }).where(eq(users.id, userId)),
    "saving the view",
  );
}
