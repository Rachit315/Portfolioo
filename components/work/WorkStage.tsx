"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ChromeText from "@/components/ChromeText";
import ProgressiveBlur from "@/components/ProgressiveBlur";
import { ProductVideo } from "@/components/ProductsTile";
import { curtainArrived, travel } from "@/lib/client/curtain";
import { prefersReducedMotion } from "@/lib/client/motion";
import { PRODUCTS } from "@/lib/products";
import { SECTIONS, type Section, type Slug } from "@/lib/work";
import CardRail from "./CardRail";
import CaseRail from "./CaseRail";
import DesignRows from "./DesignRows";
import Scene from "./Scenes";

const MORPH_MS = 560; // matches --morph in work.css

/** Heading size as a share of its panel's width and height, from the design. */
const TITLE_FIT: Record<Slug, [number, number]> = {
  builds: [0.1825, 0.34],
  "case-studies": [0.146, 0.235],
  designs: [0.1825, 0.294],
};

/**
 * The hub and its three pages are one scene that never unmounts. Opening a panel
 * grows a black sheet from the panel's box and carries its title up to the
 * heading. Both are plain transforms on elements that already exist, so nothing
 * is rebuilt mid-flight and either direction can interrupt the other.
 */
export default function WorkStage() {
  const router = useRouter();
  const route = usePathname().split("/")[2] as Slug | undefined;
  const [open, setOpen] = useState<Slug | undefined>(route);
  const [content, setContent] = useState<Slug | undefined>(route); // outlives `open` while fading
  const [standby, setStandby] = useState(false);
  const drawn = content ?? (standby ? "designs" : undefined);
  const [covered, setCovered] = useState(Boolean(route)); // sheet fully over the panels
  const [atEnd, setAtEnd] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Clicks set `open` straight away; this follows the browser's back and forward.
  useEffect(() => setOpen(route), [route]);

  useEffect(() => {
    if (open) {
      setContent(open);
      const timer = setTimeout(() => setCovered(true), MORPH_MS);
      return () => clearTimeout(timer);
    }
    setCovered(false);
    const timer = setTimeout(() => {
      setContent(undefined); // once the panels are still again
      contentRef.current?.scrollTo(0, 0);
    }, MORPH_MS + 60);
    return () => clearTimeout(timer);
  }, [open]);

  // Designs is taller than the screen. The title lives outside the scrolling
  // page, so it is tied to the scroll position (in CSS where that exists).
  useLayoutEffect(() => {
    if (open !== "designs" || content !== "designs") return;
    const page = contentRef.current!;
    const title = stageRef.current!.querySelector<HTMLElement>(".title-designs")!;
    const native = CSS.supports("animation-timeline: --page");
    const follow = () => {
      const range = page.scrollHeight - page.clientHeight;
      setAtEnd(page.scrollTop > range - 40);
      if (native) title.style.setProperty("--page-range", `${range}px`);
      else title.style.translate = `0 ${-page.scrollTop}px`;
    };
    follow();
    page.addEventListener("scroll", follow, { passive: true });
    const observer = new ResizeObserver(follow);
    for (const child of [page, ...page.children]) observer.observe(child);
    return () => {
      page.removeEventListener("scroll", follow);
      observer.disconnect();
      title.style.translate = "";
      // Leaving from further down: travel from there instead of jumping back first.
      if (page.scrollTop > 0 && !prefersReducedMotion()) {
        title.animate([{ translate: `0 ${-page.scrollTop}px` }, { translate: "0 0" }], {
          duration: MORPH_MS,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        });
      }
    };
  }, [open, content]);

  // Designs is the heaviest page. Once the hub has settled it is kept drawn behind
  // it, all but invisibly, so opening it (or any page) has nothing left to prepare.
  useEffect(() => {
    const timer = setTimeout(() => setStandby(true), 1600);
    return () => clearTimeout(timer);
  }, []);

  // Measure once per size: every element gets a "hub" and an "open" transform.
  useLayoutEffect(() => {
    const stage = stageRef.current!;
    const measure = () => {
      const width = stage.clientWidth;
      const heading = stage.querySelector<HTMLElement>(".heading-spot")!;
      const headingSize = parseFloat(getComputedStyle(heading).fontSize);
      stage.dataset.still = "true"; // a resize must not animate
      for (const { slug } of SECTIONS) {
        const panel = stage.querySelector<HTMLElement>(`.panel-${slug}`)!;
        const sheet = stage.querySelector<HTMLElement>(`.sheet-${slug}`)!;
        const title = stage.querySelector<HTMLElement>(`.title-${slug}`)!;
        const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = panel;
        sheet.style.setProperty("--hub", `translate(${x}px, ${y}px) scale(${w / width}, ${h / sheet.offsetHeight})`);

        const [byWidth, byHeight] = TITLE_FIT[slug];
        const size = Math.min(w * byWidth, h * byHeight);
        title.style.fontSize = `${size}px`;
        const left = x + (w - title.offsetWidth) / 2;
        const top = y + (h - title.offsetHeight) / 2;
        title.style.setProperty("--hub", `translate(${left}px, ${top}px)`);
        // The heading's own size, unless a long title would not fit a narrow page.
        const { offsetLeft: inset, offsetTop: baseline } = heading;
        const scale = Math.min(headingSize / size, (width - 2 * inset) / title.offsetWidth);
        const drop = headingSize - size * scale; // stay close to the intro below
        title.style.setProperty("--open", `translate(${inset}px, ${baseline + drop}px) scale(${scale})`);
      }
      stage.dataset.ready = "true";
      requestAnimationFrame(() => requestAnimationFrame(() => delete stage.dataset.still));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    document.fonts.load('600 100px "Britti Sans"', "Builds").then(measure, () => {});

    // Two frames on screen, then the curtain may lift.
    requestAnimationFrame(() => requestAnimationFrame(() => curtainArrived("fade")));
    return () => observer.disconnect();
  }, []);

  const park = () => {
    stageRef.current!.dataset.parked = "true";
    const release = () => delete stageRef.current?.dataset.parked;
    window.addEventListener("pointermove", release, { once: true });
  };

  const plain = (event: React.MouseEvent) =>
    !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

  return (
    <>
      {open ? (
        <Link key="work" className="work-back" href="/work" onClick={(e) => plain(e) && setOpen(undefined)}>
          <span className="arrow">→</span>Work
        </Link>
      ) : (
        <Link
          key="home"
          className="work-back"
          href="/"
          onClick={(event) => {
            if (!plain(event)) return;
            event.preventDefault();
            void travel(() => router.push("/"), null);
          }}
        >
          <span className="arrow">→</span>Home
        </Link>
      )}

      <div ref={stageRef} className="stage" data-open={open ? "true" : undefined}>
        <nav className="panels" aria-label="Work" inert={Boolean(open)}>
          {SECTIONS.map(({ slug, title }) => (
            <Link
              key={slug}
              href={`/work/${slug}`}
              className={`panel panel-${slug}`}
              data-hover={open === slug ? "true" : undefined}
              onClick={(e) => {
                if (!plain(e)) return;
                if ((e.nativeEvent as PointerEvent).pointerType === "mouse") park();
                setOpen(slug);
              }}
              aria-label={title}
            >
              <Scene slug={slug} running={!covered} />
              <span className="panel-shade" />
            </Link>
          ))}
        </nav>

        {SECTIONS.map(({ slug }) => (
          <span key={slug} className={`sheet sheet-${slug}`} data-open={open === slug ? "true" : undefined} />
        ))}

        <div
          ref={contentRef}
          className="content"
          data-open={open ? "true" : undefined}
          data-tall={drawn === "designs" ? "true" : undefined}
          inert={!open}
        >
          {/* Holds the heading's place; the title itself travels here. */}
          <div className="heading-spot" aria-hidden />
          {drawn && <SheetContent key={drawn} section={SECTIONS.find((s) => s.slug === drawn)!} />}
        </div>

        <ProgressiveBlur shown={open === "designs" && !atEnd} />

        <div className="titles" aria-hidden>
          {SECTIONS.map(({ slug, title }) => (
            <span key={slug} className={`title title-${slug}`} data-open={open === slug ? "true" : undefined}>
              <ChromeText>{title}</ChromeText>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

function SheetContent({ section }: { section: Section }) {
  if (section.slug === "designs") return <DesignRows />;
  return (
    <>
      <p className="content-intro">{section.intro}</p>
      {section.slug === "case-studies" ? (
        <CaseRail label={section.title} />
      ) : (
        <CardRail label={section.title} cloth>
          {PRODUCTS.map((product) => (
            <div key={product.id} className="card">
              <ProductVideo {...product} square />
            </div>
          ))}
        </CardRail>
      )}
    </>
  );
}
