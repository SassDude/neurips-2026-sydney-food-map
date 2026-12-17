import type { Metadata, Viewport } from "next";
import {
  Caveat,
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
  Space_Grotesk
} from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { PwaProvider } from "@/components/PwaManager";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat"
});

const editorial = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-editorial"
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFDFB9" },
    { media: "(prefers-color-scheme: dark)", color: "#1D1119" }
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export const metadata: Metadata = {
  metadataBase: new URL("https://wheresgood.food"),
  title: {
    default: "wheresgood.food | Sydney & Melbourne Live Food Atlas · NeurIPS 2026",
    template: "%s | wheresgood.food"
  },
  description:
    "Find where's actually good in Sydney & Melbourne right now: verified restaurants, cafes & bars, RestaurantBench 0-100 ratings, live opening & busy hours, TikTok & YouTube video reviews, Tried passport, upvotable lists, and First Table & EatClub deals.",
  applicationName: "wheresgood.food",
  openGraph: {
    type: "website",
    url: "https://wheresgood.food",
    siteName: "wheresgood.food",
    title: "wheresgood.food | Sydney & Melbourne Live Food Atlas · NeurIPS 2026",
    description:
      "Verified Sydney & Melbourne restaurants, cafes & bars: RestaurantBench scores, live hours, TikTok & YouTube video reviews, calendar-synced bookings, and 50% off First Table & EatClub deals.",
    images: [
      {
        url: "/og-preview.png",
        width: 1200,
        height: 630,
        alt: "wheresgood.food — Find where's actually good in Sydney & Melbourne (NeurIPS 2026 Live Food Atlas)"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    site: "@wheresgoodfood",
    creator: "@wheresgoodfood",
    title: "wheresgood.food | Sydney & Melbourne Live Food Atlas · NeurIPS 2026",
    description:
      "Verified Sydney & Melbourne spots, RestaurantBench scores, live opening & busy hours, video reviews, and 50% off First Table & EatClub deals.",
    images: ["/og-preview.png"]
  },
  appleWebApp: {
    capable: true,
    title: "wheresgood.food",
    statusBarStyle: "black-translucent"
  }
};

const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("wg_theme");if(p!=="light"&&p!=="dark")p="system";var d=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var r=p==="dark"||(p==="system"&&d)?"dark":"light";var el=document.documentElement;el.classList.toggle("dark",r==="dark");el.dataset.theme=r;el.dataset.themePref=p;el.style.colorScheme=r;var c=r==="dark"?"#1D1119":"#FFDFB9";var syncMeta=function(){var real=document.querySelectorAll('meta[name="theme-color"]:not([data-wg-init="1"])');if(real.length>0){document.querySelectorAll('meta[name="theme-color"][data-wg-init="1"]').forEach(function(n){n.remove();});real.forEach(function(m){if(m.dataset.origMedia===undefined&&m.hasAttribute("media")){m.dataset.origMedia=m.getAttribute("media")||"";}var om=m.dataset.origMedia;if(p==="system"&&om){m.setAttribute("media",om);m.setAttribute("content",om.indexOf("dark")!==-1?"#1D1119":"#FFDFB9");}else{m.removeAttribute("media");m.setAttribute("content",c);}});return true;}return false;};if(!syncMeta()&&document.head){if(p!=="system"){var nm=document.createElement("meta");nm.setAttribute("name","theme-color");nm.setAttribute("data-wg-init","1");nm.setAttribute("content",c);document.head.appendChild(nm);}document.addEventListener("DOMContentLoaded",function(){if(!syncMeta()&&document.head&&!document.querySelector('meta[name="theme-color"]')){var fb=document.createElement("meta");fb.setAttribute("name","theme-color");fb.setAttribute("content",c);document.head.appendChild(fb);}},{once:true});}}catch(e){}})();`;

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${caveat.variable} ${editorial.variable} ${jakarta.variable} ${display.variable} ${mono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <ConvexClientProvider>
            <PwaProvider>{children}</PwaProvider>
          </ConvexClientProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
