import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";

import { SitePage } from "@/app/(public)/_components/public-shell";
import { EggOrderForm } from "@/app/(public)/eggs/egg-order-form";

export const metadata = {
  title: "Order farm eggs",
  description: "Order fresh farm eggs by the half dozen. No account needed.",
};

/**
 * `/eggs`: anybody can ask for eggs. Public, no login. It never says how many
 * eggs there are: the farm answers every order itself.
 */
export default function EggsPage() {
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;
  return (
    <SitePage farmName={farmName}>
      <div className="mx-auto w-full max-w-lg">
        <EggOrderForm />
      </div>
    </SitePage>
  );
}
