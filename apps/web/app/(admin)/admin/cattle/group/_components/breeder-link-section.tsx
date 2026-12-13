"use client";

import { useEffect, useState } from "react";

import { Button, Section, TextInput, useConfirmDelete, useToast } from "@galaxy-farm/ui";

import type { BreederLink } from "@/lib/breeder-store";

import { breederLinks, makeBreederLink, revokeLink } from "./breeder-link-actions";
import { formatDay } from "./format";

/**
 * The breeder's way in. He is not in the household, so he gets a link: it
 * opens his page (mark bred, needs bred, log a heat, feed) and nothing else.
 */
export function BreederLinkSection({
  title = "Breeder's link",
  description = "For whoever breeds the group. It opens mark bred, needs bred, log a heat and feed, and nothing else on the farm.",
  offerOffice = false,
}: {
  readonly title?: string;
  readonly description?: string;
  /** Offer a link for the office tablet, which opens the office screen. */
  readonly offerOffice?: boolean;
} = {}) {
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [links, setLinks] = useState<BreederLink[]>([]);
  const [name, setName] = useState("Dad");
  const [office, setOffice] = useState(false);
  const [url, setUrl] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // With no signal the list stays empty; it is not a page error.
    void breederLinks()
      .then(setLinks)
      .catch(() => undefined);
  }, []);

  async function make() {
    setBusy(true);
    try {
      const result = await makeBreederLink(name);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      setUrl(office ? `${result.url}&to=office` : result.url);
      // The link is made; a list that will not refresh is said as just that.
      setLinks(await breederLinks().catch(() => links));
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (url === undefined) return;
    try {
      await navigator.clipboard.writeText(url);
      show({ message: "Link copied", tone: "success" });
    } catch {
      show({ message: "Could not copy. Press and hold the link instead.", tone: "warning" });
    }
  }

  async function revoke(link: BreederLink) {
    const ok = await confirm({
      tier: "standard",
      recordName: `${link.name}'s link`,
      entity: "breeder's link",
      dependents: [],
    });
    if (!ok) return;
    await revokeLink(link.id);
    setLinks(await breederLinks());
    show({ message: `${link.name}'s link stopped`, tone: "success" });
  }

  return (
    <Section title={title} description={description}>
      <div className="flex flex-col gap-density">
        {links.length === 0 ? null : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {links.map((link) => (
              <li
                key={link.id}
                className="flex items-center justify-between gap-density px-density py-2"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">{link.name}</span>
                  <span className="text-sm text-muted">
                    Made {formatDay(link.createdAt)}
                    {link.lastSeenAt === undefined
                      ? " · not opened yet"
                      : ` · last opened ${formatDay(link.lastSeenAt)}`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void revoke(link)}
                  className="inline-flex min-h-target shrink-0 items-center whitespace-nowrap px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  Stop link
                </button>
              </li>
            ))}
          </ul>
        )}

        {url === undefined ? (
          <div className="flex flex-col gap-3">
            {offerOffice ? (
              <div
                role="group"
                aria-label="Where the link opens"
                className="grid grid-cols-2 gap-1 rounded-density border border-rule bg-panel p-1"
              >
                {[
                  { on: false, label: "His phone", name: "Dad" },
                  { on: true, label: "Office tablet", name: "Office tablet" },
                ].map((choice) => (
                  <button
                    key={choice.label}
                    type="button"
                    aria-pressed={office === choice.on}
                    onClick={() => {
                      setOffice(choice.on);
                      setName(choice.name);
                    }}
                    className={`min-h-target rounded-density px-3 text-density font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                      office === choice.on ? "bg-action text-action-ink" : "text-ink"
                    }`}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : null}
            {offerOffice ? (
              <p className="text-sm text-muted">
                {office
                  ? "Opens the office screen: the group, the board, the tank and who is coming and going, in big type."
                  : "Opens his breeding page: mark bred, needs bred, log a heat and feed."}
              </p>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <TextInput
                label="Who it's for"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <Button variant="primary" busy={busy} onClick={() => void make()}>
                Make a link
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-density border-2 border-action bg-panel p-density">
            <p className="text-sm text-muted">
              {office
                ? "Open this on the office tablet. It is shown once: if it gets lost, stop it and make a new one."
                : `Send this to ${name}. It is shown once: if it gets lost, stop it and make a new one.`}
            </p>
            <p className="break-all font-mono text-sm text-ink">{url}</p>
            <span className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void copy()}>
                Copy link
              </Button>
              <Button variant="ghost" onClick={() => setUrl(undefined)}>
                Done
              </Button>
            </span>
          </div>
        )}
      </div>
    </Section>
  );
}
