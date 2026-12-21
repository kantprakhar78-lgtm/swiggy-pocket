import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const TITLE = "Swiggy Hostel Drop: Order together, pay less.";
const DESCRIPTION =
  "Gate Drops, an AI smart cart and Gang Pass for hostel students, built on Swiggy's Food and Instamart MCP servers. Student prototype, not an official Swiggy app.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Swiggy Hostel Drop",
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Swiggy Hostel Drop", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
