import type { Metadata, Viewport } from "next";
import { getNoFlashInitScript, THEME_COLOR_LIGHT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.APP_NAME || "HRIS & Payroll",
  description: "Aplikasi HRIS, Payroll, dan Billing untuk Perusahaan Outsourcing",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: THEME_COLOR_LIGHT,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-theme="software" data-mode="light" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: getNoFlashInitScript(),
          }}
        />
      </head>
      <body className="antialiased min-h-dvh overflow-x-hidden bg-[var(--surface-base)] text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
