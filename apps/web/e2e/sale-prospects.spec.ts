import { expect, test } from "@playwright/test";

import { storageStatePath } from "./session.js";

/**
 * Sale prospects, driven the way it is used at a sale (Eli, 2026-12-20).
 *
 * Add a sale, load a catalog from a file, walk the lots with a thumb: mark a
 * verdict and a rating, write a note, then enter what lots sold for. Runs on
 * the phone project too, because the screen exists for a phone in a barn.
 */

const LOTS = `lot,price,name,breed,sex,color,sire,dam,status,description
1,,Lucky Prada 6442P,Maine-Anjou,heifer,black,NMR MATERNAL MADE,KELLI CLONE,Open,Bred as good as any Lot 1.
2,,Miss Garth M4403,Angus,heifer,black,BOE GARTH,MISS B4446,AI bred,
3,,Rooster Cow,Simmental,cow,red,SHOW ME,OLD GIRL,AI bred,
`;

test.describe("sale prospects", () => {
  test.use({ storageState: storageStatePath("owner") });

  test("load a catalog, rate lots, enter prices", async ({ page }, info) => {
    await page.goto("/admin/cattle/prospects");

    await page.getByRole("button", { name: "Add a sale" }).first().click();
    const add = page.getByRole("dialog");
    await add.getByPlaceholder("The Classic at Griswold").fill("Test Classic");
    await add.getByRole("button", { name: "Add sale" }).click();
    await page.getByRole("link", { name: /Test Classic/ }).click();

    await page.getByRole("button", { name: "Open Tools" }).click();
    const tools = page.getByRole("dialog");
    await tools
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: "lots.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(LOTS),
      });
    await expect(tools.getByText("3 new lots")).toBeVisible();
    await tools.getByRole("button", { name: "Load 3 lots" }).click();
    await expect(tools.getByRole("button", { name: /Load/ })).toBeDisabled();
    await tools.getByLabel("Paste video links").fill("Lot 2 https://youtu.be/abc123");
    await tools.getByRole("button", { name: "Attach to lots" }).click();
    await tools.getByRole("button", { name: "Done" }).click();

    await expect(page.getByText("Miss Garth M4403")).toBeVisible();
    await page.screenshot({
      path: process.env["SHOTS"]
        ? `${process.env["SHOTS"]}/${info.project.name}-list.png`
        : "/tmp/shots-list.png",
    });

    // Walk the lots: open the first, like it, give it four stars, write a note.
    await page.getByRole("button", { name: /Lucky Prada/ }).click();
    const lot = page.getByRole("dialog");
    await lot.getByRole("button", { name: "Like", exact: true }).click();
    await lot.getByRole("button", { name: "4 of 5" }).click();
    await lot.getByLabel("Your notes").fill("Big, clean, straight legs");
    await lot.getByLabel("Most you will pay ($)").fill("9000");
    await lot.getByLabel("Most you will pay ($)").blur();
    await page.screenshot({
      path: process.env["SHOTS"]
        ? `${process.env["SHOTS"]}/${info.project.name}-lot.png`
        : "/tmp/shots-lot.png",
    });
    await lot.getByRole("button", { name: "Next lot" }).click();
    await expect(lot.getByText("Miss Garth M4403")).toBeVisible();
    await expect(lot.getByRole("link", { name: /youtu\.be/ })).toBeVisible();
    await lot.getByRole("button", { name: "Done" }).click();

    // The pick and its note survived leaving the box and the sheet.
    await page.getByRole("button", { name: /^Like \d/ }).click();
    await expect(page.getByRole("button", { name: /Lucky Prada/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Miss Garth/ })).toHaveCount(0);

    // Enter prices: lot number, price, Enter, and the next lot loads itself.
    await page.getByRole("button", { name: /^All \d/ }).click();
    await page.getByRole("button", { name: "Enter prices" }).click();
    const prices = page.getByRole("dialog");
    await expect(prices.getByLabel("Lot", { exact: true })).toHaveValue("1");
    await prices.getByLabel("Sold for ($)").fill("12500");
    await prices.getByLabel("Sold for ($)").press("Enter");
    await expect(prices.getByLabel("Lot", { exact: true })).toHaveValue("2");
    await prices.getByLabel("Sold for ($)").fill("8000");
    await prices.getByLabel("Sold for ($)").press("Enter");
    await page.screenshot({
      path: process.env["SHOTS"]
        ? `${process.env["SHOTS"]}/${info.project.name}-prices.png`
        : "/tmp/shots-prices.png",
    });
    await prices.getByRole("button", { name: "Done" }).click();

    await expect(page.getByRole("list", { name: "Lots" }).getByText("$12,500")).toBeVisible();
    await expect(page.getByText(/median \$10,250/)).toBeVisible();
  });
});
