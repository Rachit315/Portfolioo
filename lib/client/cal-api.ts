// Cal.com's public booking API (https://cal.com/docs/api-reference/v2). It needs no key:
// it can only do what a visitor to the public booking page can.
const API = "https://api.cal.com/v2";

export type Place = { id: string; name: string };
export type Meeting = { title: string; minutes: number; places: Place[] };
/** Free start times, by the visitor's own calendar day ("2026-12-28"). */
export type Slots = Record<string, string[]>;
export type Guest = { name: string; email: string; notes: string; place?: string };

const PLACES: Record<string, string> = { "cal-video": "Cal Video", "google-meet": "Google Meet", zoom: "Zoom" };

export class CalError extends Error {
  /** `unknown`: no answer came back, so the booking may or may not exist. */
  constructor(message: string, readonly kind: "refused" | "unknown") {
    super(message);
  }
}

async function call<T>(path: string, version: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { "cal-api-version": version, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(body ? 30000 : 12000),
    });
  } catch {
    throw new CalError("No connection to Cal.com", "unknown");
  }
  const answer = await response.json().catch(() => null);
  if (response.ok && answer?.status === "success") return answer.data as T;
  throw new CalError(answer?.error?.message ?? "Cal.com did not answer", response.status >= 500 ? "unknown" : "refused");
}

/** "https://cal.com/name/event" → who and what to book. */
const parts = (url: string) => {
  const [username, eventTypeSlug] = new URL(url).pathname.slice(1).split("/");
  return { username, eventTypeSlug };
};

export async function getMeeting(url: string): Promise<Meeting> {
  const { username, eventTypeSlug } = parts(url);
  type Type = { title: string; lengthInMinutes: number; locations?: { type: string; integration?: string }[] };
  const [type] = await call<Type[]>(
    `/event-types?${new URLSearchParams({ username, eventSlug: eventTypeSlug })}`,
    "2024-06-14",
  );
  if (!type) throw new CalError("This meeting no longer exists", "refused");
  const places = (type.locations ?? []).flatMap(({ type, integration = "" }) =>
    type === "integration" && PLACES[integration] ? [{ id: integration, name: PLACES[integration] }] : [],
  );
  return { title: type.title, minutes: type.lengthInMinutes, places };
}

export async function getSlots(url: string, start: string, end: string, timeZone: string): Promise<Slots> {
  const query = new URLSearchParams({ ...parts(url), start, end, timeZone });
  const days = await call<Record<string, { start: string }[]>>(`/slots?${query}`, "2024-09-04");
  return Object.fromEntries(Object.entries(days).map(([day, times]) => [day, times.map((time) => time.start)]));
}

export async function book(url: string, start: string, timeZone: string, guest: Guest) {
  await call("/bookings", "2024-08-13", {
    ...parts(url),
    start: new Date(start).toISOString(),
    attendee: { name: guest.name, email: guest.email, timeZone, language: "en" },
    ...(guest.place ? { location: { type: "integration", integration: guest.place } } : {}),
    ...(guest.notes ? { bookingFieldsResponses: { notes: guest.notes } } : {}),
  });
}
