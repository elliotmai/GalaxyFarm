"use client";

import { useTransition } from "react";

import { Button, Card, Pill, Section, useToast } from "@galaxy-farm/ui";
import type { ReminderAudience } from "@galaxy-farm/core";

import { sendNtfyTest } from "@/app/(admin)/admin/settings/_components/ntfy-actions";

/**
 * Phone reminders through ntfy (the owner's answer to question 4, 2026-12-10):
 * one topic for the owner and one for Dad's breeder phone. Says only whether
 * each is set up, never the topic, which works like a password.
 */
export function NtfyPanel({
  topics,
}: {
  readonly topics: Readonly<Record<ReminderAudience, boolean>>;
}) {
  const [pending, start] = useTransition();
  const { show } = useToast();

  const rows: readonly { audience: ReminderAudience; who: string; what: string }[] = [
    {
      audience: "owner",
      who: "Your phone",
      what: "Due dates: vaccines, withdrawals ending, services, calving.",
    },
    {
      audience: "breeder",
      who: "Dad's phone",
      what: "Breeding group news: heats, a cow bred, straws running low.",
    },
  ];

  function test(audience: ReminderAudience) {
    start(async () => {
      const result = await sendNtfyTest(audience);
      show(
        result.ok
          ? { message: result.message, tone: "success" }
          : { message: result.error, tone: "warning" },
      );
    });
  }

  return (
    <Section
      title="Phone reminders (ntfy)"
      description="Pushes to the free ntfy app, for phones that do not sign in here."
    >
      {rows.map((row) => {
        const ready = topics[row.audience];
        return (
          <Card
            key={row.audience}
            className="flex flex-wrap items-center justify-between gap-density"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="flex items-center gap-2 text-density text-ink">
                {row.who}
                <Pill tone={ready ? "calm" : "neutral"}>{ready ? "Set up" : "Not set up"}</Pill>
              </p>
              <p className="text-sm text-muted">
                {ready
                  ? row.what
                  : "No topic is set on the website yet. Once it is, subscribe to it in the ntfy app."}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={pending || !ready}
              why={ready ? undefined : "Set a topic for this phone first"}
              onClick={() => test(row.audience)}
            >
              Send a test
            </Button>
          </Card>
        );
      })}
    </Section>
  );
}
