import { ruleById } from "./rules.js";

/**
 * Forms a customer fills in and signs on the portal (spec §5.7, §7, §12
 * Phase 5).
 *
 * A template is plain data: an id, a version, the words the customer reads and
 * the acknowledgement statements they tick. Signing is checked here, on the
 * server, whatever the browser sent. A signed record never changes; a new
 * version of a template is a new form the customer signs again.
 *
 * The statements come from the owner rules in `rules.ts`, so the wording lives
 * in one place. They are not new legal text.
 *
 * TODO(Eli): confirm the wording of every statement and the intro before a
 * real customer signs the boarding agreement. Nothing here is legal advice.
 */

export interface FormStatement {
  /** Stable key stored with each signature. Never change it once a form is signed. */
  readonly key: string;
  readonly text: string;
}

export interface FormTemplate {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly intro: string;
  readonly statements: readonly FormStatement[];
}

/** The owner-liability rule reads "A / B / C"; each part is one tick box. */
const LIABILITY_PARTS = ruleById("owner-liability").statement.split(" / ");
if (LIABILITY_PARTS.length !== 3) {
  throw new Error("owner-liability is expected to hold three statements");
}
const [liabilityDamages, liabilityNoResponsibility, liabilityMedical] = LIABILITY_PARTS as [
  string,
  string,
  string,
];

export const BOARDING_AGREEMENT: FormTemplate = {
  id: "boarding-agreement",
  version: 1,
  title: "Boarding agreement",
  intro:
    "Read each line, tick it to show you agree, then type your name. Your signed copy stays on your account.",
  statements: [
    {
      key: "owner-pays-consumables",
      text: ruleById("owner-pays-consumables").statement,
    },
    { key: "owner-liability-damages", text: liabilityDamages },
    { key: "owner-liability-no-responsibility", text: liabilityNoResponsibility },
    { key: "owner-handles-medical", text: liabilityMedical },
  ],
};

export const FORM_TEMPLATES: readonly FormTemplate[] = [BOARDING_AGREEMENT];

/** The template with this id, or undefined. Unknown ids are never guessed at. */
export function formTemplate(id: string): FormTemplate | undefined {
  return FORM_TEMPLATES.find((template) => template.id === id);
}

/** What one signing stores. Acknowledgements are statement keys, in template order. */
export interface SignedForm {
  readonly formId: string;
  readonly formVersion: number;
  readonly signedName: string;
  readonly acknowledgements: readonly string[];
  readonly signedAt: Date;
}

export const MIN_SIGNED_NAME = 2;

/** The name as it is kept: trimmed, with inner runs of spaces made single. */
export function cleanSignedName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export type SignatureCheck =
  | {
      readonly ok: true;
      readonly template: FormTemplate;
      readonly signedName: string;
      readonly acknowledgements: readonly string[];
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * Check a submitted signature against its template.
 *
 * Every statement must be acknowledged, no unknown statement may be sent, and
 * the typed name must hold at least two characters once trimmed. An unknown
 * template is rejected outright. The acknowledgements returned are in template
 * order, whatever order they arrived in.
 */
export function checkSignature(
  formId: string,
  input: { readonly acknowledgements: readonly string[]; readonly signedName: string },
): SignatureCheck {
  const template = formTemplate(formId);
  if (template === undefined) {
    return { ok: false, problems: ["That form does not exist."] };
  }

  const problems: string[] = [];
  const known = new Set(template.statements.map((statement) => statement.key));
  const sent = new Set(input.acknowledgements);

  const missing = template.statements.filter((statement) => !sent.has(statement.key));
  if (missing.length > 0) {
    problems.push("Tick every line to sign.");
  }
  if (input.acknowledgements.some((key) => !known.has(key))) {
    problems.push("One of the lines is not on this form.");
  }

  const signedName = cleanSignedName(input.signedName);
  if (signedName.length < MIN_SIGNED_NAME) {
    problems.push(`Type your full name, at least ${MIN_SIGNED_NAME} letters.`);
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    template,
    signedName,
    acknowledgements: template.statements.map((statement) => statement.key),
  };
}

/**
 * The signature on file for this template version, if any. A signature for an
 * older version does not count: the customer signs the new one.
 */
export function signatureFor<T extends SignedForm>(
  formId: string,
  formVersion: number,
  signed: readonly T[],
): T | undefined {
  return signed.find((form) => form.formId === formId && form.formVersion === formVersion);
}
