import { presentText } from "./branding-config.js";

/**
 * The words on the public landing page (Eli, 2026-12-07). They live on
 * BrandingConfig so they can change in settings without a deploy. A blank or
 * missing field falls back to the text the page shipped with.
 */
export const LANDING_DEFAULTS = {
  region: "Wise County, Texas",
  headline: "A family cattle operation, and a place to send a show calf.",
  /** The farm's own sentence; the business sentence follows it when there is a business name. */
  summary: "We raise registered Maine-Anjou, Chianina and Shorthorn cattle north of Fort Worth.",
  /** Said in place of the business sentence when no business name is set. */
  openingLine: "We breed customers' cows by A.I. and board show calves.",
  location: "Rhome, Texas",
} as const;

export interface LandingText {
  readonly region: string;
  readonly headline: string;
  readonly summary: string;
  readonly location: string;
}

/** The landing page's words: the config's own when set, the shipped text otherwise. */
export function resolveLandingText(
  config:
    | {
        readonly landingRegion?: unknown;
        readonly landingHeadline?: unknown;
        readonly landingSummary?: unknown;
        readonly landingLocation?: unknown;
      }
    | undefined,
): LandingText {
  const pick = (value: unknown, fallback: string) => presentText(value) ?? fallback;
  return {
    region: pick(config?.landingRegion, LANDING_DEFAULTS.region),
    headline: pick(config?.landingHeadline, LANDING_DEFAULTS.headline),
    summary: pick(config?.landingSummary, LANDING_DEFAULTS.summary),
    location: pick(config?.landingLocation, LANDING_DEFAULTS.location),
  };
}
