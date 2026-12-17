import fs from "node:fs";
import path from "node:path";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OFFICIAL_X_HANDLE,
  OFFICIAL_X_URL,
  OfficialXLink
} from "@/components/OfficialXLink";
import { CuratorsView } from "@/components/SocialTabs";
import { FeedbackModal } from "@/components/FeedbackModal";
import PrivacyPolicyPage from "@/app/privacy/page";
import TermsOfServicePage from "@/app/terms/page";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    React.createElement("a", { href, ...props }, children)
}));

describe("Official @wheresgoodfood X account links", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders OfficialXLink safely across header, ink, and subtle variants", () => {
    const { rerender } = render(<OfficialXLink variant="header" />);

    const headerLink = screen.getByRole("link", {
      name: "Follow @wheresgoodfood on X"
    });
    expect(headerLink).toHaveAttribute("href", OFFICIAL_X_URL);
    expect(headerLink).toHaveAttribute("target", "_blank");
    expect(headerLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(headerLink).toHaveTextContent(OFFICIAL_X_HANDLE);

    rerender(<OfficialXLink variant="ink" size="xs" />);
    const inkLink = screen.getByRole("link", {
      name: "Follow @wheresgoodfood on X"
    });
    expect(inkLink).toHaveAttribute("href", OFFICIAL_X_URL);
    expect(inkLink.className).toContain("bg-[#181614]");

    rerender(<OfficialXLink variant="subtle" size="sm" />);
    const subtleLink = screen.getByRole("link", {
      name: "Follow @wheresgoodfood on X"
    });
    expect(subtleLink).toHaveAttribute("href", OFFICIAL_X_URL);
    expect(subtleLink.className).toContain("bg-subtle");
  });

  it("renders the @wheresgoodfood link in CuratorsView", () => {
    render(
      <CuratorsView
        city="sydney"
        venues={[]}
        onSelectCreator={vi.fn()}
      />
    );

    const link = screen.getByRole("link", {
      name: "Follow @wheresgoodfood on X"
    });
    expect(link).toHaveAttribute("href", OFFICIAL_X_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders the @wheresgoodfood link in FeedbackModal when open", () => {
    render(
      <FeedbackModal
        open
        onClose={vi.fn()}
        city="sydney"
        activeTab="timeline"
      />
    );

    const link = screen.getByRole("link", {
      name: "Follow @wheresgoodfood on X"
    });
    expect(link).toHaveAttribute("href", OFFICIAL_X_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders @wheresgoodfood links on Privacy and Terms pages", () => {
    const { unmount } = render(<PrivacyPolicyPage />);
    const privacyLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === OFFICIAL_X_URL);
    expect(privacyLinks).toHaveLength(1);
    const help = screen.getByRole("region", { name: /private support/i });
    expect(help.querySelector(`a[href="${OFFICIAL_X_URL}"]`)).toBeNull();
    for (const link of privacyLinks) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    unmount();

    render(<TermsOfServicePage />);
    const termsLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === OFFICIAL_X_URL);
    expect(termsLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of termsLinks) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("includes the @wheresgoodfood X link in generated index.html topbar and hero", () => {
    const htmlPath = path.resolve(process.cwd(), "..", "index.html");
    const html = fs.readFileSync(htmlPath, "utf8");
    const dom = new JSDOM(html);
    const doc = dom.window.document;

    const topbarLink = doc.querySelector(
      `.city-switcher-slot a[href="${OFFICIAL_X_URL}"]`
    );
    expect(topbarLink).not.toBeNull();
    expect(topbarLink?.getAttribute("target")).toBe("_blank");
    expect(topbarLink?.getAttribute("rel")).toBe("noopener noreferrer");

    const heroLink = doc.querySelector(
      `.hero-kicker-row a[href="${OFFICIAL_X_URL}"]`
    );
    expect(heroLink).not.toBeNull();
    expect(heroLink?.getAttribute("target")).toBe("_blank");
    expect(heroLink?.getAttribute("rel")).toBe("noopener noreferrer");

    dom.window.close();
  });
});
