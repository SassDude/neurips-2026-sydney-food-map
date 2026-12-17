import { expect, test } from "@playwright/test";

// Only run against a disposable local database with reporting enabled at build time.
if (process.env.WG_PANEL_REHEARSAL === "1") {
  test("Local panel requires consent and retries an interrupted submission", async ({ page, baseURL }) => {
    expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
    await page.goto("/beta");
    const opened = page.waitForEvent("popup");
    await page.getByRole("link", { name: /Start task/ }).click();
    await (await opened).close();
    await page.getByRole("button", { name: /Stop timer/ }).click();
    await page.getByRole("combobox").selectOption("blocked");
    await page.getByRole("radio", { name: "2" }).check();
    let attempts = 0;
    await page.route("**/api/dining-metrics", async route => {
      attempts++;
      if (attempts === 1) await route.abort();
      else await route.continue();
    });
    const send = page.getByRole("button", { name: "Send feedback" });
    await send.click();
    const consent = page.getByRole("checkbox", { name: /I agree/ });
    expect(await consent.evaluate(node => node.matches(":invalid"))).toBe(true);
    expect(attempts).toBe(0);
    await consent.check();
    await send.click();
    await expect(page.locator("form").getByRole("alert")).toContainText("could not confirm");
    await expect(page.getByRole("radio", { name: "2" })).toBeChecked();
    const response = page.waitForResponse(r => r.url().endsWith("/api/dining-metrics"));
    await page.getByRole("button", { name: "Try again" }).click();
    const receipt = await response;
    expect(receipt.status()).toBe(204);
    expect(receipt.request().postDataJSON()).toEqual({
      kind: "panel", task: "diner", seconds: expect.any(Number), outcome: "blocked", rating: 2
    });
    await expect(page.getByText(/Feedback recorded/)).toBeVisible();
    expect(attempts).toBe(2);
    await page.getByRole("button", { name: "Reset task" }).click();
    await expect(page.getByRole("link", { name: /Start task/ })).toBeVisible();
  });
}

test("Club demonstration resolves the unmatched guest and opens fresh organiser setup", async ({ page }) => {
  await page.goto("/partners?size=12");
  await expect(page.getByText(/11 matched · 2 tables · 1 unmatched/)).toBeVisible();
  await page.getByLabel("Host name").fill("Trial club");
  await page.getByRole("button", { name: "Navy" }).click();
  await expect(page.getByText("Hosted by Trial club")).toBeVisible();
  const full = page.getByLabel("Lou’s host table").locator('option[value="Thai"]');
  await expect(full).toHaveText(/6\/6/);
  await expect(full).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /Lou agreed/ })).toBeDisabled();
  await page.getByRole("button", { name: "Show seating hint" }).click();
  await expect(page.getByText(/Only Lou chose Korean/)).toBeVisible();
  await page.getByLabel("Lou’s host table").selectOption("Japanese");
  await page.getByRole("checkbox", { name: /Lou agreed/ }).check();
  await page.getByRole("button", { name: "Seat Lou" }).click();
  await expect(page.getByText(/12 matched · 2 tables · 0 unmatched/)).toBeVisible();
  const link = page.getByRole("link", { name: /Export demo CSV/ });
  const csv = decodeURIComponent((await link.getAttribute("href"))!.split(",").slice(1).join(","));
  expect(csv.split("\r\n")).toHaveLength(13);
  expect(csv).not.toContain("Needs match");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: /Start live setup/ }).first().click();
  await expect(page.getByRole("button", { name: "Live organiser" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Create live event" })).toBeVisible();
});

test("Club host can seat thirty guests without opening a spreadsheet", async ({ page }) => {
  await page.goto("/partner-brief.html");
  await page.getByRole("link", { name: /Try the dinner demo/ }).click();
  await expect(page.getByRole("button", { name: "30 guests" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/29 matched · 5 tables · 1 unmatched/)).toBeVisible();
  await page.getByLabel("Lou’s host table").selectOption("Japanese");
  await page.getByRole("checkbox", { name: /Lou agreed/ }).check();
  await page.getByRole("button", { name: "Seat Lou" }).click();
  await expect(page.getByText(/30 matched · 5 tables · 0 unmatched/)).toBeVisible();
  await expect(page.getByText("6/6", { exact: true })).toHaveCount(5);
  const venues = await page.getByLabel(/Proposed venue for/).evaluateAll(nodes =>
    nodes.map(node => (node as HTMLSelectElement).value));
  expect(new Set(venues.filter(Boolean)).size).toBe(5);
  const table = page.locator("section").filter({ has: page.locator("select option:nth-child(2)") })
    .filter({ has: page.locator("summary", { hasText: "Host note" }) }).last();
  const choice = table.locator("select");
  await table.locator("summary", { hasText: "Host note" }).click();
  const note = table.locator("details p").filter({ hasText: "Proposed venue (unconfirmed)" });
  await expect(note).toBeVisible();
  await expect(note).toContainText("minimum spend");
  await expect(note).toContainText(await choice.locator("option:checked").innerText());
  await choice.selectOption({ index: 1 });
  await expect(note).toContainText(await choice.locator("option:checked").innerText());
  const csv = await page.getByRole("link", { name: /Export demo CSV/ }).getAttribute("href");
  expect(decodeURIComponent(csv!.split(",").slice(1).join(",")).split("\r\n")).toHaveLength(31);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Partner brief opens the selected trial without changing the general demo", async ({ page }) => {
  await page.goto("/partner-brief.html");
  await page.getByRole("link", { name: /Clubs .*Seat the last guest/ }).click();
  await expect(page.getByRole("button", { name: "30 guests" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/partners?trial=unrecognised");
  await expect(page.getByRole("button", { name: "30 guests" })).toHaveAttribute("aria-pressed", "true");
});

test("Panel practice accepts a rating without submitting a real response", async ({ page }) => {
  await page.goto("/beta");
  test.skip(!await page.locator("#trial-disclosure").getByText(/Practice mode/).isVisible(), "Practice only");
  const requests: string[] = [];
  page.on("request", request => { if (request.url().endsWith("/api/dining-metrics")) requests.push(request.url()); });
  await page.getByRole("button", { name: "Dinner organiser" }).click();
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Start task/ }).click();
  const task = await opened;
  await expect(task).toHaveURL(/\/partners$/);
  await task.close();
  await page.getByRole("button", { name: /Stop timer/ }).click();
  await page.getByRole("combobox").selectOption("partial");
  await page.getByRole("radio", { name: "3" }).check();
  await page.getByRole("button", { name: /Finish practice/ }).click();
  await expect(page.getByText(/No feedback sent/)).toBeVisible();
  const data = await page.getByRole("link", { name: /Download anonymous result/ }).getAttribute("href");
  expect(JSON.parse(decodeURIComponent(data!.split(",")[1]))).toEqual({
    task: "organiser", outcome: "partial", rating: 3, seconds: expect.any(Number)
  });
  expect(requests).toEqual([]);
});
