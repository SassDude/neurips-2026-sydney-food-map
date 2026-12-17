// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import * as catalogue from "@/lib/venue-menus";
import type { Venue } from "@/lib/types";
import { VenueMenu } from "../VenueMenu";

const menu: catalogue.MenuSnapshot = {
  label: "Dinner", checked: "2026-12-12", url: "https://example.org/menu",
  dishes: [{ name: "Soup", priceAUD: 12 }],
};

function render(menus: catalogue.MenuSnapshot[], date = "2026-12-13T01:00Z") {
  vi.useFakeTimers().setSystemTime(new Date(date));
  vi.spyOn(catalogue, "getVenueMenus").mockReturnValue(menus);
  return renderToStaticMarkup(<VenueMenu venue={{ city: "sydney", id: "example" } as Venue} />);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("orders by observation and separates publication, PDF and historical dates", () => {
  const html = render([
    { ...menu, label: "Expired", validUntil: "2026-12-12" },
    { ...menu, checked: "2026-08-01", label: "Older" },
    { ...menu, checked: "2026-12-11", published: "2026-12-10", label: "Lunch" },
    { ...menu, documentDate: "2026-01-01" },
  ]);
  expect(html).toMatch(/Dinner.*Last checked 2026-12-12.*Publication date unknown · Document dated 2026-01-01.*\$12.*Lunch.*Published 2026-12-10.*Older.*Menu history.*Expired.*Historical menu/);
});

it("warns before set and dish prices at 90 days in Sydney", () => {
  const menus = [{ ...menu, set: { kind: "regular" as const, priceAUD: 65 } }];
  expect(render(menus, "2027-03-11T12:59Z")).not.toContain("90 or more days");
  expect(render(menus, "2027-03-11T13:00Z")).toMatch(/90 or more days.*Confirm prices.*\$65 per person.*\$12/);
});

it.each(["2026-02-30", "2026-12-14"])("does not present %s as an observation or aged price", checked => {
  const html = render([{ ...menu, checked }]);
  expect(html).toContain("Check date unverified");
  expect(html).not.toContain(checked);
  expect(html).not.toContain("90 or more days");
});
