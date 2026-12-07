import type { Metadata } from "next";
import type { ReactNode } from "react";
// @ts-expect-error Next.js handles this stylesheet import.
import "./globals.css";

export const metadata: Metadata = {
  title: "Triple Jump Tracker Workbench",
  description: "Triple jump take-off image analysis and review workbench.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
