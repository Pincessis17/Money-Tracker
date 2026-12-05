// Signing up, logging in and resetting a password.
const { test, expect, setup, signUp, skipWelcome, db } = require("./helpers");

test("new email account shows the recovery code first, then Home with the welcome", async ({ page }) => {
  await signUp(page);
  await expect(page.locator("#vSetup")).toBeHidden();
  const cards = page.locator("#setupCards");
  await expect(cards).not.toContainText("Save your recovery code"); // already kept during sign-up
  await expect(cards).toContainText("Make it yours");
  // the records are locked with the sign-up password, not a separate passphrase
  const v = (await db(page)).vault;
  expect(v).toHaveLength(1);
  expect(v[0].pass.src).toBe("password");
});

test("sign-up asks for at least 8 characters", async ({ page }) => {
  await setup(page);
  await page.goto("/");
  await page.click("#wStart");
  await page.fill("#aEmail", "amy@example.com");
  await page.fill("#aPass", "short12");
  await page.click("#aSubmit");
  await expect(page.locator("#aErr")).toContainText("at least 8 characters");
});

async function toCodeStep(page) {
  await setup(page);
  await page.goto("/");
  await page.click("#wStart");
  await page.fill("#aEmail", "amy@example.com");
  await page.fill("#aPass", "mango river 1");
  await page.click("#aSubmit");
  await page.fill("#aCode", "123456");
  if (await page.locator("#cSubmit").isVisible()) await page.click("#cSubmit").catch(() => {});
  await expect(page.locator("#vCode")).toBeVisible({ timeout: 15000 });
}

test("after sign-up the recovery code must be kept before going on", async ({ page }) => {
  await toCodeStep(page);
  await expect(page.locator("#vCodeText")).toHaveText(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){4}$/);
  await expect(page.locator("#vCodeDone")).toBeDisabled();
  await page.check("#vSaved");
  await expect(page.locator("#vCodeDone")).toBeEnabled();
  await page.click("#vCodeDone");
  await expect(page.locator("#wback")).toBeVisible({ timeout: 15000 });
});

test("email the recovery code to yourself through your own mail app", async ({ page }) => {
  await page.addInitScript(() => { HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith("mailto:")) window.__mail = this.href; }; });
  await toCodeStep(page);
  const code = (await page.locator("#vCodeText").textContent()).trim();
  await page.click("#vMail");
  const href = await page.evaluate(() => window.__mail);
  expect(href.startsWith("mailto:amy@example.com?subject=")).toBe(true);
  expect(decodeURIComponent(href)).toContain(code);
  await expect(page.locator("#vCodeDone")).toBeEnabled(); // emailing it counts as keeping it
});

test("logging back in opens the records with no extra unlock step; a wrong password is refused", async ({ page }) => {
  await signUp(page);
  await page.click("#openSettings");
  await page.click("#signOut");
  await expect(page.locator("#authForm")).toBeVisible();
  await expect(page.locator("#aSubmit")).toHaveText("Log in"); // not stuck on "Create account"
  await page.fill("#aEmail", "amy@example.com");
  await page.fill("#aPass", "wrong pass 9");
  await page.click("#aSubmit");
  await expect(page.locator("#aErr")).toHaveText("That email and password don't match.");
  await page.fill("#aPass", "mango river 1");
  await page.click("#aSubmit");
  await expect(page.locator("#wback")).toContainText("Welcome back");
  await skipWelcome(page);
  await expect(page.locator("#vUnlock")).toBeHidden();
  await expect(page.locator("body")).not.toHaveClass(/locked/);
});

test("after a password reset, the old password opens the records once, then the new one works", async ({ page }) => {
  await signUp(page);
  const lockBefore = (await db(page)).vault[0].pass.salt;
  await page.click("#openSettings");
  await page.click("#signOut");
  await page.click("#aForgot");
  await page.fill("#rEmail", "amy@example.com");
  await page.click("#rSubmit");
  await page.fill("#rCode", "123456");
  await page.fill("#rPass", "sunny hill 22");
  await page.click("#rSubmit");
  await expect(page.locator("#vUnlock")).toBeVisible();
  await expect(page.locator("#vPassLbl")).toHaveText("Password");
  await page.fill("#vPass", "mango river 1");
  await page.click("#vUnlockBtn");
  await skipWelcome(page);
  await expect(page.locator("body")).not.toHaveClass(/locked/);
  // the lock moves to the new password in the background
  await expect.poll(async () => (await db(page)).vault[0].pass.salt, { timeout: 15000 }).not.toBe(lockBefore);
  await page.click("#openSettings");
  await page.click("#signOut");
  await page.fill("#aEmail", "amy@example.com");
  await page.fill("#aPass", "sunny hill 22");
  await page.click("#aSubmit");
  await skipWelcome(page);
  await expect(page.locator("#vUnlock")).toBeHidden();
  await expect(page.locator("body")).not.toHaveClass(/locked/);
});

test("Google sign-up: one records-password step, then 'Welcome' with their first name", async ({ page }) => {
  await setup(page, { signedIn: true, meta: { full_name: "Amara Mensah" } });
  await page.goto("/");
  await expect(page.locator("#vSetup")).toBeVisible();
  await expect(page.locator("#vNew2")).toBeHidden();
  await page.fill("#vNew1", "correct horse 12");
  await page.click("#vSetupBtn");
  await expect(page.locator("#vCode")).toBeVisible();
  await page.check("#vSaved"); await page.click("#vCodeDone");
  await expect(page.locator("#wback")).toContainText("Welcome");
  await expect(page.locator("#wbName")).toHaveText("Amara");
  await skipWelcome(page);
  await expect(page.locator("#meName")).toHaveText("Amara");
  await expect(page.locator("#setupCards")).toContainText("Make it yours");
});
