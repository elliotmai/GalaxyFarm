"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState } from "react";

import { Button, Card, Section, TextArea, TextInput, useToast } from "@galaxy-farm/ui";
import {
  brandingConfigSchema,
  FALLBACK_FARM_NAME,
  LANDING_DEFAULTS,
  resolveBranding,
  resolveFarmName,
  type BrandingConfig,
  type Ulid,
} from "@galaxy-farm/core";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * What the farm is called (spec §5.1, §7 `/admin/settings`).
 *
 * §5.1 makes the farm name a stored value rather than a string in code, for
 * the reason this screen exists: it is injected into every page title,
 * navigation header, email template, PDF, kiosk board and the customer portal,
 * so landing on a name is one edit here rather than a search-and-replace.
 *
 * Owner-only, and the gate that matters is not this component. The tab is
 * absent without `branding.manage`, but that is presentation — §4.3 puts the
 * real check in the application layer, and here that is the sync push handler,
 * which refuses a `brandingConfigs` patch from anybody without the capability
 * whether or not a screen was involved in producing it.
 *
 * Written through the local store like everything else, so renaming the farm
 * from a phone in the barn works at zero bars and reaches the kiosk on the
 * next pull.
 */

export function BrandingScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { records: configs, loading } = useRecords<BrandingConfig>("brandingConfigs", {
    propertyId,
  });
  const api = useMutations<BrandingConfig>(
    "brandingConfigs",
    "brandingConfigs",
    brandingConfigSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const config = resolveBranding(configs);
  // The environment is the fallback until somebody sets a name, and it is what
  // the server-rendered pages are still reading — so it is what the field
  // starts from rather than an empty box.
  const stored = resolveFarmName(config, {
    NEXT_PUBLIC_FARM_NAME: process.env["NEXT_PUBLIC_FARM_NAME"],
  });

  const [draft, setDraft] = useState(stored);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // The stored value wins until somebody types, so a name synced from another
  // device is not overwritten by a stale form nobody touched.
  const value = dirty ? draft : stored;

  // The landing page's own words. Blank means the shipped text, so the fields
  // start empty and the default is shown as the placeholder.
  const landingStored = {
    region: config?.landingRegion ?? "",
    headline: config?.landingHeadline ?? "",
    summary: config?.landingSummary ?? "",
    location: config?.landingLocation ?? "",
  };
  const [landingDraft, setLandingDraft] = useState(landingStored);
  const [landingDirty, setLandingDirty] = useState(false);
  const [landingBusy, setLandingBusy] = useState(false);
  const [landingError, setLandingError] = useState<string | undefined>();
  const landingValue = landingDirty ? landingDraft : landingStored;

  async function saveLanding(event: React.FormEvent) {
    event.preventDefault();
    setLandingError(undefined);

    setLandingBusy(true);
    try {
      const patch = {
        landingRegion: landingValue.region.trim(),
        landingHeadline: landingValue.headline.trim(),
        landingSummary: landingValue.summary.trim(),
        landingLocation: landingValue.location.trim(),
      };
      // No config row yet (a new property): create it with the name the app is
      // already showing, the same row the farm name form would make, so the
      // words do not wait on a farm name being typed first.
      const result =
        config === undefined
          ? await api.create({ farmName: stored, ...patch } as never)
          : await api.update(config.id, patch as Partial<BrandingConfig>);

      if (!result.ok) {
        setLandingError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(
                result.error.issues[0]?.message ?? "Those words are not usable.",
              )
            : "Could not save that.",
        );
        return;
      }

      setLandingDirty(false);
      show({ message: "The landing page is updated", tone: "success" });
    } finally {
      setLandingBusy(false);
    }
  }

  const landingFields = [
    {
      key: "region",
      label: "Region label",
      placeholder: LANDING_DEFAULTS.region,
      multiline: false,
      max: 80,
    },
    {
      key: "headline",
      label: "Headline",
      placeholder: LANDING_DEFAULTS.headline,
      multiline: false,
      max: 160,
    },
    {
      key: "summary",
      label: "Summary sentence",
      placeholder: LANDING_DEFAULTS.summary,
      multiline: true,
      max: 400,
    },
    {
      key: "location",
      label: "Location in footer",
      placeholder: LANDING_DEFAULTS.location,
      multiline: false,
      max: 80,
    },
  ] as const;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    const farmName = value.trim();
    if (farmName === "") {
      setError("The farm needs a name.");
      return;
    }
    if (farmName === stored) {
      setDirty(false);
      return;
    }

    setBusy(true);
    try {
      const result =
        config === undefined
          ? await api.create({ farmName } as never)
          : await api.update(config.id, { farmName } as Partial<BrandingConfig>);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(
                result.error.issues[0]?.message ?? "That is not a usable name.",
              )
            : "Could not save that.",
        );
        return;
      }

      setDirty(false);
      show({ message: `The farm is now ${farmName}`, tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <RecordsWait />;

  return (
    <>
      <Section
        title="Farm name"
        description="On the navigation, emails, PDFs, kiosk boards and the customer portal."
      >
        <Card>
          <form onSubmit={(event) => void save(event)} className="flex flex-col gap-density">
            <TextInput
              label="Farm name"
              hint={
                config === undefined ? `Not set yet, so the app is using ${stored}.` : undefined
              }
              value={value}
              maxLength={80}
              onChange={(event) => {
                setDraft(event.target.value);
                setDirty(true);
              }}
              {...(error === undefined ? {} : { error })}
              required
            />

            <div className="flex flex-wrap items-center gap-2">
              {/* Named, not a bare "Save": it shares a tab with the property's
                own forms, and a column of identical buttons says nothing. */}
              <Button
                type="submit"
                busy={busy}
                disabled={!dirty}
                why={"Change the name to save it"}
              >
                Save farm name
              </Button>
              {dirty ? null : (
                <span className="text-sm text-muted">Change the name to save it.</span>
              )}
              {!dirty ? null : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    // crud-guard: allow-unconfirmed — drops an unsaved edit in a
                    // form, nothing persisted
                    setDirty(false);
                    setError(undefined);
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>

            {/*
            Said out loud because it is genuinely surprising: the working
            surfaces read the name from this device and update the moment it
            is saved, but the page title and the pages somebody sees before
            signing in are rendered on the server, which has no device to read
            from. They follow on the next deploy that sets the variable.
          */}
            <p className="text-sm text-muted">
              Changes the app at once. Pages before sign-in still say{" "}
              <strong className="text-ink">
                {process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME}
              </strong>{" "}
              until the next deploy.
            </p>
          </form>
        </Card>
      </Section>

      <Section
        title="Landing page"
        description="The words on the public front door. They change at once, with no deploy."
      >
        <Card>
          <form onSubmit={(event) => void saveLanding(event)} className="flex flex-col gap-density">
            {landingFields.map((field) =>
              field.multiline ? (
                <TextArea
                  key={field.key}
                  label={field.label}
                  hint={`Blank uses the default: ${field.placeholder}`}
                  placeholder={field.placeholder}
                  value={landingValue[field.key]}
                  maxLength={field.max}
                  onChange={(event) => {
                    setLandingDraft({ ...landingValue, [field.key]: event.target.value });
                    setLandingDirty(true);
                  }}
                />
              ) : (
                <TextInput
                  key={field.key}
                  label={field.label}
                  hint={`Blank uses the default: ${field.placeholder}`}
                  placeholder={field.placeholder}
                  value={landingValue[field.key]}
                  maxLength={field.max}
                  onChange={(event) => {
                    setLandingDraft({ ...landingValue, [field.key]: event.target.value });
                    setLandingDirty(true);
                  }}
                />
              ),
            )}

            {landingError === undefined ? null : (
              <p className="text-sm text-danger" role="alert">
                {landingError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                busy={landingBusy}
                disabled={!landingDirty}
                why={"Nothing changed yet"}
              >
                Save landing page
              </Button>
            </div>
          </form>
        </Card>
      </Section>
    </>
  );
}
