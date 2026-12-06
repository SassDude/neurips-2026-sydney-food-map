import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700"]
});

const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"]
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["500", "600", "700"]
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
    "Find where's actually good in Sydney right now: 112 verified spots, RestaurantBench 0-100 ratings, live opening & busy hours, auto-pulled video reviews, Tried passport, upvotable lists, calendar sync, and 14 First Table & EatClub deals.",
  applicationName: "wheresgood.food",
  openGraph: {
    type: "website",
    url: "https://wheresgood.food",
    siteName: "wheresgood.food",
    title: "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas",
    description:
      "112 verified Sydney restaurants, cafes & bars: RestaurantBench scores, live hours, video reviews, calendar-synced bookings, and 50% off First Table & EatClub deals.",
    images: [
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        alt: "wheresgood.food live Sydney open-now radar preview"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas",
    description:
      "112 verified Sydney spots, RestaurantBench scores, live opening & busy hours, video reviews, and 50% off First Table & EatClub deals.",
    images: ["/api/og"]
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
      className={`${jakarta.variable} ${display.variable} ${mono.variable}`}
    >
      <body className="font-sans antialiased">
        <ConvexClientProvider>{children}</ConvexClientProvider>
      </body>
    </html>
  );
}
