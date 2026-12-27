import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "After Hours | Admin",
  description: "After Hours Agency Command Center",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
