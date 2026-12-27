"use client";

import { useCallback, useState } from "react";
import { CASE_STUDIES, type CaseStudy } from "@/lib/case-studies";
import CardRail from "./CardRail";
import CaseBook from "./CaseBook";
import LockedCase from "./LockedCase";

/** Unlocked until the page is reloaded, however often this row comes and goes. */
let unlocked: CaseStudy | null = null;

export default function CaseRail({ label }: { label: string }) {
  const [reading, setReading] = useState<{ study: CaseStudy; card: HTMLElement } | null>(null);
  const closed = useCallback(() => setReading(null), []);
  const read = useCallback((study: CaseStudy, card: HTMLElement) => setReading({ study, card }), []);
  const remember = useCallback((study: CaseStudy) => {
    unlocked = study;
  }, []);

  return (
    <>
      <CardRail label={label}>
        <LockedCase study={unlocked} onOpened={remember} onRead={read} />
        {CASE_STUDIES.map((study) => (
          <button
            key={study.id}
            type="button"
            className="card design design-slides"
            aria-label={`Read the ${study.name} case study`}
            aria-haspopup="dialog"
            onClick={(event) => read(study, event.currentTarget)}
          >
            <img src={study.slides[0].src} alt="" decoding="async" draggable={false} />
          </button>
        ))}
      </CardRail>
      {reading && <CaseBook {...reading} onClosed={closed} />}
    </>
  );
}
