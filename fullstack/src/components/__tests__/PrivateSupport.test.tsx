import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PrivacyPolicyPage from "@/app/privacy/page";
import { FeedbackModal } from "../FeedbackModal";
import { PrivateSupport } from "../PrivateSupport";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  undefined, "", "help@localhost", "help@-bad.org", "help@a..org",
  "mailto:help@example.org", "https://github.com/issues", "a@b.org,b@c.org",
  "help@example.org?body=draft", "help@example.org%0Abcc:x@y.org", "help@example.org\n"
])("offers only offline guidance for unavailable or invalid contact %j", value => {
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", value);
  render(<PrivateSupport />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText(/No private email/)).toBeVisible();
  expect(screen.getByText(/withdraw from a trial/)).toHaveTextContent(/close the trial tabs without sharing/);
});

it("keeps deletion requests away from public channels without a mailbox", () => {
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", undefined);
  render(<PrivacyPolicyPage />);
  const help = screen.getByRole("region", { name: /private support/i });
  expect(within(help).queryByRole("link")).toBeNull();
  expect(help).toHaveTextContent(/out of Feedback, GitHub issues and public X posts/);
  expect(screen.getByRole("link", { name: "private support" })).toHaveAttribute("href", "#private-help");
  expect(document.querySelector('a[href*="/issues"]')).toBeNull();
});

it("offers the same empty email draft on both surfaces without submitting feedback", () => {
  const email = "trial+help@example.org";
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", email);
  vi.stubGlobal("fetch", vi.fn());
  const page = render(<PrivacyPolicyPage />);
  expect(screen.getByRole("link", { name: email })).toHaveAttribute("href", `mailto:${email}`);
  page.unmount();
  const close = vi.fn();
  render(<FeedbackModal open onClose={close} prefill={{ title: "Draft", details: "Sensitive draft" }} />);
  const link = screen.getByRole("link", { name: email });
  expect(link).toHaveAttribute("href", `mailto:${email}`);
  link.addEventListener("click", event => event.preventDefault());
  fireEvent.click(link);
  fireEvent.click(screen.getByRole("button", { name: "Close without sending" }));
  expect(close).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});
