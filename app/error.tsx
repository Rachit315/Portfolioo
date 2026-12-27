"use client";

import { useEffect } from "react";

/** The last resort. A full reload clears whatever state it broke in. */
export default function PageError({ error }: { error: Error }) {
  useEffect(() => {
    console.error(error);
    document.getElementById("loader")?.removeAttribute("data-on"); // never behind the loading screen
  }, [error]);
  return (
    <main className="lost">
      <p>Something broke on this page.</p>
      <button type="button" onClick={() => window.location.reload()}>
        Reload
      </button>
      <a href="/">
        <span className="arrow">→</span>Home
      </a>
    </main>
  );
}
