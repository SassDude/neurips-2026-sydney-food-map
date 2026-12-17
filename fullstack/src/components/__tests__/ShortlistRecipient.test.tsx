import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { parseShortlistShareParams } from "@/lib/shortlist-share";
import { ShortlistRecipient } from "../ShortlistRecipient";

const venues = [
  { id: "a", name: "Cafe", neighborhood: "CBD", cuisine: "Coffee", price: "$" },
  { id: "b", name: "Bar", neighborhood: "Pyrmont", cuisine: "Thai", price: "$$" }
];
const link = parseShortlistShareParams("?spots=b,a,b,unknown&title=Private", new Set(["a", "b"]))!;
const props = {
  ids: link.venueIds, venues, savedIds: new Set(["b"]), account: false,
  onOpen: vi.fn(), onSave: vi.fn(async () => true)
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  sessionStorage.clear();
});

it("previews in link order without saving and counts only explicit opens", () => {
  render(<ShortlistRecipient {...props} />);
  expect(screen.getByText(/this device only/)).toBeVisible();
  fireEvent.click(screen.getByText(/Compare spots/));
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("Bar · Saved");
  expect(rows[0]).toHaveTextContent("Pyrmont · Thai · $$");
  expect(sessionStorage.length).toBe(0);
  fireEvent.click(screen.getByText("Cafe"));
  expect(props.onOpen).toHaveBeenCalledWith("a");
  expect(props.onSave).not.toHaveBeenCalled();
  expect({ ...sessionStorage }).toEqual({ "wg:shortlist:v1:open": "1" });
});

it("shows account scope, counts successful batches and disables completed saves", async () => {
  const view = render(<ShortlistRecipient {...props} account />);
  expect(screen.getByText(/your account only/)).toBeVisible();
  fireEvent.click(screen.getByText("Save 1 remaining spot"));
  expect(screen.getByText("Saving…")).toBeDisabled();
  await waitFor(() => expect(sessionStorage.getItem("wg:shortlist:v1:save")).toBe("1"));
  view.rerender(<ShortlistRecipient {...props} account savedIds={new Set(link.venueIds)} />);
  expect(screen.getByText("All spots saved")).toBeDisabled();
});

it("does not count a skipped batch", async () => {
  props.onSave.mockResolvedValueOnce(false);
  render(<ShortlistRecipient {...props} />);
  const save = screen.getByText("Save 1 remaining spot");
  fireEvent.click(save);
  await waitFor(() => expect(save).toBeEnabled());
  expect(sessionStorage.length).toBe(0);
});

it("allows retry after failure and tolerates blocked counters", async () => {
  props.onSave.mockRejectedValueOnce(new Error("offline"));
  render(<ShortlistRecipient {...props} />);
  const save = screen.getByText("Save 1 remaining spot");
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(sessionStorage.length).toBe(0);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  fireEvent.click(save);
  await waitFor(() => expect(save).toBeEnabled());
  expect(props.onSave).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
});
