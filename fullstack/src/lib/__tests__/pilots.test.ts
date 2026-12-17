import { afterEach, expect, it, vi } from "vitest";
import { pilotEnabled } from "../pilots";

afterEach(() => vi.unstubAllEnvs());

it("only enables explicitly named experiments", () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", undefined);
  expect(pilotEnabled("pricing")).toBe(false);
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "organisers, venues, pricing-disabled");
  expect(pilotEnabled("organisers")).toBe(true);
  expect(pilotEnabled("venues")).toBe(true);
  expect(pilotEnabled("pricing")).toBe(false);
});
