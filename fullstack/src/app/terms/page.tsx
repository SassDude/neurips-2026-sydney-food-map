import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import {
  OFFICIAL_X_HANDLE,
  OFFICIAL_X_URL,
  OfficialXLink
} from "@/components/OfficialXLink";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of service for wheresgood.food (Sydney Live Food Atlas): venue data accuracy, user submissions, and third-party booking links.",
  alternates: { canonical: "/terms" }
};

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen text-ink">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 sm:py-12">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-line">
          <Link
            href="/"
            className="inline-flex items-center focus:outline-none rounded-lg"
            aria-label="Back to wheresgood.food Sydney Live Food Atlas"
          >
            <BrandLogo size="md" />
          </Link>
          <nav
            aria-label="Legal navigation"
            className="flex items-center gap-4 text-sm font-medium text-muted"
          >
            <Link href="/" className="hover:text-ink transition-colors">
              Live Atlas
            </Link>
            <Link href="/privacy" className="hover:text-ink transition-colors">
              Privacy
            </Link>
            <span className="text-ink font-semibold" aria-current="page">
              Terms
            </span>
            <OfficialXLink variant="subtle" size="xs" />
          </nav>
        </header>

        <main className="mt-8 rounded-2xl border border-line bg-surface/95 p-6 sm:p-8 shadow-card">
          <p className="font-mono text-xs uppercase tracking-wider text-accent-ink">
            wheresgood.food · Sydney Live Food Atlas
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Terms of Service
          </h1>
          <p className="mt-2 text-sm text-muted">
            Effective date: December 2026
          </p>

          <div className="mt-6 space-y-6 text-sm leading-relaxed text-ink-2">
            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                1. Service Overview
              </h2>
              <p className="mt-2">
                <strong className="text-ink">wheresgood.food</strong> is a
                community-curated Sydney dining atlas and social discovery tool
                for exploring restaurants, cafes, bars, deals, and meetups.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                2. Accuracy of Venue Information &amp; Deals
              </h2>
              <p className="mt-2">
                Opening hours, busy curves, ratings, and third-party deals or
                reservations (including First Table, EatClub, OpenTable, Resy,
                SevenRooms, and venue websites) are provided for convenience and
                may change without notice. Always confirm hours, pricing,
                dietary accommodations, and deal terms directly with the venue
                or booking provider.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                3. Accounts &amp; Community Submissions
              </h2>
              <p className="mt-2">
                You are responsible for content you post (spots, lists, notes,
                snapshots, and meetup listings) and agree not to submit
                unlawful, deceptive, abusive, or infringing material, or attempt
                to circumvent rate limits or security controls. We may moderate,
                edit, or remove submissions that violate these terms.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                4. Third-Party Links &amp; Embeds
              </h2>
              <p className="mt-2">
                External links and embedded media (such as Google Maps, YouTube,
                TikTok, Instagram, and third-party reservation platforms) are
                operated by independent third parties under their own terms and
                privacy policies.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                5. Disclaimer &amp; Contact
              </h2>
              <p className="mt-2">
                The service is provided &ldquo;as is&rdquo; without warranties
                of uninterrupted availability or accuracy to the fullest extent
                permitted by law. For questions, corrections, or content removal
                requests, please open an issue on our{" "}
                <a
                  href="https://github.com/SassDude/neurips-2026-sydney-food-map/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent-ink underline hover:text-accent"
                >
                  GitHub repository
                </a>{" "}
                or reach out to{" "}
                <a
                  href={OFFICIAL_X_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent-ink underline hover:text-accent"
                >
                  {OFFICIAL_X_HANDLE}
                </a>{" "}
                on X.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
