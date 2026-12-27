// The loading screen's side of the page: what has loaded so far, and when it is over.
// The screen itself starts before React does (components/Loader.tsx).

declare global {
  interface Window {
    __loader?: {
      goal: (percent: number) => void;
      leaving: Promise<void>;
      gone: Promise<void>;
    };
  }
}

/** How much of the wait each part is worth. */
const WORTH = { page: 22, fonts: 6, pictures: 22, tiles: 20, name: 30 };
const loaded: Partial<Record<keyof typeof WORTH, number>> = {};

/** Reports a part as loaded, or `share` of it. */
export function partLoaded(part: keyof typeof WORTH, share = 1) {
  loaded[part] = Math.max(loaded[part] ?? 0, share);
  let sum = 0;
  for (const [name, worth] of Object.entries(WORTH)) sum += worth * (loaded[name as keyof typeof WORTH] ?? 0);
  window.__loader?.goal(Math.min(100, Math.round(sum)));
}

/** Resolves as the loading screen starts to clear. At once if there is none. */
export const loaderLeaving = () => window.__loader?.leaving ?? Promise.resolve();
export const loaderGone = () => window.__loader?.gone;
