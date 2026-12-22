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
    // Toasts sit over the bottom of the list on a phone; clear them first.
    const dismiss = page.getByRole("button", { name: /^Dismiss:/ });
    while ((await dismiss.count()) > 0) await dismiss.first().click();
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

const PAGE_SALE = {
  site: "cci",
  name: "The Awakening Bred Female Sale",
  saleDate: "2026-12-23",
  venue: "LiveOnline",
  sourceUrl: "https://cci.auction/auctions/6214/lots",
  lots: [
    {
      lotNumber: "4",
      name: "HNRX FANCY 537N",
      breed: "3/4 SM 1/4 AN",
      sex: "heifer",
      registration: "4773122",
      sire: "TJSC COPING WITH DESTINY 9",
      dam: "HNRX FANCY 200",
      links: [{ url: "https://cci.auction/media/1/hls/a.m3u8", kind: "video", label: "Lot video" }],
    },
    {
      lotNumber: "5",
      name: "Second Lot",
      breed: "Angus",
      registration: "AAA 19770249",
      links: [],
    },
  ],
};

test.describe("sale prospects from a sale page", () => {
  test.use({ storageState: storageStatePath("owner") });

  test("read a sale link, check registrations, paste results", async ({ page }) => {
    await page.route("**/api/import/sale-page", (route) =>
      route.fulfill({ json: { sale: PAGE_SALE } }),
    );
    await page.route("**/api/registry/sale-check", async (route) => {
      // Slow enough that the person has left the sale before it answers.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({
        json: { available: true, results: [{ key: "x", status: "missing" }] },
      });
    });
    await page.goto("/admin/cattle/prospects");

    await page.getByRole("button", { name: "Add a sale" }).first().click();
    const add = page.getByRole("dialog");
    await add.getByLabel("Sale link").fill("https://cci.auction/auctions/6214/lots");
    await add.getByRole("button", { name: "Read the sale" }).click();
    await expect(add.getByText("Found 2 lots in The Awakening Bred Female Sale.")).toBeVisible();
    await expect(add.getByPlaceholder("The Classic at Griswold")).toHaveValue(
      "The Awakening Bred Female Sale",
    );
    await add.getByRole("button", { name: "Add sale" }).click();
    await page.getByRole("link", { name: /The Awakening/ }).click();

    await expect(page.getByText("HNRX FANCY 537N")).toBeVisible();
    await expect(page.getByText("Second Lot")).toBeVisible();
    await expect(page.getByRole("region", { name: "Saved copies" })).toContainText("0 of 1 videos");

    // Straight to a lot by its number, in any order.
    await page.getByLabel("Go to lot").fill("99");
    await page.getByRole("button", { name: "Go", exact: true }).click();
    await expect(page.getByText("No lot 99 in this sale")).toBeVisible();
    await page.getByLabel("Go to lot").fill("5");
    await page.getByRole("button", { name: "Go", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Second Lot");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Tools" }).click();
    const tools = page.getByRole("dialog");
    await tools.getByLabel("Paste what the lots made").fill("4 8250\n5 no sale\n99 1000");
    await tools.getByRole("button", { name: "Save results" }).click();
    await tools.getByRole("button", { name: "Check registrations" }).click();
    const regs = page.getByRole("dialog", { name: /Registrations/ });
    await expect(
      regs.getByText(/Checking 2 animals|In the catalog|Not found yet/).first(),
    ).toBeVisible();
    await regs.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("$8,250").first()).toBeVisible();

    // The check keeps going, and says so, when you leave the sale (Eli,
    // 2026-12-22): a toast whose button opens the sale on that panel.
    const saleUrl = page.url().split("#")[0];
    await page.getByRole("link", { name: "Sale prospects" }).first().click();
    await expect(page).not.toHaveURL(saleUrl);
    await expect(page.getByText(/registrations in the catalog/)).toBeVisible();
    await page.getByRole("button", { name: "See them" }).click();
    await expect(page).toHaveURL(`${saleUrl}#panel=registrations`);
    await expect(page.getByRole("dialog", { name: /Registrations/ })).toBeVisible();
  });
});
