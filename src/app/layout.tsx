import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.APP_NAME || "HRIS & Payroll",
  description: "Aplikasi HRIS, Payroll, dan Billing untuk Perusahaan Outsourcing",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased min-h-dvh overflow-x-hidden">{children}</body>
    </html>
  );
}
