// @vitest-environment node
import { expect, it } from "vitest";
import { getCityOpenStatus, listedDinnerDays } from "../hours";
import type { Venue } from "../types";

const venue = (id: string) => ({ id, city: "sydney", cuisine: "Steak" } as Venue);
const status = (id: string, time: string) => getCityOpenStatus(venue(id), new Date(time + "+11:00"));

it("uses dated food service windows, including Sunday and split service", () => {
  expect(status("the-gidley", "2026-12-13T21:00").isOpenNow).toBe(false);
  expect(status("bistecca", "2026-12-13T21:00")).toMatchObject({
    isOpenNow: true, sublabel: "Food service · Checked 2026-12-13",
    sourceUrl: "https://www.liquidandlarder.com.au/venues/bistecca/"
  });
  expect(status("alfie-s", "2026-12-14T15:00").isOpenNow).toBe(false);
  expect(status("alfie-s", "2026-12-14T17:00").isOpenNow).toBe(true);
  expect(listedDinnerDays(venue("alfie-s"), "2026-12-13")).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  expect(status("the-apollo", "2026-12-18T22:15").isOpenNow).toBe(true);
});

it("skips holiday closures in Sydney time and avoids repeating them yearly", () => {
  expect(status("the-gidley", "2026-12-24T23:00").label).toContain("Sun 12:00 PM");
  expect(status("bistecca", "2026-12-25T00:01").label).toBe("Closed today");
  expect(status("alfie-s", "2027-01-01T18:00").isOpenNow).toBe(false);
  expect(status("the-gidley", "2026-12-31T18:00").isOpenNow).toBe(false);
  expect(status("the-gidley", "2027-12-31T18:00").label).toBe("Check hours");
  expect(status("bistecca", "2027-03-12T18:00").isOpenNow).toBe(true);
  expect(status("bistecca", "2027-03-13T18:00").isVerifiedHours).toBe(false);
});

it("respects city and business closures", () => {
  const v = venue("bistecca");
  expect(getCityOpenStatus({ ...v, city: "melbourne" }).sourceUrl).toBeUndefined();
  expect(getCityOpenStatus({ ...v, business_status: "CLOSED_TEMPORARILY" }).label).toBe("Temporarily closed");
});
