import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { OfficialXLink } from "@/components/OfficialXLink";
import { PrivateSupport } from "@/components/PrivateSupport";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy policy for wheresgood.food (Sydney Live Food Atlas): what data we collect, how sign-in and location features work, and how to delete your data.",
  alternates: { canonical: "/privacy" }
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-card focus:ring-2 focus:ring-accent"
      >
        Skip to main content
      </a>
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 sm:py-12">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-line">
          <Link
            href="/"
            className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
            aria-label="Back to wheresgood.food Sydney Live Food Atlas"
          >
            <BrandLogo size="md" />
          </Link>
          <nav
            aria-label="Legal navigation"
            className="flex flex-wrap items-center gap-3 sm:gap-4 text-sm font-medium text-muted"
          >
            <Link
              href="/"
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center hover:text-ink transition-colors"
            >
              Live Atlas
            </Link>
            <span
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center text-ink font-semibold"
              aria-current="page"
            >
              Privacy
            </span>
            <Link
              href="/terms"
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center hover:text-ink transition-colors"
            >
              Terms
            </Link>
            <OfficialXLink variant="subtle" size="xs" />
            <ThemeToggle />
          </nav>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mt-8 rounded-2xl border border-line bg-surface/95 p-6 sm:p-8 shadow-card focus:outline-none"
        >
          <p className="font-mono text-xs uppercase tracking-wider text-accent-ink">
            wheresgood.food · Sydney Live Food Atlas
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-muted">
            Effective date: December 2026
          </p>

          <section aria-labelledby="private-help" className="mt-4 space-y-2 rounded-xl border border-line-strong bg-subtle p-4 text-sm leading-relaxed">
            <h2 id="private-help" className="font-display text-base font-semibold">
              Private support, trial withdrawal and data deletion
            </h2>
            <p>
              Keep complaints and requests to delete your account or community data
              out of Feedback, GitHub issues and public X posts. Never share passwords, codes or guest links.
            </p>
            <PrivateSupport />
          </section>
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
                  <strong>Dinner planning:</strong> Live ballots store event details,
                  nicknames, cuisine choices and optional budgets and dietary
                  preferences on the server. Anyone with the guest link can see
                  the event details. Anyone with organiser or active co-host access
                  can see individual replies. Keep those links and codes private.
                  Organisers can revoke co-host access. Ballots expire 30 days
                  after dinner and are cleared on the next event creation. Manual
                  replies stay in the current view unless exported. Keep exported
                  guest lists private. Saved client briefs and enquiry updates stay
                  in this browser. Copying a draft does not send it.
                </li>
                <li>
                  <strong>Office and menu tools:</strong> Address searches go to Photon.
                  Pasted coordinates, saved office points and private menu history
                  stay on this device. Opening walking directions sends the selected
                  office and destination coordinates to Google Maps. Menu photo recognition runs in the browser.
                </li>
                <li>
                  <strong>Dining insights and beta testing:</strong> Browser-local counters
                  can be cleared on the insights page. When shared reporting is enabled,
                  we count displayed results, recently checked prices and time to first action.
                  Live ballots can record which seats reached a booking link. This does
                  not establish a completed reservation. Optional panel submissions
                  include role, duration, task outcome and rating in daily totals.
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
                  feedback form, your report, optional handle and app context
                  may be published on GitHub immediately or queued for review.
                  The Private Contact field stays off GitHub. It does not make
                  the report private.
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
                Signing out does not delete your account. For deletion requests, see{" "}
                <a href="#private-help" className="font-medium text-accent-ink underline">private support</a>.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
