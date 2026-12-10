import { SkeletonScreen } from "@galaxy-farm/ui";

/**
 * The customer portal, mid-navigation. Fewer tiles than admin; it shows less.
 *
 * It sits in `account/`, beside the pages, so its boundary is keyed by the
 * page: a tap on another tab draws this at once. One level up it was keyed by
 * `account` itself, which never changes, so a tap showed nothing until the
 * farm's records answered.
 */
export default function AccountLoading() {
  return <SkeletonScreen stats={2} rows={4} />;
}
