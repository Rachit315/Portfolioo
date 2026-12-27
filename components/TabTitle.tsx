"use client";

import { useEffect } from "react";

const AWAY = "Bored of me?";

/** Off to another tab? This one says something about it, until they are back. */
export default function TabTitle() {
  useEffect(() => {
    let title = "";
    const back = () => {
      // If the page changed its own title meanwhile, that one stays.
      if (title && document.title === AWAY) document.title = title;
      title = "";
    };
    const change = () => {
      if (!document.hidden) return back();
      if (document.title === AWAY) return;
      title = document.title;
      document.title = AWAY;
    };
    document.addEventListener("visibilitychange", change);
    window.addEventListener("pagehide", back); // history and bookmarks keep the real name
    return () => {
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("pagehide", back);
      back();
    };
  }, []);
  return null;
}
