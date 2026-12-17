import React from "react";

export const OFFICIAL_X_HANDLE = "@wheresgoodfood";
export const OFFICIAL_X_URL = "https://x.com/wheresgoodfood";

export function XLogoIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function OfficialXLink({
  variant = "ink",
  size = "sm",
  label,
  className = ""
}: {
  variant?: "ink" | "subtle" | "header";
  size?: "xs" | "sm";
  label?: string;
  className?: string;
}) {
  const displayLabel = label || OFFICIAL_X_HANDLE;

  if (variant === "header") {
    return (
      <a
        href={OFFICIAL_X_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Follow @wheresgoodfood on X"
        title="Follow @wheresgoodfood on X"
        className={`btn-press inline-flex items-center gap-1.5 rounded-full border bg-subtle border-line text-ink hover:border-ink dark:bg-surface dark:border-line-strong dark:text-ink dark:hover:border-ink px-2.5 py-1 xl:px-2 xl:py-1 2xl:px-2.5 text-[10.5px] font-semibold transition shrink-0 ${className}`.trim()}
      >
        <XLogoIcon className="w-3 h-3 shrink-0" />
        <span className="min-[430px]:hidden">Follow</span>
        <span className="hidden min-[430px]:inline xl:hidden 2xl:inline">
          {displayLabel}
        </span>
      </a>
    );
  }

  const sizeClasses =
    size === "xs"
      ? "min-h-[44px] sm:min-h-[30px] px-3 py-1 sm:px-2.5 sm:py-0.5 text-[11px] sm:text-[10.5px]"
      : "px-2.5 py-1 text-[11px]";
  const variantClasses =
    variant === "subtle"
      ? "border-line bg-subtle text-ink hover:border-ink"
      : "bg-[#181614] border-[#181614] text-white hover:bg-[#2E2A26] dark:bg-surface dark:border-line-strong dark:text-ink dark:hover:border-ink";

  return (
    <a
      href={OFFICIAL_X_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Follow @wheresgoodfood on X"
      title="Follow @wheresgoodfood on X"
      className={`btn-press inline-flex items-center gap-1.5 rounded-full border font-semibold transition ${variantClasses} ${sizeClasses} ${className}`.trim()}
    >
      <XLogoIcon className={size === "xs" ? "w-3 h-3 shrink-0" : "w-3.5 h-3.5 shrink-0"} />
      <span>{displayLabel}</span>
    </a>
  );
}
