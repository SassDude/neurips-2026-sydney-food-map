import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test("R147: a stale ballot cannot change the community dinner export after voting closes", async ({
  page: host, browser, baseURL
}) => {
  test.setTimeout(75_000);
  const origin = new URL(baseURL!);
  test.skip(!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname), "Local practice only");

  async function localOnly(page: Page) {
    await page.context().route("**/*", route =>
      new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  }

  await localOnly(host);
  await host.goto("/?organise=1");
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await host.getByLabel("Partner or event name").fill("Community supper");
  await host.getByLabel("Dinner date").fill(date);
  await host.getByLabel("Maximum group size").selectOption("2");
  await host.getByRole("button", { name: "Create live event" }).click();
  const link = await host.getByLabel("Guest link", { exact: true }).inputValue();
  expect(new URL(link).origin).toBe(origin.origin);
  const endpoint = link.replace("/vote/", "/api/dinners/");

  const guests: Page[] = [];
  try {
    for (const alias of ["Fern", "Lou", "River"]) {
      const guest = await browser.newPage({ serviceWorkers: "block" });
      guests.push(guest);
      await localOnly(guest);
      await guest.goto(link);
      await guest.getByLabel("Nickname").fill(alias);
      await guest.getByLabel("First choice").selectOption(alias === "Lou" ? "Japanese" : "Thai");
      if (alias === "Lou") {
        await guest.getByLabel("Second choice").selectOption("Thai");
        await guest.getByLabel(/Maximum per person/).fill("75");
        await guest.getByLabel(/Food preference/).selectOption("vegan");
      }
      // River leaves a valid ballot open while the host closes voting.
      if (alias === "River") break;
      await guest.getByRole("button", { name: "Submit vote" }).click();
      await expect(guest.getByText(/Vote received/)).toBeVisible();
    }

    await host.getByRole("button", { name: "Refresh votes" }).click();
    await expect(host.getByText(/Table budget.*75 AUD/)).toBeVisible();
    await expect(host.getByText(/Requested options.*vegan/i)).toBeVisible();
    await host.getByRole("button", { name: "Close voting" }).click();
    const closed = host.getByText(/^Voting closed.*2 votes$/);
    await expect(closed).toBeVisible();

    const late = guests[2];
    const denied = late.waitForResponse(r => r.url() === endpoint && r.request().method() === "POST");
    await late.getByRole("button", { name: "Submit vote" }).click();
    expect((await denied).status()).toBe(409);
    await expect(late.getByRole("main").getByRole("alert")).toHaveText("Voting is closed.");
    await expect(late.getByText(/Vote received/)).toHaveCount(0);

    // A stale host view could hide a vote persisted despite the 409.
    const refreshed = host.waitForResponse(r => r.url() === endpoint && r.request().method() === "GET");
    await host.getByRole("button", { name: "Refresh votes" }).click();
    const snapshot = await (await refreshed).json();
    expect(snapshot.closed).toBe(true);
    expect(snapshot.votes).toHaveLength(2);
    await expect(closed).toBeVisible();

    const download = host.waitForEvent("download");
    await host.getByRole("button", { name: "Export organiser CSV" }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    const rows = csv.trimEnd().split(/\r?\n/);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Table,Guests,Nickname,First,Second,Cuisine,");
    const prefix = `Community supper,Sydney,${date},19:00,1,2,`;
    expect(rows).toContainEqual(expect.stringContaining(prefix + "Fern,Thai,,Thai,"));
    expect(rows).toContainEqual(expect.stringContaining(prefix + "Lou,Japanese,Thai,Thai,"));
    expect(csv).not.toContain("River");
  } finally {
    await Promise.all(guests.map(guest => guest.close()));
  }
});
