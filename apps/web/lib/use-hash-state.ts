/**
 * The in-page view hook, for screens that are not a `Tabs` strip (spec: "In-page
 * views live in the URL hash"). The logic lives in `@galaxy-farm/ui` so the
 * `Tabs` primitive can use it too; this is the app's name for it.
 */
export {
  readHashValue,
  setHashValue,
  SEARCH_HASH_LIMIT,
  useHashFlag,
  useHashSearch,
  useHashTab,
  useHashValue,
  writeHashValue,
} from "@galaxy-farm/ui";
