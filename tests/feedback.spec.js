// Error reports and "Talk to the developer".
const { test, expect, signedInFresh, db, addEntry } = require("./helpers");

test("an error on the page is reported without personal data, and can be switched off", async ({ page }) => {
  await signedInFresh(page);
  await page.evaluate(() => setTimeout(() => { throw new Error("Boom for amy@example.com at Rs 12345.50"); }, 0));
  await expect.poll(async () => ((await db(page)).error_reports || []).length).toBe(1);
  const r = (await db(page)).error_reports[0];
  expect(r.message).toContain("Boom");
  expect(r.message).not.toContain("amy@example.com");
  expect(r.message).not.toContain("12345");
  expect(r.device).toMatch(/Chrome/);
  await page.click("#openSettings");
  await page.uncheck("#errOn");
  await page.evaluate(() => setTimeout(() => { throw new Error("Second problem"); }, 0));
  await page.waitForTimeout(500);
  expect((await db(page)).error_reports).toHaveLength(1);
  page.errors = []; // these errors were on purpose
});

test("talk to the developer asks for a message, then sends it inside the app", async ({ page }) => {
  await signedInFresh(page);
  await page.click("#openSettings");
  await expect(page.locator("#appVer")).toContainText("Version");
  await page.click("#talkDev");
  await page.click('#xSheet [data-g="about"][data-v="bug"]');
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#xSheet .err")).toHaveText("Write a message first.");
  await page.fill("#xMsg", "The PDF button does nothing on my phone");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#toast")).toContainText("Thank you");
  const fb = (await db(page)).feedback;
  expect(fb).toHaveLength(1);
  expect(fb[0].kind).toBe("bug");
  expect(fb[0].message).toBe("The PDF button does nothing on my phone");
  expect(fb[0].meta).toMatch(/^v\d+/);
});

test("usage counts: one tick per key moment per day, never amounts", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "expense", amount: 120, note: "Lunch" });
  await addEntry(page, { type: "expense", amount: 80, note: "Bus" });
  await expect.poll(async () => ((await db(page)).events || []).map(e => e.name).sort().join(",")).toContain("entry");
  const ev = (await db(page)).events;
  const names = ev.map(e => e.name);
  expect(names).toContain("signup");
  expect(names).toContain("code_tick");
  expect(names).toContain("open");
  expect(names.filter(n => n === "entry")).toHaveLength(1);
  for (const e of ev) expect(Object.keys(e).filter(k => k !== "created_at").sort().join(",")).toBe("day,name");
});
