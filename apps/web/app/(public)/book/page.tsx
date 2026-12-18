import { redirect } from "next/navigation";

/**
 * `/book` only ever routed to sign-up or sign-in (audit I5). Old links still
 * land somewhere useful: sign-up, which offers "Sign in" to an existing customer.
 */
export default function BookPage(): never {
  redirect("/signup");
}
