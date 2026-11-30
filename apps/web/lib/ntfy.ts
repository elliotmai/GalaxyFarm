/**
 * A push to the breeder's phone through ntfy (Eli, 2026-11-30).
 *
 * He has no account here and is not in the Hive household, so neither web
 * push nor Hive's notify service can reach him. He subscribes to one ntfy
 * topic instead, kept in `BREEDER_NTFY_TOPIC`. The topic is a secret (anyone
 * who knows it can read it), and ntfy.sh is a public server, so the message
 * names no customer: only what happened and where to look.
 *
 * Best effort: off when the topic is not set, and a failure is logged, never
 * thrown, so a sign-up is saved whether or not his phone buzzes.
 */

const SERVER = "https://ntfy.sh";

export function breederTopic(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  const topic = env["BREEDER_NTFY_TOPIC"]?.trim();
  return topic === undefined || topic === "" || !/^[\w-]{1,64}$/.test(topic) ? undefined : topic;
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
  env: Readonly<Record<string, string | undefined>> = process.env,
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
