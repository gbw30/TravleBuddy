import type { Metadata, Viewport } from "next";
import { Besley, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The headline face. globals.css sets its size by x-height, which brings Georgia
// to the same size while this loads, so Next's own adjusted fallback stays off.
const headline = Besley({
  variable: "--font-headline",
  subsets: ["latin"],
  style: ["normal", "italic"],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: "TravleBuddy", template: "%s · TravleBuddy" },
  description:
    "A travel planner that asks a few questions, remembers what you have booked and builds your days around it.",
  // No metadataBase: on Vercel, Next takes the deployment's own URL for the preview image.
  openGraph: { type: "website", siteName: "TravleBuddy" },
};

export const viewport: Viewport = { themeColor: "#f4eee3" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${headline.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
