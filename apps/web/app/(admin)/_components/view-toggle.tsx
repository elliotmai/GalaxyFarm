import { SEGMENT_TRACK_CLASS, segmentClass } from "@galaxy-farm/ui";

/**
 * A short row of choices where one is on: whose cattle, or tags against a
 * list (look K3).
 *
 * Drawn with the app's one segmented control (`SEGMENT_TRACK_CLASS`), the same
 * as the in-page tabs and the settings choices: a switch inside a page looks
 * one way everywhere, and never like the section strip, which goes to another
 * page (audit, 2026-12-14: four sub-navigation looks became one per level).
 */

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
    // The wrapper takes the show/hide classes, so they never meet the track's
    // own `flex` on one element, where the later rule in the stylesheet wins.
    <div className={`shrink-0 ${className}`}>
      <div role="group" aria-label={label} className={SEGMENT_TRACK_CLASS}>
        {choices.map((choice) => (
          <button
            key={choice.key}
            type="button"
            aria-pressed={value === choice.key}
            onClick={() => onPick(choice.key)}
            className={`${segmentClass(value === choice.key)} ${
              choice.wideOnly === true && value !== choice.key ? "max-md:hidden" : ""
            }`}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}
