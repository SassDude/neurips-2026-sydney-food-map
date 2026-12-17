import { act, fireEvent, render, screen } from "@testing-library/react";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { VectorClusterMap } from "../VectorClusterMap";

vi.mock("@/lib/bench", () => ({ computeBench: vi.fn(() => ({ score: 84 })) }));
vi.mock("maplibre-gl", () => ({
  default: {
    Map: class {
      constructor({ container }: { container: HTMLElement }) {
        container.append(canvas);
        return map;
      }
    },
    NavigationControl: class {},
    AttributionControl: class {}
  }
}));

const canvas = document.createElement("canvas");
const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
const map = {
  on: vi.fn(), once: vi.fn(), remove: vi.fn(), setPadding: vi.fn(), addControl: vi.fn(),
  getCanvas: () => canvas,
  addLayer: vi.fn(),
  addSource: vi.fn((id: string, _options: unknown) => sources.set(id, { setData: vi.fn() })),
  getSource: (id: string) => sources.get(id)
};
const props = {
  venues: [{ id: "a", name: "Cafe", lng: 151, lat: -33 }] as Venue[],
  selectedVenueId: null, onSelectVenue: vi.fn(), userLocation: null, maxDistanceKm: null
};

function mount(compact = false) {
  vi.clearAllMocks();
  sources.clear();
  const result = render(<VectorClusterMap {...props} heightClass={compact ? "h-64" : undefined} />);
  act(() => { map.on.mock.calls.find(([event]) => event === "style.load")![1](); });
  return result;
}

it("uploads once on load and updates saved pins without rescoring", () => {
  const { rerender } = mount();
  const source = sources.get("venues")!;
  expect(map.addSource.mock.calls.filter(([id]) => id === "venues")).toHaveLength(1);
  expect(source.setData).not.toHaveBeenCalled();
  rerender(<VectorClusterMap {...props} savedIds={new Set(["a"])} />);
  expect(computeBench).toHaveBeenCalledTimes(1);
  expect(source.setData).toHaveBeenCalledTimes(1);
  expect(source.setData.mock.calls[0][0].features[0].properties.label).toBe("♥");
});

it("groups hover hit tests across all interactive layers", () => {
  mount();
  for (const event of ["mouseenter", "mouseleave"]) {
    const calls = map.on.mock.calls.filter(([name]) => name === event);
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual(["clusters", "unclustered-point", "unclustered-halo", "unclustered-name"]);
    calls[0][2]();
    expect(canvas.style.cursor).toBe(event === "mouseenter" ? "pointer" : "");
  }
});

it.each([true, false])("renders numeric and abbreviated counts with a halo (compact %s)", compact => {
  mount(compact);
  const [layer] = map.addLayer.mock.calls.find(([item]) => item.id === "cluster-count")!;
  expect(layer.layout["text-size"]).toBe(compact ? 13 : 14);
  expect(layer.paint["text-halo-width"]).toBeGreaterThan(0);
  const expression = createExpression(layer.layout["text-field"]);
  if (expression.result === "error") throw new Error(JSON.stringify(expression.value));
  const label = (count: string | number, tonight: number) =>
    expression.value.evaluate({ zoom: 11 }, {
      type: "Point", properties: { point_count_abbreviated: count, tonight_count: tonight }
    }).toString();
  expect(label(12, 0)).toBe("12");
  expect(label("1.2k", 1)).toBe("★1.2k");
  if (compact) {
    const [circle] = map.addLayer.mock.calls.find(([item]) => item.id === "clusters")!;
    const radius = createExpression(circle.paint["circle-radius"]);
    if (radius.result === "error") throw new Error(JSON.stringify(radius.value));
    const size = (tonight: number) => radius.value.evaluate({ zoom: 11 }, {
      type: "Point", properties: { point_count: 1200, tonight_count: tonight }
    });
    expect(size(0)).toBe(17);
    expect(size(1)).toBe(20);
  }
});

it("links map keyboard guidance and restores legend focus on Escape", () => {
  mount();
  expect(canvas).toHaveAccessibleName("Sydney dining map");
  expect(canvas).toHaveAccessibleDescription(/1 spot.*arrow keys.*Spot List/);
  const button = screen.getByRole("button", { name: "Toggle map legend" });
  fireEvent.click(button);
  expect(button).toHaveAttribute("aria-controls", screen.getByRole("region", { name: "Map legend" }).id);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-expanded", "false");
});
