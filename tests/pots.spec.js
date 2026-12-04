// Set-aside money you spend from: one-payment plans used bit by bit, weekly limits that refill.
const { test, expect, signedInFresh, addEntry } = require("./helpers"); const { startPlan } = require("./helpers");

async function newPlan(page, { title, amount, cat }) {
  await page.click('[data-tab="plans"]');
  await startPlan(page, "addPlan");
  await page.fill("#pTitle", title); await page.fill("#pAmt", String(amount));
  await page.click(`#pChips [data-c="${cat}"]`);
  await page.click("#pSave");
  await expect(page.locator("#planOv")).not.toHaveClass(/open/);
}
async function weeklyLimit(page, { cat, amount, weeks }) {
  await page.click('[data-tab="plans"]');
  await startPlan(page, "addBudget");
  await page.click(`#bChips [data-c="${cat}"]`);
  await page.click('#lKind [data-k="week"]');
  await page.click('#lWeekDays [data-w="7"]');
  await page.fill("#bAmt", String(amount));
  if (weeks) await page.fill("#lWeeks", String(weeks));
  await page.click("#bSave");
  await expect(page.locator("#budOv")).not.toHaveClass(/open/);
}
async function spend(page, { amount, cat, from }) {
  await page.click('[data-tab="home"]');
  await page.locator('[data-q="addOut"]').first().click();
  await page.fill("#fAmt", String(amount)); await page.fill("#fNote", "test");
  await page.click(`#chips [data-c="${cat}"]`);
  if (from !== undefined) await page.locator("#planChips [data-p]").filter({ hasText: from }).click();
  await page.click("#saveBtn");
  await expect(page.locator("#entryOv")).not.toHaveClass(/open/);
}

test("spending from set-aside money doesn't take it off Free to spend twice", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await newPlan(page, { title: "Other expenses", amount: 2000, cat: "Other" });
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("8,000");
  // A transport expense paid out of "Other expenses": its category stays Transport.
  await page.locator('[data-q="addOut"]').first().click();
  await page.fill("#fAmt", "500"); await page.click('#chips [data-c="Transport"]');
  await expect(page.locator('#planChips [data-p=""]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#planChips [data-p]").filter({ hasText: "Other expenses" }).click();
  await expect(page.locator("#fromHint")).toContainText("1,500.00");
  await page.click("#saveBtn");
  await expect(page.locator("#freeAmt")).toContainText("8,000");
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("1,500.00");
  await expect(page.locator("#planList")).toContainText("left");
  // Top it up, then give what's left back.
  await page.locator("#planList [data-plan]").first().click();
  await page.click("#pTop"); await page.fill("#pTopAmt", "500"); await page.click("#pTopAdd");
  await expect(page.locator("#pPotInfo")).toContainText("2,000.00");
  await page.click("#pFree");
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("9,500");
});

test("a whole plan spent bit by bit is paid off", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 5000, note: "Pay" });
  await newPlan(page, { title: "Emtel bill", amount: 600, cat: "Bills & phone" });
  await spend(page, { amount: 400, cat: "Bills & phone" }); // picked for you: same category
  await expect(page.locator("#freeAmt")).toContainText("4,400");
  await spend(page, { amount: 200, cat: "Bills & phone" });
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planSum")).toContainText("Everything set aside has been paid");
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("4,400");
});

test("weekly money: set aside, spent from, other spending comes from free money", async ({ page }) => {
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await weeklyLimit(page, { cat: "Transport", amount: 800, weeks: 4 });
  await expect(page.locator("#budgetList")).toContainText("3 more weeks");
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("9,200");
  await page.locator('[data-q="addOut"]').first().click();
  await page.fill("#fAmt", "300"); await page.click('#chips [data-c="Transport"]');
  await expect(page.locator("#planChips [aria-pressed=true]")).toContainText("Transport");
  await expect(page.locator("#fromHint")).toContainText("500.00");
  await page.click("#saveBtn");
  await expect(page.locator("#freeAmt")).toContainText("9,200");
  await spend(page, { amount: 100, cat: "Groceries" });
  await expect(page.locator("#freeAmt")).toContainText("9,100");
  // A transport expense paid from free money on purpose doesn't use the week's money.
  await spend(page, { amount: 50, cat: "Transport", from: "No plan" });
  await expect(page.locator("#freeAmt")).toContainText("9,050");
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#budgetList")).toContainText("500.00");
});

test("weekly money with no end says it keeps going", async ({ page }) => {
  await signedInFresh(page);
  await weeklyLimit(page, { cat: "Transport", amount: 800 });
  await expect(page.locator("#budgetList")).toContainText("until you stop it");
});

test("on Monday the week's money refills and last week's change goes back", async ({ page }) => {
  // A Wednesday, then the next Tuesday.
  const wed = new Date(); wed.setDate(wed.getDate() + ((1 - wed.getDay() + 7) % 7)); wed.setHours(10, 0, 0, 0); // a Monday
  await page.clock.install({ time: wed });
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await weeklyLimit(page, { cat: "Transport", amount: 800 });
  await spend(page, { amount: 600, cat: "Transport" });
  const tue = new Date(wed); tue.setDate(wed.getDate() + 8);
  await page.clock.setSystemTime(tue);
  await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await expect(page.locator("#setupCards")).toContainText("New week for Transport");
  await expect(page.locator("#setupCards")).toContainText("200.00 was left from last week");
  await page.click('#setupCards [data-pc="ok"]');
  await expect(page.locator("#setupCards")).not.toContainText("New week for Transport");
});

test("Plans page: what you use comes first, empty sections fold into Add more", async ({ page }) => {
  await signedInFresh(page);
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#plansMore")).toBeVisible();
  await expect(page.locator("#goalCard")).toBeHidden();
  await weeklyLimit(page, { cat: "Transport", amount: 800 });
  await expect(page.locator("#budgetCard")).toBeVisible();
  await expect(page.locator("#plansTop")).toContainText("Transport");
  await expect(page.locator("#plansTop")).toContainText("left this week");
  // the limit is now the first section on the page
  const first = await page.locator("#view-plans > section.card:not(.hidden)").first().getAttribute("id");
  expect(first).toBe("budgetCard");
  // an empty kind can still be started from the Add more row
  await page.click('#plansMoreBtns [data-more="addGoal"]');
  await expect(page.locator("#xSheet")).toBeVisible();
});

test("weekly money comes out of money set aside for the same thing, not on top of it", async ({ page }) => {
  const wed = new Date(); wed.setDate(wed.getDate() + ((1 - wed.getDay() + 7) % 7)); wed.setHours(10, 0, 0, 0); // a Monday
  await page.clock.install({ time: wed });
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await newPlan(page, { title: "Transport", amount: 3200, cat: "Transport" });
  await weeklyLimit(page, { cat: "Transport", amount: 800 });
  await page.click('[data-tab="home"]');
  await expect(page.locator("#freeAmt")).toContainText("6,800");          // 10,000 − 3,200 held in total, not 4,000
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("2,400.00");      // 3,200 − this week's 800
  // one card: this week's money and what's still set aside
  await expect(page.locator("#planList .plan.funded")).toContainText("800.00");
  await expect(page.locator("#planList .plan.funded")).toContainText("left this week");
  await expect(page.locator("#planList .plan.funded")).toContainText("still set aside · covers 3 more weeks");
  await expect(page.locator("#budgetList")).toContainText("shown with the money you set aside");
  // the expense form says what happens before saving
  await page.click('[data-tab="home"]');
  await page.click('[data-q="addOut"]');
  await page.fill("#fAmt", "300");
  await page.click('#chips [data-c="Transport"]');
  await expect(page.locator("#fromHint")).toContainText("after this");
  await expect(page.locator("#fromHint")).toContainText("Free to spend stays at");
  await page.click("#cancelBtn").catch(() => page.keyboard.press("Escape"));
  await spend(page, { amount: 300, cat: "Transport" });
  await expect(page.locator("#freeAmt")).toContainText("6,800");
  // next week: another 800 comes out of the pot, last week's 500 goes back to free money
  const tue = new Date(wed); tue.setDate(wed.getDate() + 8);
  await page.clock.setSystemTime(tue);
  await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await expect(page.locator("#setupCards")).toContainText("came from your Transport money");
  await expect(page.locator("#freeAmt")).toContainText("7,300");
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("1,600.00");
});

test("money set aside in the middle of a week pays from next Monday, and a new month just says so", async ({ page }) => {
  const fri = new Date(); fri.setDate(fri.getDate() + ((5 - fri.getDay() + 7) % 7)); fri.setHours(10, 0, 0, 0);
  if (fri.getDate() > 20) fri.setDate(fri.getDate() - 14); // stay in the same month for the first part
  await page.clock.install({ time: fri });
  await signedInFresh(page);
  await addEntry(page, { type: "income", amount: 10000, note: "Pay" });
  await newPlan(page, { title: "Transport", amount: 3200, cat: "Transport" });
  await weeklyLimit(page, { cat: "Transport", amount: 800 });
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("3,200.00");      // this week had already started
  // Monday: the first 800 comes out; Tuesday: nothing more
  const mon = new Date(fri); mon.setDate(fri.getDate() + 3);
  await page.clock.setSystemTime(mon); await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("2,400.00");
  const tue = new Date(mon); tue.setDate(mon.getDate() + 1);
  await page.clock.setSystemTime(tue); await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await page.click('[data-tab="plans"]');
  await expect(page.locator("#planList")).toContainText("2,400.00");
  // first of next month: money carries over, a plain card, no recap and no "move it" questions
  const first = new Date(tue.getFullYear(), tue.getMonth() + 1, 1, 10);
  await page.clock.setSystemTime(first); await page.reload();
  await expect(page.locator("body")).not.toHaveClass(/locked/, { timeout: 15000 });
  await expect(page.locator("#setupCards")).toContainText("A new month has started");
  await expect(page.locator("#setupCards")).not.toContainText("Move to Free to spend");
  await expect(page.locator("#recapView")).toBeHidden();
  await expect(page.locator("#freeSub")).toContainText("left from");
});
