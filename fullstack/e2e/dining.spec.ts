import { expect, test, type Page } from "@playwright/test";

async function chooseOccasion(page: Page, label: string) {
  await expect(page.locator("article[data-venue-card]").first()).toBeVisible();
  const picker = page.getByRole("combobox", { name: "Dining occasion" });
  if (await picker.isVisible()) await picker.selectOption({ label });
  else await page.getByRole("group", { name: "Dining occasion" }).getByRole("button", { name: label }).click();
}

for (const [path, venue, price, coordinates] of [
  ["/", "Restaurant Hubert", "135", "-33.87,151.2"],
  ["/melbourne", "Flower Drum", "175", "-37.81,144.96"]
]) {
  test("Office and published menu budget at " + path, async ({ page }) => {
    await page.goto(path);
    await chooseOccasion(page, "Business dinner");
    await page.getByText("Office & budget").click();
    await page.getByLabel("Office or landmark").fill(coordinates);
    await page.getByRole("button", { name: "Look up" }).click();
    await page.getByRole("button", { name: /^Use .*\(-3/ }).click();
    await expect(page.getByRole("button", { name: "Clear office" })).toBeVisible();
    await page.getByLabel("Set menu per person").fill(price);
    const cards = page.locator("article[data-venue-card]").filter({ hasText: venue });
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText(venue);
    await expect(cards.first()).toContainText("$" + price + " pp");
    expect(page.url()).not.toContain(coordinates.split(",")[0]);
    await page.getByLabel("Set menu per person").fill(String(Number(price) - 1));
    await expect(cards).toHaveCount(0);
  });
}

test("Reuse a client dinner without storing the office by default", async ({ page }) => {
  await page.goto("/melbourne");
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Office & budget").click();
  const budget = page.getByLabel("Set menu per person");
  await budget.fill("150");
  await page.getByLabel("Set menu guests").selectOption("6");
  await page.getByLabel("Preset name").fill("Client dinner");
  await page.getByRole("button", { name: "Save preset" }).click();
  await expect(page.getByRole("button", { name: "Apply preset Client dinner" })).toBeVisible();
  await page.reload();
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Office & budget").click();
  await page.getByRole("button", { name: "Apply preset Client dinner" }).click();
  await expect(budget).toHaveValue("150");
  await expect(page.getByLabel("Set menu guests")).toHaveValue("6");
  await expect(page.getByRole("button", { name: "Clear office" })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete preset Client dinner" }).click();
  await expect(page.getByRole("button", { name: "Apply preset Client dinner" })).toHaveCount(0);
});

test("Find a Melbourne business dinner near the office within $150", async ({ page }) => {
  await page.goto("/melbourne");
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Office & budget").click();
  await page.getByLabel("Office or landmark").fill("-37.8140,144.9670");
  await page.getByRole("button", { name: "Look up" }).click();
  await page.getByRole("button", { name: /^Use .*\(-3/ }).click();
  await page.getByLabel(/Within a 10-minute walk/).check();
  await page.getByLabel(/Exclude noise/).check();
  await page.getByLabel("Set menu per person").fill("150");
  await page.getByLabel("Set menu guests").selectOption("6");
  await page.getByRole("button", { name: /Best fit — conversation/ }).click();
  const top = page.locator("article[data-venue-card]").first();
  await expect(top).toContainText("Supernormal");
  await expect(top).toContainText("$90 pp");
  await expect(top).toContainText("$540 for 6 before extras");
  await expect(top).toContainText("Private dining");
  const walk = new URL((await top.getByRole("link", { name: /Walking directions/ }).getAttribute("href"))!);
  expect(walk.searchParams.get("travelmode")).toBe("walking");
  expect(walk.searchParams.get("origin")).toBe("-37.814,144.967");
  const brief = page.getByRole("textbox", { name: "Dinner shortlist" });
  await expect(brief).toHaveValue(/Client dinner shortlist.*6 guests[\s\S]*1\. Supernormal/);
  expect(await brief.inputValue()).not.toMatch(/-37\.814|144\.967/);
  await page.getByLabel("Brief type").selectOption({ label: "Team" });
  await expect(brief).toHaveValue(/^Team dinner shortlist/);
  await page.getByLabel("Set menu per person").fill("1");
  await expect(brief).toHaveCount(0);
  await page.getByLabel("Set menu per person").fill("150");
  await expect(brief).toHaveValue(/1\. Supernormal/);
  await expect(page.locator("article[data-venue-card]").filter({ hasText: "Bar Liberty" })).toHaveCount(0);
});

test("An assistant controls which restaurants appear in the client brief", async ({ page }) => {
  await page.goto("/");
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Office & budget").click();
  await page.getByLabel("Set menu guests").selectOption("6");
  const group = page.getByRole("group", { name: "Dinner shortlist" });
  const brief = group.getByRole("textbox", { name: "Dinner shortlist" });
  const proposed = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  await group.getByLabel("Dinner date (optional)").fill(proposed);
  await group.getByLabel("Dinner time (optional)").fill("19:00");
  const status = group.getByLabel(/Enquiry status for/).first();
  await status.selectOption({ label: "Enquiry sent" });
  await expect(brief).toHaveValue(/Enquiry sent/);
  await group.getByText("Save or resume a brief on this device").click();
  await group.getByRole("button", { name: "Save brief", exact: true }).click();
  await expect(group.getByText(/Brief saved on this device/)).toBeVisible();
  await group.getByLabel("Dinner time (optional)").fill("20:00");
  await group.getByRole("button", { name: "Resume brief" }).click();
  await expect(group.getByLabel("Dinner time (optional)")).toHaveValue("20:00");
  await group.getByRole("button", { name: "Confirm resume", exact: true }).click();
  await expect(group.getByLabel("Dinner time (optional)")).toHaveValue("19:00");
  await expect(brief).toHaveValue(/Enquiry sent/);
  await group.getByRole("button", { name: "Clear saved brief" }).click();
  await expect(group.getByText(/Saved brief cleared/)).toBeVisible();
  await group.getByLabel("Dinner time (optional)").fill("19:30");
  await expect(status).toHaveValue("Unconfirmed");
  expect(await brief.inputValue()).toContain(proposed + " 19:30");
  const original = await brief.inputValue();
  const names = original.split("\n").filter(line => /^[123]\. /.test(line)).map(line => line.slice(3));
  expect(names.length).toBeGreaterThan(1);
  await group.getByRole("button", { name: /^Move .* down$/ }).first().click();
  expect(await brief.inputValue()).toContain("1. " + names[1]);
  await group.getByRole("button", { name: /^Remove / }).first().click();
  await expect(group.getByLabel("Add venue to shortlist")).toBeFocused();
  await expect(group.getByRole("link", { name: /Menu checked/ }).first()).toHaveAttribute("href", /^https:/);
  expect(await brief.inputValue()).not.toContain(names[1]);
  await group.getByRole("button", { name: "Use first 3 matches" }).click();
  await expect(brief).toHaveValue(original);
});

test("A diner can inspect a guide score without opening a venue", async ({ page, isMobile }) => {
  await page.goto("/melbourne");
  const card = page.locator("article[data-venue-card]").filter({ hasText: /Guide score/ }).first();
  const summary = card.locator("summary").filter({ hasText: /Guide \d+\/100/ });
  const score = card.getByText(/Guide score \d+\/100/);
  await expect(summary).toBeVisible();
  await expect(score).toBeHidden();
  if (isMobile) await summary.tap();
  else await summary.press("Enter");
  await expect(score).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await summary.click();
  await expect(score).toBeHidden();
});

test("A private co-host can help until the owner revokes access", async ({ page, browser }) => {
  test.setTimeout(75000);
  async function openPlanner(p: Page) {
    await p.goto("/");
    await chooseOccasion(p, "Group dining");
    await p.getByText("Plan a group dinner").click();
    await p.getByRole("button", { name: "Live organiser" }).click();
  }
  await page.addInitScript(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (text: string) => { value = text; }, readText: async () => value
    } });
  });
  await openPlanner(page);
  await page.getByLabel("Partner or event name").fill("Shared supper");
  await page.getByLabel("Dinner date").fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Create live event" }).click();
  await page.getByRole("button", { name: "Issue co-host code" }).click();
  await page.getByRole("button", { name: "Copy co-host code" }).click();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  const helper = await browser.newPage({ serviceWorkers: "block" });
  try {
    await openPlanner(helper);
    await helper.getByLabel("Private host code", { exact: true }).fill(code);
    await helper.getByRole("button", { name: "Import host code" }).click();
    await expect(helper.getByRole("heading", { name: /Private host access.*Co-host/ })).toBeVisible();
    await expect(helper.getByRole("button", { name: "Revoke co-host access" })).toHaveCount(0);
    const link = await page.getByLabel("Guest link", { exact: true }).inputValue();
    const endpoint = link.replace("/vote/", "/api/dinners/");
    for (const alias of ["Sam", "Lee"]) {
      expect((await helper.request.post(endpoint, { data: { alias, first: "Thai" } })).ok()).toBe(true);
    }
    await helper.getByRole("button", { name: "Refresh votes" }).click();
    const choice = helper.getByLabel("Proposed venue for table 1");
    await expect(choice).toBeVisible();
    const [venueId] = await choice.selectOption({ index: 1 });
    await expect(helper.getByText("Proposed venue saved for both hosts.")).toBeVisible();
    await page.getByRole("button", { name: "Refresh votes" }).click();
    await expect(page.getByLabel("Proposed venue for table 1")).toHaveValue(venueId);
    const guestView = await (await helper.request.get(endpoint)).json();
    expect(guestView).not.toHaveProperty("venueSelections");
    expect(guestView).not.toHaveProperty("planRevision");
    await helper.getByRole("button", { name: "Close voting" }).click();
    await expect(helper.getByRole("button", { name: "Reopen voting" })).toBeVisible();
    await page.getByRole("button", { name: "Revoke co-host access" }).click();
    await expect(page.getByRole("button", { name: "Issue co-host code" })).toBeVisible();
    await helper.getByRole("button", { name: "Refresh votes" }).click();
    await expect(helper.getByText(/Host access unavailable/)).toBeVisible();
    await expect(helper.getByRole("region", { name: "Private host access" })).toHaveCount(0);
  } finally { await helper.close(); }
});

test("Cancel keeps the assistant's enquiry and returns focus to the request", async ({ page }) => {
  await page.goto("/");
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Office & budget").click();
  await page.getByLabel("Set menu guests").selectOption("6");
  const group = page.getByRole("group", { name: "Dinner shortlist" });
  await group.getByLabel(/Enquiry status for/).first().selectOption({ label: "Enquiry sent" });
  await page.getByText("Describe your dinner", { exact: true }).click();
  const prompt = page.locator("#dinner-request");
  await prompt.fill("Dinner for six near Martin Place under $150 each tomorrow at 7pm");
  await page.getByRole("button", { name: "Suggest up to three venues" }).click();
  await page.getByRole("button", { name: "Create brief from suggestions" }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(prompt).toBeFocused();
  await expect(group.getByRole("textbox", { name: "Dinner shortlist" })).toHaveValue(/Enquiry sent/);
});

test("Dinner request explains local matches without relaxing the budget", async ({ page }) => {
  await page.goto("/");
  await chooseOccasion(page, "Business dinner");
  await page.getByText("Describe your dinner", { exact: true }).click();
  const prompt = page.locator("#dinner-request");
  const status = page.locator("details").filter({ has: prompt }).locator('[role="status"]').first();
  await expect(status).toBeEmpty();
  await prompt.fill("Dinner for six near Martin Place under $150 each tomorrow at 7pm");
  const suggest = page.getByRole("button", { name: "Suggest up to three venues" });
  await suggest.click();
  await expect(status).toHaveText(/3 suggestions.*6 guests.*Martin Place station/);
  await expect(page.getByText(/Proposed .*19:00.*Confirm/)).toBeVisible();
  await page.getByRole("button", { name: "Create brief from suggestions" }).click();
  await expect(page.getByLabel("Set menu guests")).toHaveValue("6");
  await expect(page.getByLabel("Dinner time (optional)")).toHaveValue("19:00");
  await expect(page.getByRole("textbox", { name: "Dinner shortlist" })).toHaveValue(/3\. /);
  await prompt.fill("Dinner for six under $1");
  await expect(status).toBeEmpty();
  await suggest.click();
  await expect(page.getByText(/No matching set menus/)).toBeVisible();
});

test("Guest preferences reach the host but stay off public ballots", async ({ page, browser }) => {
  test.setTimeout(60000);
  await page.goto("/");
  await chooseOccasion(page, "Group dining");
  await page.getByText("Plan a group dinner").click();
  await page.getByRole("button", { name: "Live organiser" }).click();
  await page.getByLabel("Partner or event name").fill("Budget rehearsal");
  await page.getByLabel("Dinner date").fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Create live event" }).click();
  const link = await page.getByLabel("Guest link", { exact: true }).inputValue();
  const guest = await browser.newPage({ serviceWorkers: "block" });
  try {
    await guest.goto(link);
    await guest.getByLabel("Nickname").fill("Taylor");
    await guest.getByLabel("First choice").selectOption("Thai");
    await guest.getByLabel(/Maximum per person/).fill("90");
    await guest.getByLabel(/Food preference/).selectOption("vegan");
    await guest.getByRole("button", { name: "Submit vote" }).click();
    await expect(guest.getByText(/Vote received/)).toBeVisible();
    const endpoint = link.replace("/vote/", "/api/dinners/");
    for (let i = 1; i <= 5; i++) {
      const response = await guest.request.post(endpoint, { data: { alias: "Other" + i, first: "Thai", maxPerPerson: 75 } });
      expect(response.ok()).toBe(true);
    }
    const publicView = await (await guest.request.get(endpoint)).json();
    expect(JSON.stringify(publicView)).not.toMatch(/Taylor|maxPerPerson|dietary|"votes"/);
    await page.getByRole("button", { name: "Refresh votes" }).click();
    await expect(page.getByText(/Table budget.*75 AUD/)).toBeVisible();
    await expect(page.getByText(/Requested options.*vegan/i)).toBeVisible();
  } finally { await guest.close(); }
});

test("Six guests choose Thai on Thursday through the live organiser link", async ({ page, browser }) => {
  test.setTimeout(75000);
  await page.goto("/");
  await chooseOccasion(page, "Group dining");
  await page.getByText("Plan a group dinner").click();
  await page.getByRole("button", { name: "Live organiser" }).click();
  const thursday = new Date();
  thursday.setUTCDate(thursday.getUTCDate() + 7 + (11 - thursday.getUTCDay()) % 7);
  await page.getByLabel("Partner or event name").fill("Thursday supper");
  await page.getByLabel("Host name (optional)").fill("Test dinner club");
  await page.getByRole("radio", { name: "Forest" }).check();
  await expect(page.getByRole("region", { name: "Invitation preview" })).toContainText("Test dinner club");
  await page.getByLabel("Dinner date").fill(thursday.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Create live event" }).click();
  const link = await page.getByLabel("Guest link", { exact: true }).inputValue();
  expect(link).toMatch(/\/vote\/[a-f0-9]{32}$/);
  const guest = await browser.newPage({ serviceWorkers: "block" });
  try {
    await guest.goto(link);
    await expect(guest.getByRole("heading", { name: "Thursday supper" })).toBeVisible();
    await expect(guest.locator('header[data-theme="forest"]')).toContainText("Test dinner club");
    await guest.getByLabel("Nickname").fill("Fern");
    await guest.getByRole("combobox", { name: "First choice" }).selectOption("Thai");
    await guest.getByRole("button", { name: "Submit vote" }).click();
    await expect(guest.getByText(/Vote received/)).toBeVisible();
    const endpoint = link.replace("/vote/", "/api/dinners/");
    const replies = await Promise.all(Array.from({ length: 5 }, (_, index) =>
      guest.request.post(endpoint, { data: { alias: "Diner" + index, first: "Thai" } })));
    expect(replies.every(reply => reply.ok())).toBe(true);
    await expect(page.getByText(/Voting open · 6 votes/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("1 table · 0 unmatched")).toBeVisible();
    const booking = page.getByRole("link", { name: /Check booking options/ }).first();
    await expect(booking).toHaveAttribute("href", /^https:/);
    const bookingUrl = new URL((await booking.getAttribute("href"))!);
    expect(bookingUrl.hostname).toBe("bookings.nowbookit.com");
    expect(bookingUrl.searchParams.get("pax")).toBe("6");
    expect(bookingUrl.searchParams.get("date")).toBe(thursday.toISOString().slice(0, 10));
    expect(bookingUrl.searchParams.get("time")).toBe("19:00");
    await booking.evaluate(link => link.addEventListener("click", event => event.preventDefault(), { once: true }));
    await booking.click();
    const insights = await page.context().newPage();
    await insights.goto("/insights");
    await expect(insights.getByText("100% (6/6)")).toBeVisible();
    await insights.close();
    await expect(page.getByText(/Table 1 · Thai · 6\/6/)).toBeVisible();
    await page.getByRole("button", { name: "Close voting" }).click();
    await expect(page.getByRole("button", { name: "Reopen voting" })).toBeVisible();
    await guest.reload();
    await expect(guest.getByText(/Voting is closed/)).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export organiser CSV" }).click();
    expect((await download).suggestedFilename()).toContain("dinner-");
  } finally {
    await guest.close();
  }
});

test("Group dining opens the organiser ballot", async ({ page }) => {
  await page.goto("/");
  await chooseOccasion(page, "Group dining");
  await page.getByText("Plan a group dinner").click();
  await expect(page.getByLabel("Maximum group size")).toHaveValue("6");
  await page.getByText("Share a ballot and import replies").click();
  await expect(page.getByLabel("Partner or event name")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Ballot" })).toHaveValue(/Thai/);
  await page.getByLabel(/Paste replies/).fill(Array.from({ length: 6 }, (_, index) => "Guest" + index + " | Thai").join("\n"));
  await page.getByRole("button", { name: "Import votes" }).click();
  await expect(page.getByText("1 table · 0 unmatched")).toBeVisible();
  await expect(page.getByRole("button", { name: /^View .*(Thai|Porkfat)/i }).first()).toBeVisible();
});

test("A dish in a published menu finds its restaurant", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("article[data-venue-card]").first()).toBeVisible();
  await page.getByLabel("Search dish, place or area in Sydney").fill("Gruyere souffle");
  await expect(page.locator("article[data-venue-card]").first()).toContainText("Restaurant Hubert");
  await expect(page.locator("article[data-venue-card]").first()).toContainText("Gruyère soufflé · $37.00");
  await expect(page.locator("article[data-venue-card]").first()).toContainText("Checked 2026-12-13");
  await expect(page.locator("article[data-venue-card]").first()).toContainText("10% gratuity for 6+");
});

for (const [path, query, branch, price, host] of [
  ["/", "unagi box", "World Square", "$10.50", "order.sushihub.com.au"],
  ["/melbourne", "black tonkotsu", "168 Russell St", "$23.00", "ou.abacus.co"]
]) {
  test("Find a pickup price and branch directly from search at " + path, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("article[data-venue-card]").first()).toBeVisible();
    await page.getByRole("searchbox", { name: /Search dish, place or area in/ }).fill(query);
    const result = page.locator("article[data-venue-card] a").filter({ hasText: branch }).filter({ hasText: price });
    await expect(result).toHaveCount(1);
    await expect(result).toContainText("online pickup");
    await expect(result).toContainText("Checked 2026-12-12");
    expect(new URL((await result.getAttribute("href"))!).hostname).toBe(host);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("Read a permitted photo locally", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/");
  await page.locator("article[data-venue-card] h3").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/Menu photo reader/).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 750;
    canvas.height = 160;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, 750, 160);
    context.fillStyle = "black";
    context.font = "60px Arial";
    context.fillText("Pasta $24", 50, 100);
    return canvas.toDataURL().split(",")[1];
  });
  await dialog.getByLabel("Menu photo", { exact: true }).setInputFiles({
    name: "menu.png", mimeType: "image/png", buffer: Buffer.from(png, "base64")
  });
  await dialog.getByLabel(/I have permission/).check();
  await dialog.getByRole("button", { name: /Load reader/ }).click();
  await expect(dialog.getByLabel(/Menu draft/)).toHaveValue(/Pasta.*24/i, { timeout: 30000 });
});
