// Accounts, money moves, lent & borrowed, savings goals.
const { test, expect, signedInFresh, addEntry, db } = require("./helpers"); const { startPlan } = require("./helpers");

async function setStart(page, name, start) {
  await page.click("#openSettings");
  if (!(await page.locator("#sCashBank").isChecked())) await page.check("#sCashBank");
  await page.click("#openAccts");
  await page.locator("#xSheet [data-x='one']", { hasText: name }).click();
  await page.fill("#xStart", String(start)); await page.click("#xSheet button[type=submit]");
  await page.click("#xSheet [data-x='close']");
}

test("accounts: starting balances, paid with, and moving money", async ({ page }) => {
  await signedInFresh(page);
  await expect(page.locator("#acctStrip .acct")).toHaveCount(0); // hidden until used
  await setStart(page, "Bank", 5000);
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("5,000.00");
  // an expense paid with the bank
  await page.locator('[data-q="addOut"]').first().click();
  await page.fill("#fAmt", "845.50"); await page.fill("#fNote", "Winners");
  await page.locator("#chips [data-c]").first().click();
  await page.click('#acctChips [data-a="bank"]');
  await page.click("#saveBtn");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("4,154.50");
  // the next expense remembers the bank
  await page.locator('[data-q="addOut"]').first().click();
  await expect(page.locator('#acctChips [data-a="bank"]')).toHaveAttribute("aria-pressed", "true");
  await page.click("#cancelBtn");
  // ATM: bank → cash, not spending
  const spentBefore = await page.locator("#kOut").textContent();
  await page.click('#acctStrip [data-move]');
  await page.click('#xSheet [data-g="from"][data-v="bank"]'); await page.click('#xSheet [data-g="to"][data-v="cash"]');
  await page.fill("#xAmt", "2000"); await page.click("#xSheet button[type=submit]");
  await expect(page.locator('#acctStrip [data-acct="cash"]')).toContainText("2,000.00");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("2,154.50");
  await expect(page.locator("#kOut")).toHaveText(spentBefore);
  // stored encrypted
  const lists = (await db(page)).lists;
  expect(lists.some(r => r.enc && /^v1\./.test(r.enc))).toBe(true);
  expect(JSON.stringify(lists)).not.toContain("2000");
});

test("lent and borrowed: add, part paid back, all paid back", async ({ page }) => {
  await signedInFresh(page);
  await page.click('[data-tab="plans"]');
  await startPlan(page, "addDebt");
  await page.fill("#xWho", "Kevin"); await page.fill("#xAmt", "500"); await page.fill("#xNote", "Lunch");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#debtList")).toContainText("Kevin owes you");
  await expect(page.locator("#debtList .owed .in")).toContainText("500.00");
  await page.click("#debtList [data-dback]");
  await page.click('#xSheet [data-g="how"][data-v="part"]'); await page.fill("#xAmt", "200");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#debtList .owed .in")).toContainText("300.00");
  await page.click("#debtList [data-dback]");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#debtList .owed .in")).toContainText("0.00");
  await expect(page.locator("#debtDoneT")).toContainText("(1)");
  // borrowed
  await startPlan(page, "addDebt");
  await page.click('#xSheet [data-g="dir"][data-v="borrowed"]');
  await page.fill("#xWho", "Mum"); await page.fill("#xAmt", "2000");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#debtList")).toContainText("You owe Mum");
  await expect(page.locator("#debtList .owed .out")).toContainText("2,000.00");
});

test("savings goal: per month, put money in, it leaves free-to-spend", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await expect(page.locator("#freeAmt")).toContainText("10,000");
  await page.click('[data-tab="plans"]');
  await startPlan(page, "addGoal");
  await page.fill("#xName", "Laptop"); await page.fill("#xAmt", "30000");
  const d = new Date(); const by = new Date(d.getFullYear(), d.getMonth() + 5, 1);
  await page.fill("#xBy", by.getFullYear() + "-" + String(by.getMonth() + 1).padStart(2, "0"));
  await page.locator("#xBy").dispatchEvent("change");
  await expect(page.locator("#xPer")).toContainText("a month");
  await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#goalList")).toContainText("Laptop");
  await page.click("#goalList [data-goal]");
  await page.fill("#xAmt", "2500"); await page.click("#xSheet button[type=submit]");
  await expect(page.locator("#goalList")).toContainText("8%");
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("7,500");
});

test("accounts: type what's in it now and the balance becomes that", async ({ page }) => {
  await signedInFresh(page);
  await setStart(page, "Bank", 5000);
  await page.locator('[data-q="addOut"]').first().click();
  await page.fill("#fAmt", "845.50"); await page.locator("#chips [data-c]").first().click();
  await page.click('#acctChips [data-a="bank"]'); await page.click("#saveBtn");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("4,154.50");
  // the edit box shows today's amount; change it to what the bank app says
  await page.click("#openSettings"); await page.click("#openAccts");
  await page.locator("#xSheet [data-x='one']", { hasText: "Bank" }).click();
  await expect(page.locator("#xStart")).toHaveValue("4154.50");
  await expect(page.locator("#xSheet [data-g='icon']")).toHaveCount(0);
  await page.fill("#xStart", "4000"); await page.click("#xSheet button[type=submit]");
  await page.click("#xSheet [data-x='close']");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("4,000.00");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toHaveClass(/k-bank/);
  await expect(page.locator('#acctStrip [data-acct="cash"]')).toHaveClass(/k-cash/);
});

test("cash and bank is off for new people, and asks every time once switched on", async ({ page }) => {
  await signedInFresh(page);
  await page.locator('[data-q="addIn"]').first().click();
  await expect(page.locator("#acctRow")).toBeHidden();
  await page.click("#cancelBtn");
  await page.click("#openSettings");
  await expect(page.locator("#sCashBank")).not.toBeChecked();
  await expect(page.locator("#acctSetRow")).toBeHidden();
  await page.check("#sCashBank");
  await expect(page.locator("#acctSetRow")).toBeVisible();
  await page.click("#setDone");
  await page.locator('[data-q="addIn"]').first().click();
  await expect(page.locator("#acctLbl")).toContainText("cash or in the bank");
  await expect(page.locator('#acctChips [data-a="bank"]')).toHaveAttribute("aria-pressed", "true");
  // tapping the picked one again doesn't leave it empty
  await page.click('#acctChips [data-a="bank"]');
  await expect(page.locator('#acctChips [data-a="bank"]')).toHaveAttribute("aria-pressed", "true");
  await page.fill("#fAmt", "10000"); await page.locator("#chips [data-c]").first().click(); await page.click("#saveBtn");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("10,000.00");
  await page.locator('[data-q="addOut"]').first().click();
  await expect(page.locator("#acctLbl")).toContainText("pay with cash or bank");
  await expect(page.locator('#acctChips [data-a="cash"]')).toHaveAttribute("aria-pressed", "true");
  await page.click('#acctChips [data-a="bank"]');
  await page.fill("#fAmt", "200"); await page.locator("#chips [data-c]").first().click(); await page.click("#saveBtn");
  await expect(page.locator('#acctStrip [data-acct="bank"]')).toContainText("9,800.00");
  await page.locator('[data-q="addOut"]').first().click();
  await expect(page.locator('#acctChips [data-a="bank"]')).toHaveAttribute("aria-pressed", "true");
});
