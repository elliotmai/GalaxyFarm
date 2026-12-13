/**
 * A short row of choices where one is on: whose cattle, or tags against a
 * list (look K3). The one that is on is tinted, not filled, so a page keeps
 * one navy thing, which is where it is.
 */

export const segmentClass = (on: boolean, display = "inline-flex") =>
  [
    display,
    "min-h-target items-center justify-center gap-2 rounded-density px-3 text-sm",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
    on ? "bg-action/15 font-semibold text-action" : "font-medium text-muted hover:text-ink",
  ].join(" ");

export interface ViewChoice<Key extends string> {
  readonly key: Key;
  readonly label: string;
  /** A view that needs a wide screen, so a phone is not offered it (it still shows there while it is the one on). */
  readonly wideOnly?: boolean;
}

/** How a list is drawn: as tags, as a list, as a table. */
export function ViewToggle<Key extends string>({
  label,
  choices,
  value,
  onPick,
  className,
}: {
  readonly label: string;
  readonly choices: readonly ViewChoice<Key>[];
  readonly value: Key;
  readonly onPick: (next: Key) => void;
  /** Where it shows: `hidden md:flex` at the top of a page, `flex md:hidden` under the list. */
  readonly className: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`shrink-0 gap-1 rounded-density border border-rule bg-panel p-1 ${className}`}
    >
      {choices.map((choice) => (
        <button
          key={choice.key}
          type="button"
          aria-pressed={value === choice.key}
          onClick={() => onPick(choice.key)}
          // Its own display class, not `hidden` beside `inline-flex`: of those two the later one in the stylesheet wins.
          className={segmentClass(
            value === choice.key,
            choice.wideOnly === true && value !== choice.key
              ? "hidden md:inline-flex"
              : "inline-flex",
          )}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
