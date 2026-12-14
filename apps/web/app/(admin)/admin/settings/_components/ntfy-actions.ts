"use server";

import type { ReminderAudience } from "@galaxy-farm/core";

import type { ActionResult } from "@/app/(admin)/admin/settings/_components/notification-actions";
import { currentActor } from "@/lib/auth";
import { ntfySend, ntfyTopic } from "@/lib/ntfy";

/**
 * A test push to one ntfy topic (the owner's answer to question 4: one topic
 * per kind of person). Owner only: the breeder's phone is Dad's, and only the
 * owner decides when it buzzes. The topic itself never leaves the server.
 */
export async function sendNtfyTest(audience: ReminderAudience): Promise<ActionResult> {
  const actor = await currentActor();
  if (actor === undefined || actor.role !== "owner") {
    return { ok: false, error: "Only the owner can send a test to these phones." };
  }
  if (audience !== "owner" && audience !== "breeder") {
    return { ok: false, error: "There is no such phone to test." };
  }
  const topic = ntfyTopic(audience);
  if (topic === undefined) {
    return { ok: false, error: "No topic is set for that phone yet, so there is nothing to test." };
  }
  const sent = await ntfySend(topic, {
    title: "Galaxy Farm test",
    body: "If this arrived, reminders from the farm will reach this phone.",
    tags: ["white_check_mark"],
  });
  return sent
    ? { ok: true, message: "Test sent. Check the ntfy app on that phone." }
    : { ok: false, error: "ntfy did not take the test. Try again in a minute." };
}
