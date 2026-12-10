import { Landing } from "@/app/(public)/_components/landing";
import { readLandingBranding } from "@/lib/landing-branding";

/**
 * Read on every request, so an edit in settings shows without a deploy. The
 * page is public and cheap, and the read it makes is short-deadlined.
 */
export const dynamic = "force-dynamic";

/**
 * Static on purpose: metadata cannot wait on the database. It describes the
 * shipped default text, which is what the page says until settings changes it.
 */
export const metadata = {
  title: "Show calf boarding in Wise County, Texas",
  description:
    "A family cattle operation north of Fort Worth, raising registered Maine-Anjou, Chianina and Shorthorn — and boarding show calves.",
};

/**
 * The landing page (spec §7).
 *
 * The names and the page's words are BrandingConfig values (§5.1), read on the
 * server from Postgres with the environment and the shipped text as fallbacks.
 * They are never string literals in a component.
 */
export default async function LandingPage() {
  const { farmName, businessName, landing } = await readLandingBranding();

  return (
    <Landing
      farmName={farmName}
      landing={landing}
      {...(businessName === undefined ? {} : { businessName })}
    />
  );
}
