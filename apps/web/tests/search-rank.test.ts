import { describe, expect, it } from "vitest";

import {
  rankSearch,
  readRecent,
  rememberRecent,
  type AnimalCandidate,
  type Candidate,
  type RecentStore,
  type SearchRow,
  type SearchSources,
} from "../app/(admin)/_components/search-rank.js";

/** Made-up people, animals and pages only. The first result is what the table asks for. */

const row = (key: string, title: string, line = ""): SearchRow => ({
  key,
  href: `/made/${key}`,
  title,
  line,
});

const cow = (key: string, fields: Partial<Omit<AnimalCandidate, "row">>): AnimalCandidate => ({
  row: row(key, fields.name ?? "Untagged"),
  status: "active",
  ...fields,
});

const candidate = (
  key: string,
  title: string,
  fields: readonly (string | undefined)[],
): Candidate => ({
  row: row(key, title),
  fields,
});

function sourcesWith(partial: Partial<SearchSources>): SearchSources {
  return {
    animals: [],
    people: [],
    pages: [],
    breedingGroups: [],
    places: [],
    sires: [],
    flocks: [],
    equipment: [],
    supplies: [],
    ancestors: [],
    ...partial,
  };
}

function firstResult(query: string, sources: SearchSources): string | undefined {
  const { sections } = rankSearch(query, sources);
  return sections[0]?.rows[0]?.key;
}

/** Twelve cows owned by a made-up customer, and a tag 75 on the farm, for the cases below. */
const ownerCows = Array.from({ length: 12 }, (_, index) =>
  cow(`own-${index}`, {
    name: `Cow ${index}`,
    tagNumber: String(30 + index),
    ownerName: "Dana Ferrow",
    status: "active",
  }),
);

describe("Search ranking, one case per row of the audit table", () => {
  const sources = sourcesWith({
    animals: [
      ...ownerCows,
      cow("ferrow-departed-1", {
        name: "Gone One",
        tagNumber: "21",
        ownerName: "Dana Ferrow",
        status: "departed",
      }),
      cow("tag-75", { name: "Juniper", tagNumber: "75", status: "active" }),
      cow("tag-750", { name: "Kestrel", tagNumber: "750", status: "active" }),
      cow("tag-75-departed", { name: "Old Sorrel", tagNumber: "75", status: "departed" }),
      cow("weight-note", {
        name: "Bramble",
        tagNumber: "88",
        notes: "weight gain good",
        status: "active",
      }),
      cow("dec-note", {
        name: "Pepper",
        tagNumber: "91",
        notes: "decided to keep",
        status: "active",
      }),
    ],
    people: [candidate("person-dana", "Dana Ferrow", ["Dana Ferrow", "Ferrow"])],
    pages: [
      candidate("page-invoices", "Invoices", ["Invoices", "Business › Invoices"]),
      candidate("page-weights", "Weights", ["Weights", "Cattle › Weights"]),
      candidate("page-eggs", "Eggs", ["Eggs", "Chickens › Eggs"]),
    ],
    breedingGroups: [candidate("group-december", "December Group", ["December Group", undefined])],
    places: [
      candidate("zone-pen-2", "Pen 2", ["Pen 2"]),
      candidate("zone-pasture-2", "Pasture 2", ["Pasture 2"]),
    ],
    ancestors: [candidate("ancestor-bramble", "Bramble", ["Bramble", "75"])],
  });

  it("a customer's last name puts the person first, ahead of her cattle", () => {
    expect(firstResult("ferrow", sources)).toBe("person-dana");
  });

  it("invoice puts the Invoices page first, ahead of the departed cattle", () => {
    const withInvoiceNote = sourcesWith({
      ...sources,
      animals: [
        cow("invoice-departed", { name: "Saffron", notes: "invoice sent", status: "departed" }),
      ],
    });
    expect(firstResult("invoice", withInvoiceNote)).toBe("page-invoices");
  });

  it("75 puts tag 75 on the farm first, ahead of departed 75 and an exact-tag-prefix 750", () => {
    expect(firstResult("75", sources)).toBe("tag-75");
  });

  it("weight puts the Weights page first, ahead of an animal whose notes say weight", () => {
    expect(firstResult("weight", sources)).toBe("page-weights");
  });

  it("dec puts December Group first, ahead of an animal whose notes say decided", () => {
    expect(firstResult("dec", sources)).toBe("group-december");
  });

  it("pen 2 puts the pen first, and not the pasture", () => {
    expect(firstResult("pen 2", sources)).toBe("zone-pen-2");
  });
});

describe("Search ranking, the rules behind the table", () => {
  it("ranks an exact tag above a tag that only starts with the words, and above a name match", () => {
    const sources = sourcesWith({
      animals: [
        cow("name-match", { name: "Lucky 99", tagNumber: "12" }),
        cow("prefix", { name: "Prefix", tagNumber: "9912" }),
        cow("exact", { name: "Exact", tagNumber: "99" }),
      ],
    });
    const keys = rankSearch("99", sources).sections.flatMap((s) => s.rows.map((r) => r.key));
    expect(keys).toEqual(["exact", "prefix", "name-match"]);
  });

  it("ranks before it cuts the list, so a tag match is not lost behind twelve owner matches", () => {
    const sources = sourcesWith({
      animals: [...ownerCows, cow("tag-75", { name: "Juniper", tagNumber: "75" })],
    });
    expect(firstResult("75", sources)).toBe("tag-75");
    expect(firstResult("ferrow", sources)).toBe("own-0");
  });

  it("folds departed animals into one count, and leaves them out of the sections", () => {
    const sources = sourcesWith({
      animals: [
        cow("gone-a", {
          name: "Ash",
          tagNumber: "5",
          ownerName: "Dana Ferrow",
          status: "departed",
        }),
        cow("gone-b", { name: "Birch", tagNumber: "6", ownerName: "Dana Ferrow", status: "sold" }),
        cow("here", { name: "Cedar", tagNumber: "7", ownerName: "Dana Ferrow" }),
      ],
    });
    const result = rankSearch("ferrow", sources);
    expect(result.departed.map((r) => r.key)).toEqual(["gone-a", "gone-b"]);
    expect(result.sections.flatMap((s) => s.rows.map((r) => r.key))).toEqual(["here"]);
  });

  it("offers the association catalog for a number, even when a page matched it", () => {
    const sources = sourcesWith({ pages: [candidate("p", "Report 2024", ["Report 2024"])] });
    expect(rankSearch("2024", sources).catalog).toBe(true);
  });

  it("does not offer the association catalog for a word a page already answers", () => {
    const sources = sourcesWith({
      pages: [candidate("page-eggs", "Eggs", ["Eggs", "Chickens › Eggs"])],
    });
    expect(rankSearch("eggs", sources).catalog).toBe(false);
  });

  it("offers the association catalog for words that matched nothing here", () => {
    expect(rankSearch("Montego", sourcesWith({})).catalog).toBe(true);
  });

  it("lists sires in the tank before the other animals", () => {
    const sources = sourcesWith({
      animals: [cow("other", { name: "Harbor", notes: "harbor view" })],
      sires: [candidate("sire-harbor", "Harbor Light", ["Harbor Light"])],
    });
    const labels = rankSearch("harbor", sources).sections.map((s) => s.label);
    expect(labels).toEqual(["Sires in the tank", "Other animals"]);
  });

  it("finds nothing for a word that matches nothing at all", () => {
    expect(rankSearch("zzqx", sourcesWith({}))).toEqual({
      sections: [],
      departed: [],
      catalog: true,
    });
  });
});

describe("Search, the things opened from it", () => {
  const store = (initial?: string): RecentStore & { readonly value: () => string | null } => {
    let value: string | null = initial ?? null;
    return {
      getItem: () => value,
      setItem: (_key, next) => {
        value = next;
      },
      value: () => value,
    };
  };

  it("keeps the last five opened, newest first, without repeating one", () => {
    const device = store();
    for (const n of [1, 2, 3, 4, 5, 6]) {
      rememberRecent(device, { href: `/made/${n}`, label: `Thing ${n}` });
    }
    rememberRecent(device, { href: "/made/3", label: "Thing 3" });
    expect(readRecent(device).map((hit) => hit.href)).toEqual([
      "/made/3",
      "/made/6",
      "/made/5",
      "/made/4",
      "/made/2",
    ]);
  });

  it("drops anything stored that is not a link and a label", () => {
    const device = store(JSON.stringify([{ href: "/made/1", label: "Ok" }, { href: 7 }, "bad"]));
    expect(readRecent(device)).toEqual([{ href: "/made/1", label: "Ok" }]);
  });

  it("reads nothing from unreadable storage and does not throw", () => {
    expect(readRecent(store("{not json"))).toEqual([]);
    expect(readRecent(undefined)).toEqual([]);
  });

  it("still returns the list when the device will not keep it", () => {
    const blocked: RecentStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(rememberRecent(blocked, { href: "/made/1", label: "One" })).toEqual([
      { href: "/made/1", label: "One" },
    ]);
  });
});
