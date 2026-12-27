"use client";

import { useSyncExternalStore } from "react";
import { onSoundChange, setSound, soundOn } from "@/lib/client/sound";

/** Turns every sound on the site on or off, from the corner of every page. */
export default function SoundSwitch() {
  const on = useSyncExternalStore(onSoundChange, soundOn, () => true);
  return (
    <button
      type="button"
      className="sound-switch"
      data-sound-switch
      data-on={on ? "true" : undefined}
      aria-label={on ? "Mute sounds" : "Unmute sounds"}
      title={on ? "Mute" : "Unmute"}
      onClick={() => setSound(!on)}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
        <path d="M3.5 9.4v5.2h3.4l4.8 4.1V5.3L6.9 9.4H3.5Z" fill="currentColor" strokeLinejoin="round" />
        {/* The waves draw out of the speaker, or fold back into it... */}
        <path className="sound-wave" pathLength={1} d="M15 9.2a4 4 0 0 1 0 5.6" />
        <path className="sound-wave" pathLength={1} d="M17.7 6.5a7.8 7.8 0 0 1 0 11" />
        {/* ...and a cross is struck in their place. */}
        <path className="sound-cross" pathLength={1} d="m15.4 9.4 5.2 5.2" />
        <path className="sound-cross" pathLength={1} d="m20.6 9.4-5.2 5.2" />
      </svg>
    </button>
  );
}
