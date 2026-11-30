import { LinkSignIn } from "@/app/(breeder)/breeder/link/link-sign-in";

export const metadata = { title: "Breeding group" };

/**
 * Where the breeder's link lands (spec §5.2). The token rides in the part of
 * the address after `#`, which a browser never sends to a server, so it stays
 * out of every log on the way; the page hands it over to sign him in.
 *
 * The one page under `/breeder` a signed-out visitor can reach: `middleware.ts`
 * carries the matching exception, and sends a signed-out breeder here.
 */
export default function BreederLinkPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-density">
      <LinkSignIn />
    </div>
  );
}
