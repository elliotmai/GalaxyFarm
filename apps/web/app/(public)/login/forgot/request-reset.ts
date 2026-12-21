"use server";

import { headers } from "next/headers";

import { passwordResetEmail } from "@galaxy-farm/infra-email";

import { callerKey, countFailure, isLimited, type AttemptLimit } from "@/lib/attempt-limit";
import { farmName } from "@/lib/farm-name";
import { emailConfig, emailNotifier } from "@/lib/notifier";
import { startPasswordReset } from "@/lib/user-store";

export type ResetAsk = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Asks from one address, whoever they are for. */
const RESET_LIMIT: AttemptLimit = { max: 5, windowMs: 15 * 60_000 };
/** Every answer takes at least this long, so the wait does not say whether an email went out. */
const ANSWER_FLOOR_MS = 1_200;

/**
 * The link is built from the site's configured address, not from what the
 * request claims to be: a forged Host header must not put somebody else's
 * site in a reset email.
 */
async function siteOrigin(): Promise<string> {
  const configured = [
    process.env["AUTH_URL"],
    process.env["NEXTAUTH_URL"],
    process.env["URL"],
  ].find((value) => value !== undefined && value !== "");
  if (configured !== undefined) return configured.replace(/\/+$/, "");
  const host = (await headers()).get("host") ?? "localhost:3000";
  return `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
}

/**
 * "Forgot your password?": email a single-use link to the account's own inbox.
 *
 * The answer is the same whether or not the address has an account, and takes
 * about as long: the form must not become a way to ask who is a customer here.
 * The refusals below depend only on the form, the caller and the server, never
 * on the account.
 */
export async function requestPasswordReset(email: string): Promise<ResetAsk> {
  const address = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return { ok: false, error: "Enter the email address you sign in with, like name@example.com." };
  }

  const key = `reset:${callerKey(await headers())}`;
  if (isLimited(key, RESET_LIMIT)) {
    return {
      ok: false,
      error:
        "That is a lot of tries from here. Wait fifteen minutes, or ask the farm for a new link.",
    };
  }
  countFailure(key, RESET_LIMIT);

  const config = emailConfig();
  const send = emailNotifier();
  if (!config.ok || send === undefined) {
    return {
      ok: false,
      error: "This farm cannot send email yet, so ask the farm for a new link instead.",
    };
  }

  const floor = new Promise((resolve) => setTimeout(resolve, ANSWER_FLOOR_MS));
  try {
    const started = await startPasswordReset(address, new Date());
    if (started !== undefined) {
      const message = passwordResetEmail({
        farmName: await farmName(started.propertyId),
        name: started.name,
        url: `${await siteOrigin()}/invite/${encodeURIComponent(started.token)}`,
        minutes: started.minutes,
      });
      await send.send({
        to: started.email,
        subject: message.subject,
        body: message.body,
        html: message.html,
      });
    }
  } catch (error) {
    console.error("[login:reset]", error);
    await floor;
    return {
      ok: false,
      error: "That did not go through on our end. Try again in a few minutes.",
    };
  }

  await floor;
  return { ok: true };
}
