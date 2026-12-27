// Everything the site plays leaves through one output, so one switch silences it
// all. Anything new that makes sound should connect to soundOutput() too.

const SAVED = "sound";
const FADE = 0.03; // seconds, as a time constant: quick, but without a click

let context: AudioContext | undefined;
let output: GainNode | undefined;
let on: boolean | undefined;
const listeners = new Set<() => void>();

/** Whether the visitor wants sound. Remembered between visits; on to begin with. */
export function soundOn() {
  if (on === undefined) {
    try {
      on = localStorage.getItem(SAVED) !== "off";
    } catch {
      on = true; // storage can be blocked; the switch still works for this visit
    }
  }
  return on;
}

function apply(next: boolean) {
  on = next;
  if (context && output) {
    output.gain.cancelScheduledValues(context.currentTime);
    output.gain.setTargetAtTime(next ? 1 : 0, context.currentTime, FADE);
  }
  listeners.forEach((listener) => listener());
}

export function setSound(next: boolean) {
  try {
    localStorage.setItem(SAVED, next ? "on" : "off");
  } catch {}
  apply(next);
}

const otherTab = (event: StorageEvent) => {
  if (event.key === SAVED) apply(event.newValue !== "off");
};
export function onSoundChange(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", otherTab);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", otherTab);
  };
}

/** The shared context and the node to connect to. Browsers keep it silent until a click. */
export function soundOutput() {
  if (!context || !output) {
    context = new AudioContext({ latencyHint: "interactive" });
    output = context.createGain();
    output.gain.value = soundOn() ? 1 : 0;
    output.connect(context.destination);
  }
  return { context, output };
}
