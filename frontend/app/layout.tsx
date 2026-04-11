import { Inter } from "next/font/google";

import AppProviders from "../components/AppProviders";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

/**
 * Root layout — Clerk provider, ambient background, Inter font, and global error toast.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${inter.className}`}>
      <body className="relative min-h-screen bg-void antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
