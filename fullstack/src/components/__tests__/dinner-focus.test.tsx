import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { revealDinnerFocus } from "../dinner-focus";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function focusInput(viewport?: EventTarget) {
  vi.useFakeTimers();
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("visualViewport", viewport);
  const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
  render(
    <div onFocusCapture={revealDinnerFocus}>
      <details open onFocusCapture={revealDinnerFocus}><input /></details>
    </div>
  );
  const input = screen.getByRole("textbox");
  vi.spyOn(input, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 580, 200, 40));
  input.focus();
  vi.advanceTimersToNextFrame();
  expect(scroll).not.toHaveBeenCalled();
  return { input, scroll };
}

it("reveals a still-focused input once using the latest keyboard viewport", () => {
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  const { input, scroll } = focusInput(viewport);
  viewport.height = 500;
  viewport.dispatchEvent(new Event("resize"));
  viewport.height = 400;
  viewport.offsetTop = 30;
  viewport.dispatchEvent(new Event("resize"));
  vi.advanceTimersToNextFrame();
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll).toHaveBeenCalledWith({ top: 370, behavior: "instant" });

  viewport.dispatchEvent(new Event("resize"));
  input.blur();
  viewport.dispatchEvent(new Event("resize"));
  vi.advanceTimersToNextFrame();
  expect(scroll).toHaveBeenCalledTimes(1);
});

it("uses window resize when the browser lacks visualViewport", () => {
  const { input, scroll } = focusInput();
  vi.stubGlobal("innerHeight", 400);
  window.dispatchEvent(new Event("resize"));
  vi.advanceTimersToNextFrame();
  expect(scroll).toHaveBeenCalledWith({ top: 400, behavior: "instant" });
  input.blur();
});
