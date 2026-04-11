import { Inter, Space_Grotesk } from "next/font/google";

import AppProviders from "../components/AppProviders";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-label" });

/**
 * Root layout — Clerk provider, ambient background, Inter font, and global error toast.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${inter.className}`}>
      <body className="relative min-h-screen bg-void antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
