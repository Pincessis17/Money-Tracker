// The Currencies tab: converter + keypad, your currencies, detail, alerts, and spending in another currency.
const { test, expect, signedInFresh, addEntry, db } = require("./helpers");

async function openRates(page) {
  await signedInFresh(page);
  await page.click('[data-tab="rates"]');
  await expect(page.locator("#cvFromBtn")).toContainText("USD");
}

test("converter: the app's keypad types the amount and MCB's price is used", async ({ page }) => {
  await openRates(page);
  await page.click("#cvIn");
  await expect(page.locator("#kpad")).toBeVisible();
  for (const k of ["2", "5", "0"]) await page.click(`#kpad [data-k="${k}"]`);
  await expect(page.locator("#cvIn")).toHaveText("250");
  await expect(page.locator("#cvOut")).toHaveText("11,475.00"); // 250 × 45.90, what MCB pays
  await expect(page.locator("#cvRate")).toContainText("At MCB");
  await page.click('#kpad [data-k="del"]');
  await expect(page.locator("#cvIn")).toHaveText("25");
  await page.click("#kDone");
  await expect(page.locator("#kpad")).toBeHidden();
  await page.click("#cvSwap");
  await expect(page.locator("#cvFromBtn")).toContainText("MUR");
});

test("pick another currency from the search", async ({ page }) => {
  await openRates(page);
  await page.click("#cvFromBtn");
  await page.fill("#ccySearch", "rand");
  await page.locator('#ccyAll [data-pick="ZAR"]').click();
  await expect(page.locator("#cvFromBtn")).toContainText("ZAR");
});

test("add and remove a currency; favourites go first", async ({ page }) => {
  await openRates(page);
  await page.click("#addCcy");
  await page.fill("#ccySearch", "kenya");
  await page.locator('#ccyAll [data-plus="KES"]').click();
  await page.click("#ccyClose");
  await expect(page.locator('#fxList [data-cd="KES"]')).toBeVisible();
  await page.locator('#fxList [data-cd="KES"]').click();
  await expect(page.locator("#ccyDetOv")).toHaveClass(/open/);
  await page.click("#cdFav");
  await page.click("#cdClose");
  await expect(page.locator("#fxList [data-cd]").first()).toHaveAttribute("data-cd", "KES");
  await page.click("#addCcy");
  await page.locator('#ccyMine [data-minus="KES"]').click();
  await page.click("#ccyClose");
  await expect(page.locator('#fxList [data-cd="KES"]')).toHaveCount(0);
});

test("currency detail explains the bank's two prices", async ({ page }) => {
  await openRates(page);
  await page.locator('#fxList [data-cd="USD"]').click();
  await expect(page.locator("#cdBig")).toContainText("1 USD = Rs");
  await expect(page.locator("#cdExplain")).toContainText("45.90");
  await expect(page.locator("#cdExplain")).toContainText("47.82");
  await expect(page.locator("#cdChart svg")).toBeVisible();
});

test("set a rate alert", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => window.__perm || "default" });
    Notification.requestPermission = async () => (window.__perm = "granted");
    let have = null;
    const fake = { endpoint: "https://push.example/abc", toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: async () => true };
    const pm = { getSubscription: async () => have, subscribe: async () => (have = fake) };
    Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve({ pushManager: pm }) });
  });
  await openRates(page);
  await page.locator('#fxList [data-cd="USD"]').click();
  await page.click("#cdAlert");
  await expect(page.locator("#alertOv")).toHaveClass(/open/);
  await page.click("#alVal");
  for (const k of ["4", "8"]) await page.click(`#kpad [data-k="${k}"]`);
  await expect(page.locator("#alVal")).toHaveText("Rs 48");
  await page.click("#kDone");
  await page.click("#alSet");
  await expect(page.locator("#alertOv")).not.toHaveClass(/open/);
  const d = await db(page);
  expect(d.rate_alerts).toHaveLength(1);
  expect(d.rate_alerts[0]).toMatchObject({ ccy: "USD", home: "MUR", op: "above", value: 48 });
  expect(d.push_subs[0].daily).toBe(false); // alerts only, no daily reminder unless asked
});

test("an expense typed in euros is saved in rupees, keeping the euros", async ({ page }) => {
  await signedInFresh(page);
  await page.locator('[data-q="addOut"]').first().click();
  await page.click("#fCcy");
  await page.fill("#ccySearch", "euro");
  await page.locator('#ccyAll [data-pick="EUR"], #ccyMine [data-pick="EUR"]').first().click();
  await page.fill("#fAmt", "20");
  await expect(page.locator("#fConv")).toContainText("1,048.00"); // 20 × 52.40, what MCB charges
  await page.fill("#fNote", "Lunch in Paris");
  await page.locator("#chips [data-c]").first().click();
  await page.click("#saveBtn");
  await page.click('[data-tab="journal"]');
  const row = page.locator("#view-journal .tx", { hasText: "Lunch in Paris" });
  await expect(row).toContainText("1,048.00");
  await expect(row).toContainText("€20.00");
});
