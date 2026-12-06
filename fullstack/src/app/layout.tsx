import type { Metadata, Viewport } from "next";
import { Caveat, JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { PwaProvider } from "@/components/PwaManager";
import "./globals.css";

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat"
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta"
});

const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display"
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono"
});

export const viewport: Viewport = {
  themeColor: "#EFF3F0",
  width: "device-width",
  initialScale: 1
};

export const metadata: Metadata = {
  metadataBase: new URL("https://wheresgood.food"),
  title: {
    default: "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas",
    template: "%s | wheresgood.food"
  },
  description:
    "Find where's actually good in Sydney right now: 156 verified spots, RestaurantBench 0-100 ratings, live opening & busy hours, auto-pulled video reviews, Tried passport, upvotable lists, calendar sync, and 14 First Table & EatClub deals.",
  applicationName: "wheresgood.food",
  openGraph: {
    type: "website",
    url: "https://wheresgood.food",
    siteName: "wheresgood.food",
    title: "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas",
    description:
      "156 verified Sydney restaurants, cafes & bars: RestaurantBench scores, live hours, video reviews, calendar-synced bookings, and 50% off First Table & EatClub deals.",
    images: [
      {
        url: "/og-preview.png",
        width: 1200,
        height: 630,
        alt: "wheresgood.food — Find where's actually good in Sydney (NeurIPS 2026 Live Food Atlas)"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas",
    description:
      "156 verified Sydney spots, RestaurantBench scores, live opening & busy hours, video reviews, and 50% off First Table & EatClub deals.",
    images: ["/og-preview.png"]
  },
  appleWebApp: {
    capable: true,
    title: "wheresgood.food",
    statusBarStyle: "default"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${caveat.variable} ${jakarta.variable} ${display.variable} ${mono.variable}`}
    >
      <body className="font-sans antialiased">
        <ConvexClientProvider>
          <PwaProvider>{children}</PwaProvider>
        </ConvexClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
