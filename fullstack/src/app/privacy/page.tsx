import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import {
  OFFICIAL_X_HANDLE,
  OFFICIAL_X_URL,
  OfficialXLink
} from "@/components/OfficialXLink";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy policy for wheresgood.food (Sydney Live Food Atlas): what data we collect, how sign-in and location features work, and how to delete your data.",
  alternates: { canonical: "/privacy" }
};

export default function PrivacyPolicyPage() {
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
            <span className="text-ink font-semibold" aria-current="page">
              Privacy
            </span>
            <Link href="/terms" className="hover:text-ink transition-colors">
              Terms
            </Link>
            <OfficialXLink variant="subtle" size="xs" />
          </nav>
        </header>

        <main className="mt-8 rounded-2xl border border-line bg-surface/95 p-6 sm:p-8 shadow-card">
          <p className="font-mono text-xs uppercase tracking-wider text-accent-ink">
            wheresgood.food · Sydney Live Food Atlas
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-muted">
            Effective date: December 2026
          </p>

          <div className="mt-6 space-y-6 text-sm leading-relaxed text-ink-2">
            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                1. Information We Collect
              </h2>
              <ul className="mt-2 list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Account details:</strong> When you sign in with Google
                  OAuth or email and password, we store your email address,
                  display name, and (if provided over HTTPS by Google) your
                  profile avatar URL. Email-based automatic account linking from
                  unverified claims is disabled.
                </li>
                <li>
                  <strong>Community activity you submit:</strong> Venues you
                  save, Tried passport notes and ratings, custom lists, dinner
                  meetups and RSVPs, food snapshots, next-city votes, and
                  community spot submissions.
                </li>
                <li>
                  <strong>Optional browser location (“Near Me”):</strong> Read
                  only if you grant browser geolocation permission and used
                  client-side to sort nearby spots and compute walking
                  distances. We do not sell location data or track you in the
                  background.
                </li>
                <li>
                  <strong>Calendar busy-slot sync (.ics):</strong> Calendar
                  feeds you provide are parsed transiently to highlight free
                  dining windows; your calendar credentials are not stored.
                </li>
                <li>
                  <strong>Aggregate web analytics &amp; retention telemetry:</strong> We use
                  privacy-friendly aggregate page-view analytics via Vercel Web
                  Analytics plus anonymous, zero-PII session retention and
                  interaction counts (tabs, venue opens, dwell duration, scroll
                  milestones, and drop-off categories with no user IDs or
                  tracking cookies) to see what needs improvement.
                </li>
                <li>
                  <strong>Feedback &amp; bug reports:</strong> When you submit the
                  feedback form, your category, message, and app context (city,
                  tab, viewport) are sanitized and filed as a public GitHub Pull
                  Request for review. Optional private contact details stay
                  strictly inside Convex and are never published to GitHub.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                2. How We Use Information
              </h2>
              <p className="mt-2">
                We use your data strictly to operate authentication sessions,
                sync your saved places and community contributions in real time,
                and protect the platform against spam or abuse. We do{" "}
                <strong>not</strong> sell your personal data or serve
                third-party behavioral advertising.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                3. Service Providers
              </h2>
              <p className="mt-2">
                Core infrastructure is operated with Vercel (application hosting
                and aggregate analytics), Convex (real-time database and session
                authentication), OpenFreeMap / OpenStreetMap (map vector tiles),
                and Google OAuth (solely when you choose{" "}
                <em>Continue with Google</em>).
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-semibold text-ink">
                4. Data Retention, Sign-Out &amp; Deletion
              </h2>
              <p className="mt-2">
                Signing out revokes your active server session and clears local
                browser storage keys (<code className="font-mono">wg_*</code>).
                To request permanent deletion of your account or submitted
                community data, open a request on our{" "}
                <a
                  href="https://github.com/SassDude/neurips-2026-sydney-food-map/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent-ink underline hover:text-accent"
                >
                  GitHub issue tracker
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
