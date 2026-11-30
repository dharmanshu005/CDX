import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { TopNav } from "@/components/TopNav";

export const metadata: Metadata = {
  title: "SignalDesk — AI Crypto Intelligence",
  description:
    "Live crypto market monitoring, technical analysis, and AI predictions. No exchange trading.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0b0f14",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="overflow-x-hidden">
        <AuthProvider>
          <TopNav />
          <main className="mx-auto w-full max-w-[1600px] min-w-0 px-3 py-3 sm:px-4 sm:py-4">
            {children}
          </main>
          <footer className="mx-auto max-w-[1600px] px-3 pb-6 text-center text-[11px] leading-relaxed text-[var(--muted)] sm:px-4 sm:text-xs">
            SignalDesk provides market analysis and AI signals only. Not an
            exchange. Not financial advice. Trade on external platforms at your
            own risk.
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
