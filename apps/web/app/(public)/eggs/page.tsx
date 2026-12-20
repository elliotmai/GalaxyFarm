import { AuthShell } from "@/app/(public)/_components/public-shell";
import { EggOrderForm } from "@/app/(public)/eggs/order-form";
import { readLandingBranding } from "@/lib/landing-branding";

export const metadata = { title: "Order eggs" };
export const dynamic = "force-dynamic";

/**
 * `/eggs`: anyone can order eggs by the half dozen, no login (Eli, 2026-12-20).
 * It never shows what is in stock or what anything costs.
 */
export default async function EggOrderPage() {
  const { farmName } = await readLandingBranding();
  return (
    <AuthShell farmName={farmName}>
      <EggOrderForm />
    </AuthShell>
  );
}
