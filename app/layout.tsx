import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import ClickSound from "@/components/ClickSound";
import Contained from "@/components/Contained";
import Curtain from "@/components/Curtain";
import Loader from "@/components/Loader";
import SoundSwitch from "@/components/SoundSwitch";
import TabTitle from "@/components/TabTitle";
import { links } from "@/lib/links";
import { SITE_URL } from "@/lib/site";
import "./globals.css";
import "./phone.css";
import "./booking.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Rachit | Creative, Design, Engineering",
  description: "Portfolio of Rachit Thakur, design engineer: products, case studies, interfaces and experiments.",
  authors: [{ name: "Rachit Thakur", url: SITE_URL }],
  alternates: { canonical: "./" }, // each page is its own
  openGraph: { type: "website", siteName: "Rachit Thakur", url: "./", locale: "en_US" },
  twitter: { card: "summary_large_image", creator: "@RachitThakur146" },
};

export const viewport: Viewport = { themeColor: "#0f0f0f" };

/** For search engines: who this is, and which accounts are the same person. */
const PERSON = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Rachit Thakur",
  jobTitle: "Design Engineer",
  url: SITE_URL,
  sameAs: [links.linkedin, links.x, links.instagram, "https://github.com/Rachit315"],
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <noscript>
          <style>{".loader { display: none !important; } .collage > * { animation: none !important; } .collage::after { display: none !important; }"}</style>
        </noscript>
        <Loader />
        {children}
        <Contained>
          <Curtain />
        </Contained>
        <Contained>
          <ClickSound />
          <SoundSwitch />
        </Contained>
        <Contained>
          <TabTitle />
        </Contained>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: PERSON }} />
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
