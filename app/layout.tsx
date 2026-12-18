import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Loading } from "@/components/ui";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Pages load their data in the browser after login, so a page change waits for that.
// Tell Next.js not to expect instant navigation here (only checked while developing).
export const instant = false;

export const metadata: Metadata = {
  title: "DropoutRadar",
  description: "Notice the students who need support, before it is too late.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        {/* The shell reads the address (which page is open), only known in the browser,
            so it waits inside <Suspense> (required with Cache Components). */}
        <Suspense fallback={<Loading />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
