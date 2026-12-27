"use client";

import { useEffect, useId, useRef } from "react";
import ViewMoreLink from "./ViewMoreLink";
import { links } from "@/lib/links";
import { PRODUCTS, type Product } from "@/lib/products";
import { onScreen, onTileReveal, prefersReducedMotion } from "@/lib/client/motion";

export function ProductVideo({ id, name, kind, about, href, square = false }: Product & { square?: boolean }) {
  const file = `/videos/${id}${square ? "-square" : ""}`;
  const aboutId = useId();
  const linkRef = useRef<HTMLAnchorElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const link = linkRef.current!;
    const video = videoRef.current!;
    // With reduced motion the poster stands in; the link still works.
    if (prefersReducedMotion()) return;
    let revealed = false;
    let near = true;
    const play = () => {
      if (revealed && near) video.play().catch(() => {}); // a refused autoplay leaves the poster
    };
    // The tile lands showing the posters; decoding starts once it is still.
    let startTimer: ReturnType<typeof setTimeout>;
    const cancelReveal = onTileReveal(link, () => {
      startTimer = setTimeout(() => {
        revealed = true;
        if (!link.matches(":hover, :focus-visible")) play();
      }, 850);
    });

    // On phones a recording may be a long way off the screen.
    const offScreen = onScreen(link, (now) => {
      near = now;
      if (!now) video.pause();
      else if (!link.matches(":hover, :focus-visible")) play();
    });
    const enter = (event: PointerEvent) => event.pointerType === "mouse" && video.pause();
    const leave = (event: PointerEvent) => event.pointerType === "mouse" && play();
    const focus = () => link.matches(":focus-visible") && video.pause();
    // Coming back from the product's tab should not leave it frozen.
    const visible = () => !document.hidden && !link.matches(":hover, :focus-visible") && play();

    link.addEventListener("pointerenter", enter);
    link.addEventListener("pointerleave", leave);
    link.addEventListener("focus", focus);
    link.addEventListener("blur", play);
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelReveal();
      offScreen();
      clearTimeout(startTimer);
      video.pause();
      link.removeEventListener("pointerenter", enter);
      link.removeEventListener("pointerleave", leave);
      link.removeEventListener("focus", focus);
      link.removeEventListener("blur", play);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  return (
    <a
      ref={linkRef}
      className="product"
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={`Open ${name} in a new tab`}
      aria-describedby={square ? undefined : aboutId}
    >
      <video
        ref={videoRef}
        src={`${file}.mp4`}
        poster={`${file}.jpg`}
        muted
        loop
        playsInline
        preload="none" // the poster stands in until it plays, so it never holds up the page
        aria-hidden
        tabIndex={-1}
      />
      {!square && (
        // Only shown where there is room for it: the scrolling phone layout.
        <span className="product-info">
          <span className="product-name">{name}</span>
          <span className="product-kind">{kind}</span>
          <span className="product-about" id={aboutId}>
            {about}
          </span>
        </span>
      )}
      <span className="product-arrow" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 18 18 6M8 6h10v10" />
        </svg>
      </span>
    </a>
  );
}

export default function ProductsTile() {
  const [first, second] = PRODUCTS;
  return (
    <div className="tile more">
      <ProductVideo {...first} />
      <ViewMoreLink href={links.viewMore} />
      <ProductVideo {...second} />
    </div>
  );
}
