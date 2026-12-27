import { useCallback, useRef, useState } from "react";
import type { CaseStudy } from "@/lib/case-studies";
import { tryCode } from "@/lib/client/case-code";
import type { PixelLock } from "@/lib/client/pixel-lock";

const REFUSE_MS = 700; // the wrong digits stay, in red, then go

/** Six digits typed into a pixel lock, sent off as soon as the last one is in. */
export function useCode(lock: React.RefObject<PixelLock | null>, onOpened: (study: CaseStudy) => void) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const [accepted, setAccepted] = useState(false);
  const busy = useRef(false);
  const refused = useRef<ReturnType<typeof setTimeout> | null>(null);

  const type = useCallback(
    async (text: string) => {
      if (refused.current) {
        // Already typing the next one while the wrong one shakes: start with it.
        clearTimeout(refused.current);
        refused.current = null;
        text = text.replace(/\D/g, "").slice(6);
      }
      if (busy.current) return;
      const next = text.replace(/\D/g, "").slice(0, 6);
      setCode(next);
      lock.current?.type(next);
      if (next) setProblem("");
      if (next.length < 6) return;
      busy.current = true;
      lock.current?.busy(true);
      const result = await tryCode(next);
      if ("study" in result) {
        setAccepted(true);
        await lock.current?.accept();
        return onOpened(result.study);
      }
      setProblem(result.problem);
      lock.current?.refuse();
      navigator.vibrate?.([30, 50, 30]);
      busy.current = false;
      refused.current = setTimeout(() => {
        refused.current = null;
        setCode("");
        lock.current?.type("");
      }, REFUSE_MS);
    },
    [lock, onOpened],
  );

  const reset = useCallback(() => {
    if (busy.current) return;
    setCode("");
    setProblem("");
  }, []);

  return { code, problem, accepted, type, reset, busy };
}
