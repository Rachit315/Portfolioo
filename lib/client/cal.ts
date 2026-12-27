// Cal.com's embed, loaded only once a visitor shows interest in booking.
const SCRIPT = "https://app.cal.com/embed/embed.js";

type Call = (...args: unknown[]) => void;
type Queue = Call & { q: unknown[]; ns: Record<string, unknown>; loaded: boolean };

declare global {
  interface Window {
    Cal?: Queue;
  }
}

/** The embed's own command queue: anything asked of it early runs once it arrives. */
function cal(...args: unknown[]) {
  window.Cal ??= Object.assign((...call: unknown[]) => void window.Cal!.q.push(call), {
    q: [] as unknown[],
    ns: {},
    loaded: true,
  });
  window.Cal(...args);
}

let script: Promise<void> | undefined;
const load = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    cal("init", { origin: "https://cal.com" });
    const tag = document.createElement("script");
    tag.src = SCRIPT;
    tag.onload = () => resolve();
    tag.onerror = () => {
      script = undefined; // offline or blocked: the next visit may try again
      tag.remove();
      delete window.Cal;
      reject(new Error("Cal.com could not be loaded"));
    };
    document.head.append(tag);
  }));

/** Puts a booking page in `element`. `url` is the public link, https://cal.com/name/event. */
export function embedCalendar(element: HTMLElement, url: string, on: { ready: () => void; failed: () => void }) {
  let live = true;
  const ready = () => live && on.ready();
  const failed = () => live && on.failed();
  load().then(() => {
    if (!live) return;
    cal("on", { action: "linkReady", callback: ready });
    cal("on", { action: "linkFailed", callback: failed });
    cal("inline", {
      elementOrSelector: element,
      calLink: new URL(url).pathname.slice(1),
      config: { theme: "dark", layout: "month_view" },
    });
    cal("ui", {
      theme: "dark",
      layout: "month_view",
      cssVarsPerTheme: { dark: { "cal-brand": "#ffffff", "cal-bg": "#0f0f0f", "cal-bg-emphasis": "#2e2e2e" } },
    });
  }, failed);
  return () => {
    live = false;
    if (!window.Cal) return;
    cal("off", { action: "linkReady", callback: ready });
    cal("off", { action: "linkFailed", callback: failed });
  };
}
