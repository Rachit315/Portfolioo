/**
 * A soft edge at the bottom of a scrolling area: each layer blurs a little more
 * and starts a little lower, so sharp melts into soft without a visible line.
 */
export default function ProgressiveBlur({ shown }: { shown: boolean }) {
  return (
    <div className="soft-edge" data-shown={shown ? "true" : undefined} aria-hidden>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}
