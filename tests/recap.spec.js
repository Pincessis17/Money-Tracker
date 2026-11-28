// Monthly recap and bill reminders.
const { test, expect, signedInFresh, addEntry, skipWelcome, db, monthsAgo } = require("./helpers");

test("recap of last month: three pages", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 16000, note: "Pay", date: monthsAgo(1, 2) });
  await addEntry(page, { amount: 3950, note: "Winners", date: monthsAgo(1, 5), cat: 0 });
  await addEntry(page, { amount: 2450, note: "Pizza", date: monthsAgo(1, 9), cat: 1 });
  await page.click('[data-tab="journal"]');
  await page.click("#openRecap");
  await expect(page.locator("#recapView")).toBeVisible();
  await expect(page.locator("#rcPage")).toContainText("You kept");
  await expect(page.locator("#rcPage")).toContainText("9,600.00");
  await page.click("#rcNext");
  await expect(page.locator("#rcPage")).toContainText("Where it went");
  await page.click("#rcNext");
  await expect(page.locator("#rcPage")).toContainText("For this month");
  await page.click("#rcNext");
  await expect(page.locator("#recapView")).toBeHidden();
});

test("a repeating bill with a reminder tells the server only the date", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => window.__perm || "default" });
    Notification.requestPermission = async () => (window.__perm = "granted");
    let have = null;
    const fake = { endpoint: "https://push.example/abc", toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: async () => true };
    const pm = { getSubscription: async () => have, subscribe: async () => (have = fake) };
    Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve({ pushManager: pm }) });
  });
  await signedInFresh(page);
  await addEntry(page, { amount: 6000, note: "Rent", repeat: "month" });
  await page.click('[data-tab="plans"]');
  await page.click("#repList [data-rep]");
  await page.click('#xSheet [data-g="rem"][data-v="1"]');
  await page.click('#xSheet [data-x="save"]');
  await expect.poll(async () => ((await db(page)).push_jobs || []).length).toBeGreaterThan(0);
  const jobs = (await db(page)).push_jobs;
  expect(jobs[0]).toMatchObject({ kind: "bill", days: 1 });
  expect(JSON.stringify(jobs)).not.toContain("Rent");
  expect(JSON.stringify(jobs)).not.toContain("6000");
  await expect(page.locator("#repList")).toContainText("🔔");
});
