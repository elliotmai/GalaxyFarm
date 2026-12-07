"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { ArrowDown, ArrowRight } from "@phosphor-icons/react/dist/ssr";

import {
  AnimalFace,
  type AnimalFaceProps,
  Button,
  Callout,
  Card,
  EmptyState,
  Meter,
  Pill,
  SearchSelect,
  Section,
  StatusChip,
  Tile,
  type SearchOption,
} from "@galaxy-farm/ui";
import { ownedName, surnameOf, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  allRegistrations,
  canBe,
  DEFECT_NAMES,
  HOUSE_RULE_DEFECTS,
  expectedComposition,
  maineClassFor,
  mainePercent,
  maineProgeny,
  inferAncestorSexes,
  resolveCompositionFor,
  carrierBlocksPairing,
  matingAllowed,
  matingDefectRisk,
  predictCalfColor,
  predictColor,
  relatedness,
  registrationClasses,
  relatednessVerdict,
  RELATEDNESS_GENERATIONS,
  writeExtension,
  writeRoan,
  type CattleProfile,
  type ExternalAnimal,
  type ParentRef,
} from "@galaxy-farm/module-cattle";

import { animalHref } from "@/lib/animal-slug";
import { compositionLookup } from "@/lib/composition";
import { coatResolver } from "@/lib/coat";
import { usePedigreeSource } from "@/lib/pedigree-source";
import { useRecords } from "@/lib/local/use-records";

/**
 * Before you pull the straw (spec §5.2).
 *
 * Four questions get asked at the moment somebody picks a bull, and this
 * screen answers all four at once because asked separately they get asked
 * three times and skipped the fourth:
 *
 * 1. **What will the calf be?** Each parent contributes half its own breeding.
 * 2. **What color?** Both loci together — roan takes the color Extension
 *    gave it, so black through roan is a blue roan.
 * 3. **Are they too close?** Wright's coefficient over four generations, with
 *    the shared ancestors named rather than counted.
 * 4. **Can this pairing carry a defect?** TH, PHA and DS, against the house
 *    rule that no carrier belongs on this place at all.
 *
 * Nothing here writes anything. It is a look before a decision, and the
 * decision is recorded on the form below it.
 */

/** The picked sire's name, for the button that plans with him. */
function sireOptionsLabel(key: string, options: readonly SearchOption[]): string {
  return options.find((option) => option.value === key)?.label ?? "this bull";
}

/**
 * The one way out of a plan: it opens the breeding log with this pair filled in.
 * Disabled with the reason beside it when the pair is not allowed to breed.
 */
function PlanAction({
  sireLabel,
  blocked,
  onPlan,
}: {
  readonly sireLabel: string;
  readonly blocked: string | undefined;
  readonly onPlan: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" disabled={blocked !== undefined} onClick={onPlan}>
        Plan with {sireLabel}
      </Button>
      {blocked === undefined ? null : <p className="text-sm text-muted">{blocked}</p>}
    </div>
  );
}

function percent(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

export function PairingPlanner({
  animals,
  propertyId,
  onPlan,
}: {
  readonly animals: readonly Animal[];
  readonly propertyId: Ulid;
  /** Opens the log's service form with this dam and sire chosen. */
  readonly onPlan?: (plan: {
    readonly damId: string;
    readonly sireKind: "animal" | "external";
    readonly sireId: Ulid;
  }) => void;
}) {
  const query = { propertyId };
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  // The one read this view adds: owners' names for customer cows, from the local
  // store (no network). Only the surname is used, per the ownedName rule.
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const ownerName = useMemo(() => {
    const byId = new Map(contacts.map((contact) => [contact.id, contact]));
    return (animal: Animal): string => {
      const owner = animal.ownerId === undefined ? undefined : byId.get(animal.ownerId);
      // A customer's cow is called by her owner's last name and her tag, as on the
      // group sheets ("ZZ Test ZZ 401"), not by her tag color alone.
      if (animal.ownership === "client" && owner !== undefined && animal.tagNumber !== undefined) {
        return `${surnameOf(owner)} ${animal.tagNumber}`;
      }
      return ownedName(animal, owner === undefined ? undefined : { last: surnameOf(owner) });
    };
  }, [contacts]);
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", query);
  const source = usePedigreeSource({ animals, profiles, outsiders });

  const [sireKey, setSireKey] = useState("");
  const [damId, setDamId] = useState("");

  const profileByAnimal = useMemo(
    () => new Map(profiles.map((profile) => [profile.animalId, profile])),
    [profiles],
  );

  const parse = (value: string): ParentRef | undefined => {
    if (value === "") return undefined;
    const [kind, id] = value.split(":");
    return kind === "animal" || kind === "external" ? { kind, id: id as Ulid } : undefined;
  };

  const sireRef = parse(sireKey);
  const damRef = damId === "" ? undefined : ({ kind: "animal", id: damId as Ulid } as ParentRef);

  const sireAnimal =
    sireRef?.kind === "animal" ? animals.find((a) => a.id === sireRef.id) : undefined;
  const damAnimal = animals.find((animal) => animal.id === damId);

  // A sire out of the tank is an external animal with a profile of its own on
  // the ancestors screen; a bull in the pasture has a cattle profile. Both
  // resolve to the same two things — breeding and genetics — or to nothing.
  const sireProfile = sireRef?.kind === "animal" ? profileByAnimal.get(sireRef.id) : undefined;
  const damProfile = damRef === undefined ? undefined : profileByAnimal.get(damRef.id);

  const chosen = sireRef !== undefined && damRef !== undefined;

  /**
   * What the calf would be.
   *
   * Resolved through the pedigree rather than off one field, so a bull out of
   * the tank — an ancestor record with a makeup off his own papers — counts
   * the same as a bull in the pasture, and an unpapered cow's makeup comes up
   * from her parents.
   */
  const lookup = compositionLookup(profiles, outsiders);
  const sireBreeding = sireRef === undefined ? undefined : resolveCompositionFor(sireRef, lookup);
  const damBreeding = damRef === undefined ? undefined : resolveCompositionFor(damRef, lookup);
  const composition =
    sireBreeding === undefined || damBreeding === undefined
      ? []
      : expectedComposition(sireBreeding.composition, damBreeding.composition);

  /**
   * What the calf could be papered as.
   *
   * Two answers, and they are not the same question. `registrationClasses`
   * reads the calf's makeup against each association's thresholds; the AMAA
   * *upgrading chart* is a lookup on the parents' own classes and is
   * deliberately more generous than halving in places — a Fullblood bull on a
   * 3/8 cow gives 11/16 by arithmetic and registers as 3/4. Where the two
   * disagree, the chart is what papers get issued on.
   */
  const upgrade =
    sireBreeding === undefined || damBreeding === undefined
      ? undefined
      : maineProgeny(
          maineClassFor(mainePercent(sireBreeding.composition)),
          maineClassFor(mainePercent(damBreeding.composition)),
        );
  const eligibility = registrationClasses(composition);

  /**
   * The calf's color, off what can be *worked out* about the parents.
   *
   * This used to need a hair card on both sides and so said "no color
   * genotype on file" for every pairing anybody actually made — there is a
   * card for almost nothing here. A red cow is `e/e` whether or not a lab ever
   * said so, and a bull who has thrown a red calf carries red whatever his own
   * page says.
   *
   * The Punnett squares below still want settled pairs, so they appear only
   * where both parents have them; the outcome list does not, and is the part
   * that matters standing at a chute.
   */
  const coats = useMemo(() => coatResolver({ profiles, outsiders }), [profiles, outsiders]);
  const sireCoat = sireRef === undefined ? undefined : coats.of(sireRef);
  const damCoat = damRef === undefined ? undefined : coats.of(damRef);
  const calfColor =
    sireCoat === undefined || damCoat === undefined
      ? undefined
      : predictCalfColor(sireCoat, damCoat);

  const color =
    sireProfile?.coatGenotype === undefined || damProfile?.coatGenotype === undefined
      ? undefined
      : predictColor(sireProfile.coatGenotype, damProfile.coatGenotype);

  const kinship =
    sireRef === undefined || damRef === undefined
      ? undefined
      : relatedness(sireRef, damRef, source, RELATEDNESS_GENERATIONS);
  const verdict =
    kinship === undefined ? undefined : relatednessVerdict(kinship.inbreedingCoefficient);

  const defects =
    sireProfile === undefined || damProfile === undefined
      ? undefined
      : matingAllowed(sireProfile.geneticTests, damProfile.geneticTests);
  // Ours blocks; a pairing of two customers' cattle is information only.
  const carrierGate =
    sireProfile === undefined || damProfile === undefined
      ? undefined
      : carrierBlocksPairing(sireProfile.geneticTests, damProfile.geneticTests, {
          sireCustomer: sireAnimal?.ownership === "client",
          damCustomer: damAnimal?.ownership === "client",
        });
  const risks =
    sireProfile === undefined || damProfile === undefined
      ? []
      : matingDefectRisk(sireProfile.geneticTests, damProfile.geneticTests);

  /**
   * Bulls only.
   *
   * The list used to be every ancestor on file, cows included — and a cow
   * picked as a sire produces a color prediction, a relatedness figure and a
   * breed makeup that all look perfectly ordinary and are all nonsense.
   */
  const sexes = inferAncestorSexes(outsiders, [...profiles, ...outsiders]);

  const sireOptions: SearchOption[] = [
    ...animals
      .filter(
        (animal) =>
          animal.species === "cattle" && animal.sex === "male" && animal.status === "active",
      )
      .map((animal) => ({
        value: `animal:${animal.id}`,
        label: ownedName(animal, undefined),
        ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
        group: "Ours",
      })),
    ...[...outsiders]
      .filter((entry) => canBe(sexes.get(entry.id), "male"))
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((entry) => {
        const papers = allRegistrations(entry)
          .map((registration) => `${registration.association} ${registration.regNumber}`)
          .join(" · ");
        return {
          value: `external:${entry.id}`,
          label: entry.name,
          ...(papers === "" ? {} : { detail: papers }),
          group: sexes.get(entry.id)?.sex === undefined ? "Not yet placed" : "On the papers",
        };
      }),
  ];

  /**
   * Best matches for the dam picked: each bull on the list run through the
   * same two checks the pair below uses (the relatedness verdict, and the
   * carrier check where both have genetic tests on file). Ranked from what is
   * already known; nothing is read, saved or assumed. A bull with no tests on
   * file has no carrier line, and the chip says so by leaving it out.
   */
  const matches = useMemo(() => {
    if (damId === "") return [];
    const damNow: ParentRef = { kind: "animal", id: damId as Ulid };
    const damTests = profileByAnimal.get(damId as Ulid)?.geneticTests;
    const candidates: { option: SearchOption; ref: ParentRef; face: AnimalFaceProps }[] = [];
    for (const animal of animals) {
      if (animal.species !== "cattle" || animal.sex !== "male" || animal.status !== "active") {
        continue;
      }
      const name = ownedName(animal, undefined);
      candidates.push({
        option: { value: `animal:${animal.id}`, label: name },
        ref: { kind: "animal", id: animal.id },
        // Her own face off what is already on the animal; no lookup, no fetch.
        face: {
          name,
          ...(animal.color === undefined ? {} : { coat: animal.color }),
          ...(animal.tagNumber === undefined
            ? {}
            : { tag: { number: animal.tagNumber, color: animal.tagColor } }),
        },
      });
    }
    const sexOf = inferAncestorSexes(outsiders, [...profiles, ...outsiders]);
    for (const entry of outsiders) {
      if (!canBe(sexOf.get(entry.id), "male")) {
        continue;
      }
      candidates.push({
        option: { value: `external:${entry.id}`, label: entry.name },
        ref: { kind: "external", id: entry.id },
        face: { name: entry.name },
      });
    }
    return candidates
      .map(({ option, ref, face }) => {
        const report = relatedness(ref, damNow, source, RELATEDNESS_GENERATIONS);
        const verdict = relatednessVerdict(report.inbreedingCoefficient);
        const sireTests =
          ref.kind === "animal" ? profileByAnimal.get(ref.id)?.geneticTests : undefined;
        const defects =
          sireTests === undefined || damTests === undefined
            ? undefined
            : matingAllowed(sireTests, damTests);
        const sireIsCustomer =
          ref.kind === "animal" &&
          animals.find((animal) => animal.id === ref.id)?.ownership === "client";
        const blocking =
          sireTests === undefined || damTests === undefined
            ? false
            : carrierBlocksPairing(sireTests, damTests, {
                sireCustomer: sireIsCustomer,
                damCustomer: damAnimal?.ownership === "client",
              }).blocking;
        return {
          option,
          face,
          coefficient: report.inbreedingCoefficient,
          verdict,
          defects,
          blocking,
        };
      })
      .sort((a, b) => {
        // Closest to unrelated first, then the too-close ones, and carrier
        // pairs last of all: they stay on the list (Eli confirmed) but are
        // never the first thing a person's eye lands on.
        const rank = (match: typeof a) =>
          match.defects?.allowed === false ? 2 : match.verdict.level === "refuse" ? 1 : 0;
        return rank(a) - rank(b) || a.coefficient - b.coefficient;
      })
      .slice(0, 8);
  }, [damId, animals, outsiders, profiles, profileByAnimal, source]);
  const matchDam = damId === "" ? undefined : animals.find((animal) => animal.id === damId);

  const damOptions: SearchOption[] = animals
    .filter(
      (animal) =>
        animal.species === "cattle" && animal.sex === "female" && animal.status === "active",
    )
    .map((animal) => ({
      value: animal.id,
      label: ownerName(animal),
      ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
    }));

  return (
    <div className="flex flex-col gap-density">
      <Section title="Try a pairing" description="Nothing here is saved.">
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
          <SearchSelect
            label="Sire"
            hint="Bulls only — ours and the ones on the papers."
            value={sireKey}
            placeholder="Choose a bull"
            options={sireOptions}
            onChange={setSireKey}
          />
          <SearchSelect
            label="Dam"
            value={damId}
            placeholder="Choose a cow"
            options={damOptions}
            onChange={setDamId}
          />
        </div>
      </Section>

      {matchDam === undefined ? null : (
        <Section
          title={`Best matches for ${ownerName(matchDam)}`}
          description="Ranked from the pedigree and the genetic tests on file. Pick one to try it below."
        >
          {matches.length === 0 ? (
            <p className="text-density text-muted">No bull on the list to compare with her yet.</p>
          ) : (
            <ul
              aria-label="Best matches"
              className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
            >
              {matches.map((match) => {
                const on = sireKey === match.option.value;
                return (
                  <li key={match.option.value}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSireKey(on ? "" : match.option.value)}
                      className={`flex min-h-target w-full flex-wrap items-center justify-between gap-2 px-density py-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action ${on ? "bg-action/10" : ""}`}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="flex min-w-0 items-center gap-3">
                          <AnimalFace {...match.face} size="sm" />
                          <span className="flex min-w-0 flex-col">
                            <span className="font-semibold text-ink">
                              {on ? "Picked: " : ""}
                              {match.option.label}
                            </span>
                            <span className="text-sm text-muted">
                              {match.coefficient === 0
                                ? "Not related within the pedigree on file"
                                : `${percent(match.coefficient)} inbred`}
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        {match.defects?.allowed === false ? (
                          match.blocking ? (
                            <StatusChip kind="danger" label="Carrier pair" />
                          ) : (
                            <StatusChip kind="info" label="Carrier (customer)" />
                          )
                        ) : null}
                        {match.verdict.level === "refuse" ? (
                          <StatusChip kind="danger" label="Too close" />
                        ) : match.verdict.level === "caution" ? (
                          <StatusChip kind="withheld" label="Close kin" />
                        ) : match.verdict.level === "note" ? (
                          <StatusChip kind="info" label="Line breeding" />
                        ) : match.defects?.allowed === false ? (
                          // A carrier pair is never a fit, whatever the pedigree says.
                          match.blocking ? (
                            <StatusChip
                              kind="danger"
                              label={`Blocked: carries ${match.defects.carried.join(", ")}`}
                            />
                          ) : (
                            <StatusChip kind="withheld" label="Customer's call" />
                          )
                        ) : (
                          <StatusChip kind="done" label="Good fit" />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      {!chosen ? (
        <EmptyState
          title="Pick a sire and a dam"
          detail="Breeding, color, relatedness and defect risk for the calf."
        />
      ) : (
        <>
          {/*
            The refusals lead. A carrier pairing and a parent-offspring pairing
            are not findings to scroll past — they are the answer, and the rest
            of the page is detail about a mating that should not happen.
          */}
          {defects !== undefined && !defects.allowed ? (
            <Callout
              tone={carrierGate?.blocking === false ? "action" : "danger"}
              title={`This pairing carries ${defects.carried.map((defect) => defect).join(" and ")}`}
            >
              {defects.carried.map((defect) => `${DEFECT_NAMES[defect]} (${defect})`).join(", ")}.
              {carrierGate?.blocking === false
                ? " Both are customers' cattle: information only, their herd to breed."
                : " No carrier belongs on this place."}
            </Callout>
          ) : null}

          {verdict !== undefined && (verdict.level === "refuse" || verdict.level === "caution") ? (
            <Callout
              tone={verdict.level === "refuse" ? "danger" : "action"}
              title="These two are close"
            >
              {verdict.summary}
            </Callout>
          ) : null}

          <div className="gf-stat-row">
            <Tile
              label="Inbreeding"
              value={
                kinship === undefined ? "—" : `${(kinship.inbreedingCoefficient * 100).toFixed(1)}%`
              }
              tone={
                verdict?.level === "refuse" || verdict?.level === "caution"
                  ? "danger"
                  : verdict?.level === "note"
                    ? "action"
                    : "calm"
              }
              emphasis={verdict?.level === "refuse"}
              hint={`Over ${RELATEDNESS_GENERATIONS} generations`}
            />
            <Tile
              label="Shared ancestors"
              value={kinship?.common.length ?? 0}
              tone={(kinship?.common.length ?? 0) > 0 ? "identity" : "calm"}
            />
            <Tile
              label="Defect risk"
              value={defects === undefined ? "—" : defects.allowed ? "none" : "carrier"}
              tone={defects?.allowed === false ? "danger" : "calm"}
              emphasis={defects?.allowed === false}
            />
            <Tile
              label="Untested for"
              value={defects?.untested.length ?? HOUSE_RULE_DEFECTS.length}
              tone={(defects?.untested.length ?? 1) > 0 ? "action" : "calm"}
              hint={
                (defects?.untested.length ?? 1) > 0
                  ? defects?.untested.join(", ")
                  : "All three on file"
              }
            />
          </div>

          {onPlan === undefined || damRef === undefined || sireRef === undefined ? null : (
            <PlanAction
              sireLabel={sireOptionsLabel(sireKey, sireOptions)}
              blocked={
                damAnimal?.ownership === "client"
                  ? "Customers' cows are bred through their breeding group, not this log."
                  : carrierGate?.blocking === true
                    ? "A carrier pair: no carrier belongs on this place."
                    : verdict?.level === "refuse"
                      ? "These two are too close to breed."
                      : undefined
              }
              onPlan={() =>
                onPlan({
                  damId,
                  sireKind: sireRef.kind === "animal" ? "animal" : "external",
                  sireId: sireRef.id,
                })
              }
            />
          )}

          <Section
            title="The calf's breeding"
            description="Each parent contributes half of its own."
          >
            {composition.length === 0 ? (
              <EmptyState
                title="Not enough on file"
                detail="Both parents need a breed composition on their profile."
              />
            ) : (
              <Card>
                <div className="flex flex-col gap-3">
                  {composition.map((share) => (
                    <div key={share.breed} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-density text-ink">{share.breed}</span>
                        <Pill tone="identity">{share.percent}%</Pill>
                      </div>
                      <Meter value={share.percent / 100} tone="identity" />
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {composition.length === 0 ? null : (
              <Card title="What it could be papered as">
                <div className="flex flex-col gap-3">
                  {eligibility.classes.map((entry) => (
                    <div key={`${entry.association}-${entry.name}`} className="flex flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <Pill tone="identity">{entry.association}</Pill>
                        <span className="text-density font-medium text-ink">{entry.name}</span>
                      </span>
                      <span className="text-sm text-muted">{entry.because}</span>
                      {entry.alsoRequires === undefined
                        ? null
                        : entry.alsoRequires.map((condition) => (
                            <span key={condition} className="text-sm text-muted">
                              · also needs: {condition}
                            </span>
                          ))}
                    </div>
                  ))}

                  {upgrade === undefined ? null : (
                    <div className="flex flex-col gap-1 border-t border-edge pt-3">
                      <span className="flex flex-wrap items-center gap-2">
                        <Pill tone="identity">Maine-Anjou</Pill>
                        <span className="text-density font-medium text-ink">
                          Upgrading chart: {upgrade.label}
                        </span>
                        {upgrade.paper === undefined ? null : (
                          <Pill tone={upgrade.paper === "High Maine" ? "calm" : "neutral"}>
                            {upgrade.paper} papers
                          </Pill>
                        )}
                      </span>
                      {/*
                        The chart is a lookup on the parents' registered
                        classes, not a calculation on the calf's percentage,
                        and it is more generous than halving in places — a
                        Fullblood bull on a 3/8 cow gives 11/16 by arithmetic
                        and registers as 3/4. Shown beside the percentage
                        rather than instead of it, because a breeder needs
                        both: one is what the calf is, the other is what the
                        association will paper it as.
                      */}
                      <span className="text-sm text-muted">
                        AMAA chart, off both parents&apos; classes — what papers are issued on.
                      </span>
                      {upgrade.conditions.map((condition) => (
                        <span key={condition} className="text-sm text-muted">
                          · {condition}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            )}
          </Section>

          <Section
            title="What color"
            description="Both loci together, from the parents' coats and pedigrees. Roan takes the color Extension gave it, so black through roan is a blue roan."
          >
            {calfColor === undefined || calfColor.outcomes.length === 0 ? (
              <EmptyState
                title="Nothing to go on yet"
                detail={
                  sireCoat === undefined
                    ? "That bull is not on file, so there is no coat and no pedigree to work from."
                    : damCoat === undefined
                      ? "That cow is not on file, so there is no coat and no pedigree to work from."
                      : "Record a color on each parent — that is usually enough."
                }
              />
            ) : (
              <div className="flex flex-col gap-density">
                <Card>
                  <div className="flex flex-col gap-3">
                    {calfColor.outcomes.map((outcome) => (
                      <div key={outcome.name} className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-density text-ink">{outcome.name}</span>
                          <Pill tone="action">{percent(outcome.chance)}</Pill>
                        </div>
                        <Meter value={outcome.chance} tone="action" />
                      </div>
                    ))}
                    {calfColor.missing.length === 0 ? null : (
                      <ul className="flex flex-col gap-1 text-sm text-muted">
                        {calfColor.missing.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Card>

                {color === undefined ? null : (
                  <Card title="Off the hair cards">
                    <div className="flex flex-col gap-3">
                      {color.outcomes.map((outcome) => (
                        <div key={outcome.label} className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-density text-ink">
                              {outcome.label}
                              {outcome.carriesRed === true ? (
                                <span className="ml-2 text-sm text-muted">carries red</span>
                              ) : null}
                            </span>
                            <span className="flex items-center gap-2">
                              <Pill tone="action">{percent(outcome.chance)}</Pill>
                            </span>
                          </div>
                          <Meter value={outcome.chance} tone="action" />
                          <p className="text-sm text-muted">{outcome.genotypes.join(" · ")}</p>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/*
                  The squares themselves, where both parents are hair-carded. A
                  breeder reads four boxes and checks them; a bar chart of
                  percentages has to be taken on trust. Shown only for typed
                  parents because a square drawn over an unsettled pair would
                  be four boxes of guesswork wearing the same clothes.
                */}
                <div className="grid grid-cols-1 gap-density md:grid-cols-2">
                  {color?.extensionSquare === undefined ? null : (
                    <PunnettTable
                      title="Extension — black or red"
                      square={color.extensionSquare.map((row) =>
                        row.map((cell) => writeExtension(cell.genotype)),
                      )}
                      sire={sireProfile?.coatGenotype?.extension ?? []}
                      dam={damProfile?.coatGenotype?.extension ?? []}
                    />
                  )}
                  {color?.roanSquare === undefined ? null : (
                    <PunnettTable
                      title="Roan — solid, roan or white"
                      square={color.roanSquare.map((row) =>
                        row.map((cell) => writeRoan(cell.genotype)),
                      )}
                      sire={sireProfile?.coatGenotype?.roan ?? []}
                      dam={damProfile?.coatGenotype?.roan ?? []}
                    />
                  )}
                </div>

                {color === undefined ? null : (
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
                    {color.caveats.map((caveat) => (
                      <li key={caveat}>{caveat}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Section>

          <Section
            title="How close they are"
            description={`Wright's coefficient, ${RELATEDNESS_GENERATIONS} generations`}
          >
            {kinship === undefined ? null : kinship.pedigreeIncomplete &&
              kinship.common.length === 0 ? (
              // Silence is not a clean bill: with no parents recorded, "no
              // common ancestors" is what an empty pedigree always says.
              <p className="text-sm text-action">
                Not enough pedigree to say — set both animals&apos; sire and dam first.
              </p>
            ) : kinship.common.length === 0 ? (
              <p className="text-sm text-muted">{verdict?.summary}</p>
            ) : (
              <>
                <p className="text-sm text-muted">{verdict?.summary}</p>
                {/* One row per shared ancestor: who, the two routes to them as
                    one line, and their share of the figure as the one chip. */}
                <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                  {kinship.common.map((ancestor) => (
                    <li
                      key={`${ancestor.ref.kind}:${ancestor.ref.id}`}
                      className="flex items-center justify-between gap-3 px-density py-3"
                    >
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-semibold text-ink">
                          {ancestor.name}
                          {ancestor.regNumber === undefined ? null : (
                            <span className="ml-2 text-sm font-normal text-muted">
                              {ancestor.regNumber}
                            </span>
                          )}
                        </span>
                        <span className="text-sm text-muted">
                          {ancestor.viaSire === 0
                            ? "Is the sire"
                            : `${ancestor.viaSire} up the sire`}
                          {" · "}
                          {ancestor.viaDam === 0 ? "is the dam" : `${ancestor.viaDam} up the dam`}
                        </span>
                      </span>
                      <span className="shrink-0">
                        <Pill tone="identity">{(ancestor.contribution * 100).toFixed(1)}%</Pill>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section
            title="Defects"
            description="TH, PHA and DS — simple recessives; a carrier looks healthy."
          >
            {sireProfile === undefined || damProfile === undefined ? (
              <EmptyState
                title="No test results on file"
                detail="Record results on each animal's profile. Untested is not free."
              />
            ) : risks.length === 0 ? (
              <p className="text-sm text-calm">Both free of everything on file.</p>
            ) : (
              // A row per defect: the name, both parents' status and the odds
              // as one line, and a chip only where a calf could be affected or
              // one side is untested — the cases somebody has to act on.
              <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                {risks.map((risk) => (
                  <li
                    key={risk.defect}
                    className="flex items-center justify-between gap-3 px-density py-3"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-semibold text-ink">
                        {risk.defect}
                        <span className="ml-2 text-sm font-normal text-muted">
                          {DEFECT_NAMES[risk.defect]}
                        </span>
                      </span>
                      <span className="text-sm text-muted">
                        Sire {risk.sire.replace(/_/g, " ")} · dam {risk.dam.replace(/_/g, " ")}
                        {risk.affectedChance > 0
                          ? ` · ${percent(risk.carrierChance)} carriers`
                          : risk.uncertain
                            ? ""
                            : ` · no affected calves, ${percent(risk.carrierChance)} carriers`}
                      </span>
                    </span>
                    {risk.affectedChance > 0 ? (
                      <span className="shrink-0">
                        <Pill tone="danger">{percent(risk.affectedChance)} affected</Pill>
                      </span>
                    ) : risk.uncertain ? (
                      // Not a clean result — no result.
                      <span className="shrink-0">
                        <Pill tone="action">Untested</Pill>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <p className="text-sm text-muted">
            {sireAnimal === undefined ? null : (
              <>
                <Link
                  href={animalHref(sireAnimal)}
                  className="relative before:absolute before:-inset-y-3 before:-inset-x-1 before:content-[''] text-action underline"
                >
                  {ownedName(sireAnimal, undefined)}
                </Link>
                {" · "}
              </>
            )}
            {damAnimal === undefined ? null : (
              <Link
                href={animalHref(damAnimal)}
                className="relative before:absolute before:-inset-y-3 before:-inset-x-1 before:content-[''] text-action underline"
              >
                {ownedName(damAnimal, undefined)}
              </Link>
            )}
          </p>
        </>
      )}
    </div>
  );
}

/** The four boxes, laid out the way a breeder draws them. */
function PunnettTable({
  title,
  square,
  sire,
  dam,
}: {
  readonly title: string;
  readonly square: readonly (readonly string[])[];
  readonly sire: readonly string[];
  readonly dam: readonly string[];
}) {
  return (
    <Card title={title}>
      <table className="w-full border-collapse text-center text-density">
        <caption className="sr-only">{title} Punnett square</caption>
        <thead>
          <tr>
            <th scope="col" className="p-2 text-sm font-normal text-muted">
              <span className="inline-flex items-center gap-1">
                sire <ArrowDown aria-hidden focusable="false" size="1em" /> dam{" "}
                <ArrowRight aria-hidden focusable="false" size="1em" />
              </span>
            </th>
            {dam.map((allele, index) => (
              <th key={`${allele}-${index}`} scope="col" className="p-2 text-ink">
                {allele}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {square.map((row, rowIndex) => (
            <tr key={`${sire[rowIndex]}-${rowIndex}`}>
              <th scope="row" className="p-2 text-ink">
                {sire[rowIndex]}
              </th>
              {row.map((genotype, cellIndex) => (
                <td
                  key={`${genotype}-${cellIndex}`}
                  className="rounded-density border border-edge p-2 text-ink"
                >
                  {genotype}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
