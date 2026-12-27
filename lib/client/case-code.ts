import type { CaseStudy } from "../case-studies";

const minutes = (seconds: number) => {
  const n = Math.ceil(seconds / 60);
  return n === 1 ? "a minute" : `${n} minutes`;
};

/** The server decides; nothing here knows the code. */
export async function tryCode(code: string): Promise<{ study: CaseStudy } | { problem: string }> {
  try {
    const response = await fetch("/api/case", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    // The host's firewall can answer 429 itself, and not in JSON.
    const body = await response.json().catch(() => ({}));
    if (response.ok && body.slides) return { study: body };
    if (response.status === 429) return { problem: `Too many tries. Wait ${minutes(body.wait || 600)}` };
    if (response.status >= 500) return { problem: "Can't open this right now" };
    if (body.left === 0) return { problem: "Wrong code. No tries left for now" };
    return { problem: body.left <= 2 ? `Wrong code. ${body.left} left` : "Wrong code. Try again" };
  } catch {
    return { problem: "No connection. Try again" };
  }
}
