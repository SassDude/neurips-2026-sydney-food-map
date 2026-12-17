import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Venue } from "@/lib/types";
import { MenuPhotoReader } from "../MenuPhotoReader";

const createWorker = vi.hoisted(() => vi.fn());
vi.mock("tesseract.js", () => ({ createWorker, OEM: { LSTM_ONLY: 1 } }));
const venue = { id: "1", city: "sydney" } as Venue;

beforeEach(() => {
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:preview";
    static revokeObjectURL = vi.fn();
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function choosePhoto() {
  const photo = new File(["image"], "private.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Menu photo"), { target: { files: [photo] } });
  const scan = screen.getByText("Load reader and scan locally");
  expect(scan).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I have permission/));
  expect(createWorker).not.toHaveBeenCalled();
  fireEvent.click(scan);
  return photo;
}

it("requires permission, uses same-origin assets and saves only edited, confirmed rows", async () => {
  const recognize = vi.fn().mockResolvedValue({ data: { text: "Lunch\nTea 9" } });
  const terminate = vi.fn();
  createWorker.mockResolvedValue({ recognize, terminate });
  const { rerender } = render(<MenuPhotoReader venue={venue} />);
  const photo = choosePhoto();
  await screen.findByText("$9.00");
  expect(createWorker).toHaveBeenCalledWith("eng", 1, expect.objectContaining({
    workerPath: "/ocr/worker.min.js", workerBlobURL: false,
    corePath: "/ocr/tesseract-core-lstm.wasm.js", langPath: "/ocr"
  }));
  expect(recognize).toHaveBeenCalledWith(photo);
  expect(terminate).toHaveBeenCalledOnce();
  expect(localStorage.length).toBe(0);
  expect(screen.getByText(/Confirm and save/)).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Menu draft/), { target: { value: "Lunch\nTea 4" } });
  fireEvent.change(screen.getByLabelText("Date seen"), { target: { value: "2026-01-02" } });
  fireEvent.change(screen.getByLabelText("Source or photo credit"), { target: { value: "Mine" } });
  fireEvent.click(screen.getByText(/Confirm and save/));
  expect(JSON.stringify(localStorage)).not.toMatch(/private.jpg|Lunch|blob:preview/);
  rerender(<MenuPhotoReader venue={{ ...venue, city: "melbourne" }} />);
  expect(screen.queryByText("$4.00")).toBeNull();
  rerender(<MenuPhotoReader venue={venue} />);
  expect(screen.getByText("$4.00")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Delete snapshot"));
  expect(localStorage.length).toBe(0);
});

it("shows the photo score, prevents an accidental repeat and requires fresh permission on replacement", async () => {
  const recognize = vi.fn().mockResolvedValue({ data: { text: "Tea 4 6\nPie A$8", confidence: 42 } });
  createWorker.mockResolvedValue({ recognize, terminate: vi.fn() });
  render(<MenuPhotoReader venue={venue} />);
  choosePhoto();
  await screen.findByText(/OCR confidence for this photo: 42\/100/);
  expect(screen.getByText(/Skipped lines/)).toHaveTextContent("Tea 4 6");
  expect(screen.getByText("Added to draft")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Source or photo credit"), { target: { value: "Mine" } });
  fireEvent.change(screen.getByLabelText("Date seen"), { target: { value: "2999-01-01" } });
  expect(screen.getByRole("alert", { hidden: true })).toHaveTextContent("earlier date");
  expect(screen.getByText(/Confirm and save 1 reviewed item/)).toBeDisabled();
  const next = new File(["second"], "second.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText("Menu photo"), { target: { files: [next] } });
  expect(screen.getByLabelText(/I have permission/)).not.toBeChecked();
  expect(screen.getByText("Load reader and scan locally")).toBeDisabled();
  expect(screen.queryByText(/42\/100/)).toBeNull();
  expect(screen.getByLabelText(/Menu draft/)).toHaveValue("Tea 4 6\nPie A$8");
  expect(localStorage.length).toBe(0);
});

it("retains manual edits when the language data fails to load", async () => {
  createWorker.mockImplementation((_lang, _mode, options) => {
    options.errorHandler(new Error("offline"));
    return new Promise(() => {});
  });
  render(<MenuPhotoReader venue={venue} />);
  const draft = screen.getByLabelText(/Menu draft/);
  fireEvent.change(draft, { target: { value: "Soup 6" } });
  choosePhoto();
  await screen.findByText(/Could not read the photo/);
  expect(draft).toHaveValue("Soup 6");
  expect(draft).toBeEnabled();
});
