import Link from "next/link";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";

import { AuthShell } from "@/app/(public)/_components/public-shell";
import { SignUpForm } from "@/app/(public)/signup/signup-form";

export const metadata = { title: "Make an account" };

/**
 * `/signup`: a customer makes their own account (spec §5.7). Public; the
 * account sees nothing until the farm links it to an owner.
 */
export default function SignUpPage() {
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;

  return (
    <AuthShell
      farmName={farmName}
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login?next=/account"
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm />
    </AuthShell>
  );
}
