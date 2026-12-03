import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { postgresRegistryGraph } from "../src/index.js";

/**
 * The Postgres adapter, against a real Postgres with the catalog schema.
 *
 * Skipped unless `CATALOG_TEST_URL` names a database where Hive's
 * `20261203080000_catalog.sql` migration has been applied (cattle-graph keeps
 * a local copy at deploy/catalog.sql). The role needs to insert, because each
 * test writes its own few animals inside a transaction and rolls it back, so
 * the database is left as it was found and any crawl already in it is
 * untouched.
 */

const url = process.env["CATALOG_TEST_URL"];

/** Runs `body` against a graph over a transaction that is always rolled back. */
async function withCatalog(
  sql: postgres.Sql,
  body: (graph: ReturnType<typeof postgresRegistryGraph>) => Promise<void>,
): Promise<void> {
  const rollback = new Error("rollback");
  await sql
    .begin(async (tx) => {
      await tx`
        insert into catalog.animal (uid, name, name_norm, sex, dob, tattoo, color, horn_status)
        values
          ('T-SIRE', 'ZZT Old Sire 1A', 'ZZT OLD SIRE 1A', 'M', '2001-02-03', 'ZZT1A', 'Black', 'Polled'),
          ('T-DAM', 'ZZT Old Dam 2B', 'ZZT OLD DAM 2B', 'F', '2002-03-04', 'ZZT2B', 'Red', null),
          ('T-BULL', 'ZZT Montego Qbay 901W', 'ZZT MONTEGO QBAY 901W', 'M', '2009-06-19', 'ZZT901W', 'Black', 'Polled'),
          ('T-COW', 'ZZT Qbay Lady 5C', 'ZZT QBAY LADY 5C', 'F', '2012-01-01', 'ZZT5C', null, null),
          ('T-STUB', 'ZZT Qbay Ghost', 'ZZT QBAY GHOST', 'M', null, null, null, null)`;
      await tx`update catalog.animal set sire_uid = 'T-SIRE', dam_uid = 'T-DAM' where uid = 'T-BULL'`;
      await tx`
        insert into catalog.registration (association, reg_number, animal_uid)
        values
          ('MAINE', 'Q9402303', 'T-BULL'),
          ('CHIA', 'MAQ9359968', 'T-BULL'),
          ('MAINE', 'Q100001', 'T-SIRE'),
          ('CHIA', 'MAQ9100002', 'T-DAM'),
          ('SHORT', 'Q777777', 'T-COW')`;
      await tx`
        insert into catalog.defect_test (animal_uid, defect, status)
        values ('T-BULL', 'TH', 'Free'), ('T-BULL', 'PHA', 'Carrier'), ('T-BULL', 'AM', 'Odd')`;
      await tx`
        insert into catalog.composition (animal_uid, breed, percent)
        values ('T-BULL', 'MA', 79.57), ('T-BULL', 'AN', 14.41)`;

      await body(postgresRegistryGraph({ url: "unused", sql: tx as unknown as postgres.Sql }));
      throw rollback;
    })
    .catch((error: unknown) => {
      if (error !== rollback) throw error;
    });
}

describe.skipIf(url === undefined)("the Postgres catalog", { timeout: 30_000 }, () => {
  const sql = postgres(url ?? "postgres://unused", { max: 1, prepare: false, onnotice: () => {} });
  afterAll(async () => {
    await sql.end();
  });

  it("finds an animal by part of its name, best match first", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "montego qbay" });

      expect(result.found[0]?.name).toBe("ZZT Montego Qbay 901W");
      expect(result.atLeast).toBe(false);
    });
  });

  it("finds an animal by a number typed from the middle", async () => {
    // Trigrams answer LIKE '%...%', so "9402303" finds Q9402303.
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "9402303" });

      expect(result.found.map((animal) => animal.regNumber)).toContain("Q9402303");
    });
  });

  it("puts an exact registration number first", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "Q9402303" });

      expect(result.found[0]?.regNumber).toBe("Q9402303");
      expect(result.found[0]?.association).toBe("Maine-Anjou");
    });
  });

  it("shows a bull papered twice once, keyed by the registry filtered for", async () => {
    await withCatalog(sql, async (graph) => {
      const any = await graph.search({ text: "montego qbay" });
      const chianina = await graph.search({ text: "montego qbay", association: "Chianina" });

      expect(any.found.filter((animal) => animal.name.includes("Montego"))).toHaveLength(1);
      expect(chianina.found[0]?.regNumber).toBe("MAQ9359968");
      expect(chianina.found[0]?.registrations).toHaveLength(2);
    });
  });

  it("counts the unpapered and what the filters removed", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "qbay", sex: "male" });

      // The cow is removed by the sex filter; the ghost has no papers.
      expect(result.found.map((animal) => animal.name)).toEqual(["ZZT Montego Qbay 901W"]);
      expect(result.unpapered).toBe(1);
      expect(result.excludedByFilters).toBe(1);
    });
  });

  it("reads tests, composition and parents in the app's own words", async () => {
    await withCatalog(sql, async (graph) => {
      const bull = await graph.get("Maine-Anjou", "Q9402303");

      expect(bull?.sex).toBe("male");
      expect(bull?.dob?.toISOString().slice(0, 10)).toBe("2009-06-19");
      expect(bull?.sire).toEqual({ association: "Maine-Anjou", regNumber: "Q100001" });
      expect(bull?.dam).toEqual({ association: "Chianina", regNumber: "MAQ9100002" });
      const status = Object.fromEntries(
        (bull?.geneticTests ?? []).map((test) => [test.defect, test.status]),
      );
      // An unrecognized code is never rounded down to free.
      expect(status).toEqual({ TH: "free", PHA: "carrier", AM: "suspect" });
      expect(bull?.breedComposition).toContainEqual({ breed: "MA", percent: 79.57 });
    });
  });

  it("lists every breed it holds papers for, named", async () => {
    await withCatalog(sql, async (graph) => {
      const breeds = await graph.breeds!();
      expect(breeds).toEqual(expect.arrayContaining(["Chianina", "Maine-Anjou", "Shorthorn"]));
    });
  });

  it("filters by color, horns, birth year, clean tests and breed share", async () => {
    await withCatalog(sql, async (graph) => {
      const names = async (query: Parameters<typeof graph.search>[0]) =>
        (await graph.search(query)).found.map((animal) => animal.name);

      expect(await names({ text: "qbay", color: "BLACK", horns: "polled" })).toEqual([
        "ZZT Montego Qbay 901W",
      ]);
      expect(await names({ text: "qbay", horns: "horned" })).toEqual([]);
      expect(await names({ text: "qbay", bornFrom: 2010 })).toEqual(["ZZT Qbay Lady 5C"]);
      expect(await names({ text: "qbay", bornTo: 2009 })).toEqual(["ZZT Montego Qbay 901W"]);
      expect(
        await names({ text: "qbay", breedShare: { breed: "Maine-Anjou", percent: 75 } }),
      ).toEqual(["ZZT Montego Qbay 901W"]);
      expect(await names({ text: "qbay", breedShare: { breed: "MA", percent: 80 } })).toEqual([]);
    });
  });

  it("leaves out a carrier, and an untested animal, when asked for clean tests", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "qbay", clean: true });

      expect(result.found).toHaveLength(0);
      // The bull (a PHA carrier) and the untested cow were both removed.
      expect(result.excludedByFilters).toBe(2);
    });
  });

  it("browses by filters alone, with nothing typed", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({
        sex: "male",
        color: "black",
        horns: "polled",
        bornFrom: 2009,
        bornTo: 2009,
      });

      expect(result.found.map((animal) => animal.name)).toContain("ZZT Montego Qbay 901W");
    });
  });

  it("says nothing for a number the catalog does not hold", async () => {
    await withCatalog(sql, async (graph) => {
      expect(await graph.get("Maine-Anjou", "Q000000")).toBeUndefined();
    });
  });

  it("walks the pedigree and names each slot the way a breeder says it", async () => {
    await withCatalog(sql, async (graph) => {
      const tree = await graph.pedigree("Maine-Anjou", "Q9402303", 3);

      expect(tree.map((animal) => [animal.position, animal.name]).sort()).toEqual([
        ["dam", "ZZT Old Dam 2B"],
        ["sire", "ZZT Old Sire 1A"],
      ]);
    });
  });

  it("pages down the same order", async () => {
    await withCatalog(sql, async (graph) => {
      const first = await graph.search({ text: "zzt", limit: 2 });
      const second = await graph.search({ text: "zzt", limit: 2, offset: 2 });

      const names = [...first.found, ...second.found].map((animal) => animal.name);
      expect(new Set(names).size).toBe(names.length);
    });
  });

  it("treats what was typed as data, never as SQL or a LIKE pattern", async () => {
    await withCatalog(sql, async (graph) => {
      const result = await graph.search({ text: "%' ; drop table catalog.animal; --" });
      expect(result.found).toHaveLength(0);
      expect(await graph.get("Maine-Anjou", "Q9402303")).toBeDefined();
    });
  });
});
