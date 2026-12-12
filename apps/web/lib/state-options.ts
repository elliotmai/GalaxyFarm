import { US_STATES } from "@galaxy-farm/core";

/** The states as a select wants them, by name, stored by postal code. */
export const STATE_OPTIONS = US_STATES.map((state) => ({ value: state.code, label: state.name }));
