import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "ReonSight · Site Visit Copilot",
  description: "Photos and conversation in, a filled Reonic checklist out, with evidence for every answer and an install-day forecast.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
