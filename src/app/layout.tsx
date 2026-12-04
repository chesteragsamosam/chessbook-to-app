import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "CAISSA · Opening repertoire", template: "%s · CAISSA" },
  description: "Build, drill and check your chess opening repertoire.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {/* Each route group adds its own <main>: (site) with the header, (board) as one full screen. */}
        {children}
      </body>
    </html>
  );
}
