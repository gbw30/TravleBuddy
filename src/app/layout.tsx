import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Headline face of the prototype. The optical-size axis keeps it fine at large sizes.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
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
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
