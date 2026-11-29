// App lock, hiding amounts, downloading data, deleting the account.
const { test, expect, signedInFresh, addEntry, skipWelcome, db } = require("./helpers");
const pin = async (page, digits) => { for (const d of digits) await page.click(`#lkPad [data-p="${d}"]`); };

test("app lock: set a PIN, it asks after 5 minutes unused, wrong PIN refused, right PIN opens", async ({ page }) => {
  await signedInFresh(page);
  await page.click("#openSettings");
  await page.check("#lockOn");
  await expect(page.locator("#lockView")).toBeVisible();
  await pin(page, "2580");
  await expect(page.locator("#lkMsg")).toHaveText("Type it again");
  await pin(page, "2580");
  await expect(page.locator("#lockView")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("mm-lock"))).not.toContain("2580"); // only a hash is kept
  // Opened again within 5 minutes: no PIN.
  await page.reload();
  await expect(page.locator("#view-home")).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator("#lockView")).toBeHidden();
  // Unused for 6 minutes: it asks.
  await page.addInitScript(() => { if (!sessionStorage.getItem("aged")) { sessionStorage.setItem("aged", "1"); localStorage.setItem("mm-lastuse", String(Date.now() - 6 * 60000)); } });
  await page.reload();
  await expect(page.locator("#lockView")).toBeVisible();
  await pin(page, "1111");
  await expect(page.locator("#lkMsg")).toHaveText("Wrong PIN. Try again.");
  await pin(page, "2580");
  await expect(page.locator("#lockView")).toBeHidden();
  await skipWelcome(page);
  await expect(page.locator("#view-home")).toBeVisible();
});

test("hide amounts on Home", async ({ page }) => {
  await signedInFresh(page);
  await page.click("#openSettings");
  await page.check("#hideAmts");
  await page.click("#setDone");
  await expect(page.locator("body")).toHaveClass(/hideamts/);
  await page.locator("#freeAmt").click();
  await expect(page.locator("body")).toHaveClass(/peek/);
});

test("download all my data as a spreadsheet", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 5000, note: "Pay, November" });
  await addEntry(page, { amount: 250, note: 'Winners "big" shop' });
  await page.click("#openSettings");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dlData")]);
  expect(dl.suggestedFilename()).toMatch(/^my-money-data-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = require("fs").readFileSync(await dl.path(), "utf8");
  expect(csv).toContain("Record,Date,Type,Category,Description,Amount");
  expect(csv).toContain('"Pay, November"');
  expect(csv).toContain('"Winners ""big"" shop"');
  expect(csv).toContain(",-250,");
});

test("delete my account needs DELETE typed, then signs out", async ({ page }) => {
  await signedInFresh(page);
  await page.click("#openSettings");
  await page.click("#delAcct");
  await page.fill("#xDel", "delete please");
  await page.click("#xDelGo");
  await expect(page.locator("#xSheet .err")).toContainText("Type DELETE");
  await page.fill("#xDel", "DELETE");
  await page.click("#xDelGo");
  await expect(page.locator("#authForm, #welcome").first()).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => localStorage.getItem("mockdb"))).toBeNull();
});

test("a page and app from two different releases repair themselves with one reload", async ({ page, context }) => {
  const { setup } = require("./helpers");
  await setup(page);
  let served = 0;
  // The first page load asks for an app file from another release; after the repair the normal page loads.
  await context.route(/\/(index\.html)?(\?.*)?$/, async r => {
    if (r.request().resourceType() !== "document") return r.fallback();
    const res = await r.fetch(); let body = await res.text();
    if (served++ === 0) body = body.replace(/app\.js\?v=\d+/, "app.js?v=1");
    r.fulfill({ response: res, body });
  });
  await page.goto("/");
  await expect(page.locator("#wStart")).toBeVisible({ timeout: 15000 });
  expect(served).toBe(2);
});
