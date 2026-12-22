import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";

import { SitePage } from "@/app/(public)/_components/public-shell";
import { EggOrderForm } from "@/app/(public)/eggs/egg-order-form";
import { withDeadline } from "@/lib/deadline";
import { publicEggPriceCents } from "@/lib/egg-order-store";

export const metadata = {
  title: "Order farm eggs",
  description: "Order fresh farm eggs by the half dozen. No account needed.",
};

/**
 * `/eggs`: anybody can ask for eggs. Public, no login. It never says how many
 * eggs there are, and shows a price only when the farm has set one.
 */
export const dynamic = "force-dynamic";

export default async function EggsPage() {
  // No price (the default, or when the read fails) means none is shown.
  const priceCents = await withDeadline(publicEggPriceCents(), "the egg price").catch(() => 0);
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;
  return (
    <SitePage farmName={farmName} bare>
      <div className="mx-auto w-full max-w-lg">
        <EggOrderForm priceCents={priceCents} />
      </div>
    </SitePage>
  );
}
