/** The home of each signed-in part of the app, and what its one button says. */
const HOMES = [
  { under: "/admin", label: "Go to Today" },
  { under: "/kiosk", label: "Go to the boards" },
  { under: "/account", label: "Go to your account" },
  { under: "/sitter", label: "Go to the care guide" },
] as const;

export interface WayHome {
  readonly href: string;
  readonly label: string;
}

/**
 * Where the one button goes, read from the address that was asked for.
 *
 * The worker answers with this page in place of the screen it could not
 * fetch, so the address is still that screen's, and its first part says whose
 * home fits: the farm's Today, the barn boards, a customer's account, the
 * sitter's guide. `undefined` means the home itself is what could not be
 * loaded (or a link with its own key, like the breeder's), where the only
 * honest button is "Try again".
 */
export function offlineHome(pathname: string): WayHome | undefined {
  const home = HOMES.find(({ under }) => pathname === under || pathname.startsWith(`${under}/`));
  if (home !== undefined) {
    return pathname === home.under ? undefined : { href: home.under, label: home.label };
  }
  return pathname.startsWith("/breeder") ? undefined : { href: "/", label: "Go to the front page" };
}
