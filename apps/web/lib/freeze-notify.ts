import type { NotificationMessage } from "@galaxy-farm/core";

import { sendToHive, type HiveConfig } from "@/lib/hive-notify";
import { ntfySend } from "@/lib/ntfy";

/**
 * Freeze alerts reach the phone through ntfy only, never email (Eli, 2026-12-25).
 *
 * Hive's notify service first (one ntfy topic per person, their own quiet
 * hours and switches), and the owner's own ntfy topic for anyone Hive did not
 * reach. `allowed` is the recipient's own choice for this trigger: someone who
 * turned push off hears nothing, and email is never a fallback.
 */
export interface FreezeNotifyDeps {
  readonly hive: HiveConfig | undefined;
  readonly ownerTopic: string | undefined;
  readonly allowed: (message: NotificationMessage) => Promise<boolean>;
  readonly fetcher?: typeof fetch;
}

/** How many of the recipients the alert was handed to. */
export async function sendFreezeAlert(
  recipients: readonly string[],
  alert: { readonly title: string; readonly detail: string },
  deps: FreezeNotifyDeps,
): Promise<number> {
  let reached = 0;
  let ownerSent = false;
  for (const to of recipients) {
    const message: NotificationMessage = {
      to,
      subject: alert.title,
      body: alert.detail,
      trigger: "tank_freeze_warning",
    };
    if (!(await deps.allowed(message).catch(() => true))) continue;

    let viaHive = false;
    if (deps.hive !== undefined) {
      try {
        viaHive = (await sendToHive(deps.hive, message, deps.fetcher)).reached;
      } catch (error) {
        console.error("Freeze alert via Hive failed", error);
      }
    }
    if (viaHive) {
      reached += 1;
    } else if (deps.ownerTopic !== undefined && !ownerSent) {
      ownerSent = await ntfySend(
        deps.ownerTopic,
        { title: alert.title, body: alert.detail, tags: ["snowflake"] },
        deps.fetcher,
      );
      if (ownerSent) reached += 1;
    }
  }
  return reached;
}
