import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Friends Transcript Search",
  description:
    "Search every line from all 236 episodes of Friends. Find quotes, watch clips, explore analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
