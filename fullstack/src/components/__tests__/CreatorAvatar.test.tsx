import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CreatorAvatar } from "@/components/CreatorAvatar";

describe("CreatorAvatar", () => {
  it("renders Instagram bundled avatar img, falls back to initials on error, and resets when handle/platform changes", () => {
    const { rerender } = render(
      <CreatorAvatar handle="@broadsheet_syd" platform="instagram" size="sm" />
    );

    const img = screen.getByRole("img", { name: "@broadsheet_syd" });
    expect(img).toHaveAttribute("src", "/avatars/instagram/broadsheet_syd.jpg");

    fireEvent.error(img);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("BR")).toBeInTheDocument();

    // Switching handle resets failed state and renders the new creator avatar image
    rerender(
      <CreatorAvatar handle="@concreteplayground" platform="instagram" size="sm" />
    );
    const nextImg = screen.getByRole("img", { name: "@concreteplayground" });
    expect(nextImg).toHaveAttribute(
      "src",
      "/avatars/instagram/concreteplayground.jpg"
    );
  });

  it("renders bundled TikTok avatar img and routes unbundled TikTok handles through /api/creator-avatar with initials fallback", () => {
    const { rerender } = render(
      <CreatorAvatar handle="@sydneyfoodboy" platform="tiktok" size="xs" />
    );
    const ttImg = screen.getByRole("img", { name: "@sydneyfoodboy" });
    expect(ttImg).toHaveAttribute("src", "/avatars/tiktok/sydneyfoodboy.jpg");

    rerender(
      <CreatorAvatar handle="@some_new_tiktoker" platform="tiktok" size="xs" />
    );
    const fallbackImg = screen.getByRole("img", { name: "@some_new_tiktoker" });
    expect(fallbackImg).toHaveAttribute(
      "src",
      "/api/creator-avatar?platform=tiktok&handle=some_new_tiktoker"
    );
    fireEvent.error(fallbackImg);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("SO")).toBeInTheDocument();
  });
});
