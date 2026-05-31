import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { DATACENTER_COUNT, PROVIDER_COUNT } from "@/lib/site-stats";

const inter = Inter({
  subsets: ["latin"],
  variable: '--font-inter',
  weight: ['400', '500', '600', '700', '800', '900'],
});

export const metadata: Metadata = {
  title: "Where is my data?",
  description: `Interactive map of ${DATACENTER_COUNT} cloud and colocation datacenters across ${PROVIDER_COUNT}+ providers in the US and Europe, with latency estimation and cost comparison.`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased bg-black`}>
        {children}
      </body>
    </html>
  );
}
