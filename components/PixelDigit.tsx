import { DIGITS } from "@/lib/pixel-digits";

export default function PixelDigit({ digit }: { digit: number }) {
  const cells = [...DIGITS[digit]].flatMap((cell, i) => (cell === "#" ? [`M${i % 3} ${Math.floor(i / 3)}h1v1h-1z`] : []));
  return (
    <svg viewBox="0 0 3 5" shapeRendering="crispEdges" fill="currentColor" aria-hidden>
      <path d={cells.join("")} />
    </svg>
  );
}
