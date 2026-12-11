import type { Metadata, Viewport } from "next";
import { Geist_Mono, Instrument_Serif, LINE_Seed_JP, Lusitana } from "next/font/google";
import "./globals.css";

const lineSeed = LINE_Seed_JP({
  variable: "--font-line-seed",
  weight: "400", // only the regular is used
  subsets: ["latin"],
  // LINE Seed JP is split into ~60 Japanese slices that Next cannot tell apart from latin, so preloading would fetch all of
  // them (about 2 MB). Without preload the browser fetches only the slices that contain the characters on the page.
  preload: false,
});

const lusitana = Lusitana({
  variable: "--font-lusitana",
  weight: "400", // only the regular is used
  subsets: ["latin"],
});

const instrument = Instrument_Serif({
  variable: "--font-instrument",
  weight: "400", // the only weight it comes in
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Guillermo Aliaga — Fullstack Developer",
  description: "Portfolio: web apps, Three.js demos and IoT projects.",
  openGraph: {
    title: "Guillermo Aliaga — Fullstack Developer",
    description: "Portfolio: web apps, Three.js demos and IoT projects.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${lineSeed.variable} ${lusitana.variable} ${instrument.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* suppressHydrationWarning: browser extensions (ColorZilla's cz-shortcut-listen, for one) add attributes to <body> before React loads */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
