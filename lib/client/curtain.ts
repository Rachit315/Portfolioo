// Turns "View more" into the Work page and back. A black sheet the size of the
// button grows to fill the screen, and on the way home shrinks into it again. It
// lives in the root layout, so it outlasts the page being swapped beneath it.

import { whenSmooth } from "./motion";
import { isPhone } from "./phone";

type Ending = Element | "fade";

const EASE_GROW = "cubic-bezier(0.77, 0, 0.175, 1)";
const EASE_SHRINK = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const GROW_MS = 560;
const SHRINK_MS = 680;
const FULL = "translate(0px, 0px) scale(1, 1)";

let sheet: HTMLElement | null = null;
let label: HTMLElement | null = null;
let busy = false;
let returning = false;
let door = ".more-band";
let arrive: ((ending: Ending) => void) | null = null;
let settle: (() => void) | null = null;

export const registerCurtain = (element: HTMLElement | null) => {
  sheet = element;
};
export const registerLabel = (element: HTMLElement | null) => {
  label = element;
};

/** True while Home is being shown again after Work, when its intro is skipped. */
export const isReturning = () => returning;

/** Brings the tile the visitor left through back into view, on phones, where Home scrolls. */
export const showDoor = () =>
  isPhone() &&
  document.querySelector(door)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });

/** Only transform and opacity change, so a full-screen sheet costs nothing to move. */
const boxOf = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return `translate(${left}px, ${top}px) scale(${width / window.innerWidth}, ${height / window.innerHeight})`;
};

async function play(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const animation = element.animate(frames, { fill: "both", ...options });
  await animation.finished.catch(() => {});
  Object.assign(element.style, frames.at(-1));
  animation.cancel();
}

/** Lays a copy of the button's words exactly over them, above the sheet. */
function copyWords(button: Element) {
  if (!label) return;
  const { left, top, width, height } = button.getBoundingClientRect();
  const { font, letterSpacing } = getComputedStyle(button);
  Object.assign(label.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    font,
    letterSpacing,
  });
  label.replaceChildren(button.firstElementChild!.cloneNode(true));
  label.dataset.line = String(button.matches(":hover"));
}

/** The new page calls this once it has something to show. */
export function curtainArrived(ending: Ending) {
  arrive?.(ending);
  arrive = null;
}

/** Home calls this when its name is live, a moment after it has mounted. */
export function homeReady() {
  settle?.();
  settle = null;
}

/** For another way home: skips the intro, and resolves once the name is live. */
export function expectHome() {
  door = ".sky";
  returning = true;
  return new Promise<void>((resolve) => (settle = resolve));
}
export const homeSettled = () => {
  returning = false;
};

const within = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Going home: the Work page itself shrinks into the button. A picture of it holds
 * the screen while Home mounts and comes alive underneath, and only then moves,
 * so the motion never competes with the page being built.
 */
async function shrinkHome(go: () => void) {
  const page = document.querySelector<HTMLElement>(".work")!;
  page.style.viewTransitionName = "work-page";
  const alive = new Promise<void>((resolve) => (settle = resolve));
  let button: HTMLElement | null = null;

  const transition = document.startViewTransition(async () => {
    const landed = new Promise<Ending>((resolve) => (arrive = resolve));
    go();
    const ending = await Promise.race([landed, within(2500)]);
    if (ending instanceof HTMLElement) {
      button = ending;
      button.style.viewTransitionName = "work-page";
    }
  });
  try {
    await transition.ready;
    const moves = document.getAnimations().filter((animation) => {
      const effect = animation.effect;
      return effect instanceof KeyframeEffect && effect.pseudoElement?.startsWith("::view-transition");
    });
    moves.forEach((move) => move.pause());
    await Promise.race([alive, within(900)]);
    await new Promise<void>((resolve) => whenSmooth(resolve, 450));
    moves.forEach((move) => move.play());
  } catch {
    // Skipped by the browser: Home is simply shown.
  }
  await transition.finished.catch(() => {});
  if (button) (button as HTMLElement).style.viewTransitionName = "";
}

/** `button` when leaving Home; without one, the page folds away towards Home. */
export async function travel(go: () => void, button: Element | null) {
  if (busy) return;
  if (!sheet || !label || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  busy = true;
  returning = !button;
  door = ".more-band";
  if (!button && "startViewTransition" in document) {
    await shrinkHome(go);
    returning = false;
    busy = false;
    return;
  }
  const root = document.documentElement;
  sheet.style.visibility = "visible";

  if (button) {
    copyWords(button);
    label.style.visibility = "visible";
    sheet.style.opacity = "1";
    void play(label, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease" });
    await play(sheet, [{ transform: boxOf(button) }, { transform: FULL }], { duration: GROW_MS, easing: EASE_GROW });
  } else {
    root.dataset.curtain = "folding"; // the panels sink back as the black closes over them
    sheet.style.transform = FULL;
    await play(sheet, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease" });
  }

  const landed = new Promise<Ending>((resolve) => {
    arrive = resolve;
    setTimeout(() => resolve("fade"), 3000); // never strand anyone behind it
  });
  go();
  const ending = await landed;

  if (ending === "fade") {
    await play(sheet, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: EASE_OUT });
  } else {
    copyWords(ending);
    label.style.visibility = "visible";
    await Promise.all([
      play(sheet, [{ transform: FULL }, { transform: boxOf(ending) }], { duration: SHRINK_MS, easing: EASE_SHRINK }),
      // The words surface as the sheet closes in on them.
      play(label, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 240, easing: "ease" }),
    ]);
  }
  sheet.style.visibility = "hidden";
  label.style.visibility = "hidden";
  delete root.dataset.curtain;
  returning = false;
  busy = false;
}
