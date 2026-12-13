import type { ReminderAudience } from "@galaxy-farm/core";

/**
 * Pushes through ntfy: one topic per kind of person (the owner's answer to
 * question 4, 2026-12-10).
 *
 * The breeder came first (Eli, 2026-11-30): he has no account here and is not
 * in the Hive household, so neither web push nor Hive's notify service can
 * reach him, and he subscribes to the topic in `BREEDER_NTFY_TOPIC`. The owner
 * has one too now, in `OWNER_NTFY_TOPIC`, for the due-date reminders.
 *
 * A topic is a secret (anyone who knows it can read it), and ntfy.sh is a
 * public server, so no message names a customer: only what is due or what
 * happened, and where to look.
 *
 * Best effort: off when the topic is not set, and a failure is logged, never
 * thrown, so the work that caused the notice is saved whether or not a phone
 * buzzes.
 */

const SERVER = "https://ntfy.sh";

type Env = Readonly<Record<string, string | undefined>>;

const TOPIC_VARS: Readonly<Record<ReminderAudience, string>> = {
  owner: "OWNER_NTFY_TOPIC",
  breeder: "BREEDER_NTFY_TOPIC",
};

/** The topic for one kind of person, or undefined when none usable is set. */
export function ntfyTopic(audience: ReminderAudience, env: Env = process.env): string | undefined {
  const topic = env[TOPIC_VARS[audience]]?.trim();
  return topic === undefined || topic === "" || !/^[\w-]{1,64}$/.test(topic) ? undefined : topic;
}

export function breederTopic(env: Env = process.env): string | undefined {
  return ntfyTopic("breeder", env);
}

export interface NtfyMessage {
  readonly title: string;
  readonly body: string;
  /** ntfy tag names, which it draws as emoji: "cow", "calendar", "warning". */
  readonly tags?: readonly string[];
  /** Rings through a phone's do-not-disturb. For the straws, not for an oil change. */
  readonly urgent?: boolean;
  /** Where a tap on the notice lands. */
  readonly click?: string;
}

/**
 * Post one message to a topic. True when ntfy took it.
 *
 * Sent as JSON, not as headers: a title can carry a dash or an accent, and a
 * header cannot.
 */
export async function ntfySend(
  topic: string,
  message: NtfyMessage,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetcher(SERVER, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        topic,
        title: message.title,
        message: message.body,
        ...(message.tags === undefined ? {} : { tags: message.tags }),
        ...(message.urgent === true ? { priority: 5 } : {}),
        ...(message.click === undefined ? {} : { click: message.click }),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error("[ntfy]", response.status);
    return response.ok;
  } catch (error) {
    console.error("[ntfy]", error);
    return false;
  }
}

/** What his phone shows: the subject's kind of event, never who. */
export function breederMessage(subject: string): { title: string; body: string } {
  const title = subject.startsWith("New customer")
    ? "New customer signed up"
    : "A customer asked the farm for something";
  return { title, body: "Open Customers in GalaxyFarm to see it." };
}

export async function breederPush(
  subject: string,
  _body: string,
  env: Env = process.env,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const topic = breederTopic(env);
  if (topic === undefined) return;
  const { title, body } = breederMessage(subject);
  try {
    const response = await fetcher(`${SERVER}/${topic}`, {
      method: "POST",
      headers: { Title: title, Tags: "cow" },
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error("[ntfy]", response.status);
  } catch (error) {
    console.error("[ntfy]", error);
  }
}
