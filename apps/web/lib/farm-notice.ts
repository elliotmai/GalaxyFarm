import type { Ulid } from "@galaxy-farm/core";
import type { Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import { alertNotifier } from "@/lib/notifier";
import { breederPush } from "@/lib/ntfy";
import { listUsers } from "@/lib/user-store";

/**
 * Tell the owners, members and the breeder something happened in the portal.
 *
 * Best effort: a sign-up or a request is saved whether or not anybody can be
 * told, and the Customers page shows it either way.
 */
export async function tellTheFarm(
  propertyId: Ulid,
  subject: string,
  body: string,
  now: Date,
  db: Database = database(),
  /** The breeder hears about customers; an egg order is none of his business. */
  options: { readonly breeder?: boolean } = {},
): Promise<void> {
  try {
    const send = alertNotifier(process.env, db);
    if (send !== undefined) {
      const recipients = (await listUsers(propertyId, now, db))
        .filter((managed) => managed.state === "active")
        .filter((managed) => managed.user.role === "owner" || managed.user.role === "member");
      for (const managed of recipients) {
        await send
          .send({ to: managed.user.email, subject, body, trigger: "new_booking_request" })
          .catch((error: unknown) => console.error("[portal:notify]", error));
      }
    }
  } catch (error) {
    console.error("[portal:notify]", error);
  }
  // The breeder has no account here, so his phone hears through ntfy.
  if (options.breeder !== false) await breederPush(subject, body);
}
