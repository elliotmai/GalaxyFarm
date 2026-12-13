/**
 * The poultry module (spec §5.4).
 *
 * Flocks with an auditable headcount, egg logs built for a kiosk +1 button,
 * and a light disposition log that keeps the door open to selling eggs without
 * pretending it is a business.
 *
 * Hatching and incubation are deliberately absent — §5.4 says they are not
 * built, and the module boundary leaves the seam clean if that changes.
 *
 * A batch of meat birds is its own record beside the flock (POULTRY-R15): it
 * starts, ends on a booked day, and is read afterwards for its yield and cost.
 */

export * from "./domain/flock.js";
export * from "./domain/flock-start.js";
export * from "./domain/eggs.js";
export * from "./domain/egg-hold.js";
export * from "./domain/coop.js";
export * from "./domain/coop-door.js";
export * from "./domain/meat-batch.js";
