// My cards: money kept in another currency, one card per bank account.
const { test, expect, signedInFresh, db } = require("./helpers");

async function openRates(page, opts) {
  await signedInFresh(page, opts);
  await page.click('[data-tab="rates"]');
  await expect(page.locator("#fxList [data-cd]").first()).toBeVisible();
}

test("currency rows say what one unit costs, in plain words", async ({ page }) => {
  await openRates(page);
  const usd = page.locator('#fxList [data-cd="USD"]');
  await expect(usd).toContainText("US dollar");
  await expect(usd).toContainText("$1 ≈ Rs");
  await usd.click();
  await expect(page.locator("#cdExplain")).toContainText("You give");
  await expect(page.locator("#cdExplain")).toContainText("So $100 gets you Rs 4,590");
  await expect(page.locator("#cdExplain")).toContainText("So $100 costs you Rs 4,782");
});

test("create a card, add money with its price, see the overall result, take some out", async ({ page }) => {
  await openRates(page);
  await page.click("#addCard");
  await page.fill("#xBank", "MCB");
  await page.fill("#xName", "Euro savings");
  await page.selectOption("#xCcy", "EUR");
  await page.click('#xSheet [data-g="color"][data-v="wine"]');
  await page.fill("#xLast4", "4821");
  await expect(page.locator("#xPrev .bcard")).toContainText("4821");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .bcard")).toContainText("Euro savings");
  await page.click('#xSheet [data-x="add"]');
  await page.fill("#xAmt", "100");
  await page.fill("#xCost", "5300");
  await expect(page.locator("#xHint")).toContainText("Rs 53.00 for each EUR");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .cardin1")).toContainText("€100.00");
  await expect(page.locator("#xSheet .cardsum")).toContainText("Rs 5,300");
  await expect(page.locator("#xSheet .cardres")).toHaveClass(/down/);
  await expect(page.locator("#xSheet .cardres")).toContainText("lost");
  await page.click('#xSheet [data-x="out"]');
  await page.fill("#xAmt", "500");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .err")).toContainText("more than");
  await page.fill("#xAmt", "30");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .cardin1")).toContainText("€70.00");
  await page.click('#xSheet [data-x="close"]');
  await expect(page.locator("#cardsList .bcard")).toHaveCount(1);
  await expect(page.locator("#cardsList .bcard")).toContainText("MCB");
  // Stored encrypted: the account name never reaches the server in plain text.
  const d = await db(page);
  expect(JSON.stringify(d.lists)).not.toContain("Euro savings");
  expect(d.lists.length).toBe(1);
});

test("older tracker and exchange entries become one card per currency, once", async ({ page }) => {
  await openRates(page, { seed: "fxold" });
  await expect(page.locator("#cardsList .bcard")).toHaveCount(2);
  await page.locator("#cardsList .bcard").first().click();
  await expect(page.locator("#xSheet .cardin1")).toContainText("€200.00");
  await page.click('#xSheet [data-x="close"]');
  await page.locator("#cardsList .bcard").nth(1).click();
  // The dollars from the tracker and the recorded exchange share one card.
  await expect(page.locator("#xSheet .cardin1")).toContainText("$150.00");
  await expect(page.locator("#xSheet .bcard")).toContainText("US dollar money");
  await expect(page.locator("#xSheet .cardsum")).toContainText("Rs 4,800");
  await page.click('#xSheet [data-x="close"]');
  await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await page.click('[data-tab="rates"]');
  await expect(page.locator("#cardsList .bcard")).toHaveCount(2);
});

test("cards show on Home and in the PDF statement", async ({ page }) => {
  await openRates(page, { seed: "fxold" });
  await expect(page.locator("#cardsList .bcard")).toHaveCount(2);
  await page.click('[data-tab="home"]');
  const chip = page.locator('#acctStrip [data-cards]');
  await expect(chip).toContainText("Foreign savings");
  await expect(chip).toContainText("≈ Rs");
  await chip.click();
  await expect(page.locator("#view-rates")).toBeVisible();
  await page.click('[data-tab="journal"]');
  await page.click("#openStm2");
  await page.click('#stmPeriod [data-p="this"]');
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.click("#stmGo")]);
  const buf = require("fs").readFileSync(await dl.path());
  expect(buf.slice(0, 5).toString()).toBe("%PDF-");
});
