import assert from "node:assert/strict";

async function probe(host, city) {
  const address = "https://" + host + (city ? "/api/v1/meta?city=" + city : "/");
  const response = await fetch(address, { signal: AbortSignal.timeout(20000) });
  assert(response.ok, "HTTP " + response.status);
  const final = new URL(response.url);
  assert(final.protocol === "https:" && /^(www\.)?wheresgood\.(food|bar)$/.test(final.hostname));
  if (!city) {
    assert.match(await response.text(), /where[’'\s]*s\s*good/i);
    return;
  }
  const meta = await response.json();
  assert.equal(meta.citySlug, city);
  assert(Number.isInteger(meta.counts.totalDiningVenues) && meta.counts.totalDiningVenues > 0);
}

await Promise.all(["wheresgood.food", "wheresgood.bar"].flatMap(host =>
  ["", "sydney", "melbourne"].map(async city => {
    try {
      await probe(host, city);
      console.log("OK", host, city || "home");
    } catch (error) {
      console.error(host, city || "home", error.message.slice(0, 140));
      process.exitCode = 1;
    }
  })
));
