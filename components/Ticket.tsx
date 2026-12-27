/** One paper ticket: a printed body, and a stub that hinges at the perforation. */
const BODY =
  "M4 0H118.6A3.4 3.4 0 0 0 122 3.4V34.6A3.4 3.4 0 0 0 118.6 38H4A4 4 0 0 1 0 34V4A4 4 0 0 1 4 0Z";
// The outer edge has bites taken out, as if torn from a roll.
const STUB =
  "M122 3.4A3.4 3.4 0 0 0 125.4 0H153V3.5a2.1 2.1 0 0 0 0 4.2v3.1a2.1 2.1 0 0 0 0 4.2v1.9a2.1 2.1 0 0 0 0 4.2v1.9a2.1 2.1 0 0 0 0 4.2v3.1a2.1 2.1 0 0 0 0 4.2V38H125.4A3.4 3.4 0 0 0 122 34.6Z";

export type TicketKind = "creative" | "design" | "engineering";

/** Drawn on a 16 × 16 grid. */
const ICONS: Record<TicketKind, React.ReactNode> = {
  creative: (
    <path
      d="M8 .8C8.5 5.2 10.8 7.5 15.2 8 10.8 8.5 8.5 10.8 8 15.2 7.5 10.8 5.2 8.5.8 8 5.2 7.5 7.5 5.2 8 .8Z"
      fill="currentColor"
    />
  ),
  design: (
    <g fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2.6 11.6C3 6.6 5 4.2 8 4.2s5 2.4 5.4 7.4M2.4 4.2h11.2" />
      <path d="M6.6 2.8h2.8v2.8H6.6zM1.2 11.6H4v2.8H1.2zM12 11.6h2.8v2.8H12z" fill="currentColor" stroke="none" />
      <circle cx="1.9" cy="4.2" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.1" cy="4.2" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
  engineering: (
    <path
      d="M4.6 4 .9 8l3.7 4M11.4 4l3.7 4-3.7 4M9.5 2.2l-3 11.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
};

export default function Ticket({ kind, label }: { kind: TicketKind; label: string }) {
  const grain = `grain-${kind}`;
  return (
    <span className={`ticket ticket-${kind}`}>
      <svg viewBox="0 0 156 38" aria-hidden>
        <defs>
          <pattern id={grain} width="44" height="44" patternUnits="userSpaceOnUse">
            <image href="/assets/paper-grain.png" width="44" height="44" />
          </pattern>
          <linearGradient id={`${grain}-light`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <g>
          <path d={BODY} fill="var(--paper)" />
          <path d={BODY} fill={`url(#${grain}-light)`} />
          <path d={BODY} fill={`url(#${grain})`} />
          <path className="ticket-rule" d="M0 3.5H117.2V34.5H0" />
          <text x="32" y="25.1">{label}</text>
        </g>
        <g className="ticket-stub">
          <path d={STUB} fill="var(--paper)" />
          <path d={STUB} fill={`url(#${grain}-light)`} />
          <path d={STUB} fill={`url(#${grain})`} />
          <path className="ticket-tear" d="M122.2 5.4V33" />
          <svg className="ticket-icon" x="130" y="11.5" width="15" height="15" viewBox="0 0 16 16">
            {ICONS[kind]}
          </svg>
        </g>
      </svg>
    </span>
  );
}
