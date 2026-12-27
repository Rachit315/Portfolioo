import type { Metadata } from "next";
import PixelDigit from "@/components/PixelDigit";

export const metadata: Metadata = { title: "Not found | Rachit" };

export default function NotFound() {
  return (
    <main className="lost">
      <h1 aria-label="404">
        {[4, 0, 4].map((digit, i) => (
          <span key={i}>
            <PixelDigit digit={digit} />
          </span>
        ))}
      </h1>
      <p>Nothing lives here.</p>
      {/* A full load, so the site starts from its beginning. */}
      <a href="/">
        <span className="arrow">→</span>Home
      </a>
    </main>
  );
}
