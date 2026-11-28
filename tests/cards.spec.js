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
  await expect(page.locator("#xSheet .cardsum2")).toContainText("Rs 5,300");
  await expect(page.locator("#xSheet .cardres2")).toHaveClass(/down/);
  await expect(page.locator("#xSheet .cardres2")).toContainText("lost");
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
  await expect(page.locator("#xSheet .cardsum2")).toContainText("Rs 4,800");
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

async function newCard(page, bank, name, ccy) {
  await page.click("#addCard");
  await page.fill("#xBank", bank); await page.fill("#xName", name); await page.selectOption("#xCcy", ccy);
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .bcard")).toContainText(name);
}

test("move money between cards: the price paid moves with it; deleting one side deletes both", async ({ page }) => {
  await openRates(page);
  await newCard(page, "MCB", "Euro savings", "EUR");
  await page.click('#xSheet [data-x="add"]');
  await page.fill("#xAmt", "100"); await page.fill("#xCost", "5300");
  await page.click('#xSheet button[type="submit"]');
  await page.click('#xSheet [data-x="close"]');
  await newCard(page, "SBM", "Travel", "EUR");
  await page.click('#xSheet [data-x="close"]');
  await newCard(page, "Absa", "Dollars", "USD");
  await page.click('#xSheet [data-x="close"]');
  // Same currency
  await page.locator("#cardsList .bcard", { hasText: "Euro savings" }).click();
  await page.click('#xSheet [data-x="move"]');
  await page.locator('#xSheet [data-g="to"]', { hasText: "Travel" }).click();
  await expect(page.locator("#xGotF")).toBeHidden();
  await page.fill("#xAmt", "40");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .bcard")).toContainText("Travel");
  await expect(page.locator("#xSheet .cardin1")).toContainText("€40.00");
  await expect(page.locator("#xSheet .cardsum2")).toContainText("Rs 2,120");
  await expect(page.locator("#xSheet .celist")).toContainText("moved from MCB · Euro savings");
  // Another currency: the amount that arrives is filled in, and can be changed
  await page.click('#xSheet [data-x="move"]');
  await page.locator('#xSheet [data-g="to"]', { hasText: "Dollars" }).click();
  await page.fill("#xAmt", "10");
  await expect(page.locator("#xGotF")).toBeVisible();
  expect(Number(await page.inputValue("#xGot"))).toBeGreaterThan(10);
  await page.fill("#xGot", "11");
  await page.click('#xSheet button[type="submit"]');
  await expect(page.locator("#xSheet .cardin1")).toContainText("$11.00");
  // Delete the dollar side: the euros come back on Travel
  await page.locator('#xSheet [data-x="entry"]').first().click();
  await page.click('#xSheet [data-x="del"]'); await page.click('#xSheet [data-x="del"]');
  await expect(page.locator("#xSheet .cardin1")).toContainText("$0.00");
  await page.click('#xSheet [data-x="close"]');
  await page.locator("#cardsList .bcard", { hasText: "Travel" }).click();
  await expect(page.locator("#xSheet .cardin1")).toContainText("€40.00");
});
