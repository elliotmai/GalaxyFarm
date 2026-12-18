import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";

import { AuthShell } from "@/app/(public)/_components/public-shell";

import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot your password" };

/** `/login/forgot`: ask for a link to choose a new password (audit A12). */
export default function ForgotPage() {
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;
  return (
    <AuthShell farmName={farmName}>
      <ForgotForm />
    </AuthShell>
  );
}
