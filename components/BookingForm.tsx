"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalError, book, getMeeting, getSlots, type Meeting, type Slots } from "@/lib/client/cal-api";

const WEEKS = 5; // shown at a time, starting with this one
const PAGES = 4;
const FRESH_MS = 5 * 60 * 1000; // older times are asked for again

const key = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The days of one page of the calendar, whole weeks from Sunday. */
const daysOf = (page: number) => {
  const now = new Date();
  const first = now.getDate() - now.getDay() + page * WEEKS * 7;
  return Array.from({ length: WEEKS * 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), first + i));
};
const text = (options: Intl.DateTimeFormatOptions) => (date: Date) =>
  new Intl.DateTimeFormat("en", options).format(date);
const dayName = text({ weekday: "long", day: "numeric", month: "long" });
const shortDay = text({ weekday: "short", day: "numeric", month: "short" });
const monthName = text({ month: "long" });
const shortMonth = text({ month: "short" });
const time = (start: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(start));
const zoneName = (timeZone: string) =>
  new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "long" }).formatToParts().find((p) => p.type === "timeZoneName")!.value;
const local = (day: string) => new Date(`${day}T12:00`);

/** Booking on touch screens: pick a day, pick a time, say who you are. */
export default function BookingForm({ url, open, onClose }: { url: string; open: boolean; onClose: () => void }) {
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [meeting, setMeeting] = useState<Meeting>();
  const [page, setPage] = useState(0);
  const [slots, setSlots] = useState<Record<number, Slots>>({});
  const [picked, setPicked] = useState<string>();
  const [start, setStart] = useState<string>();
  const [step, setStep] = useState<"when" | "who" | "done">("when");
  const [back, setBack] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<CalError | null>(null);
  const [guest, setGuest] = useState({ name: "", email: "", notes: "", place: "" });
  const topRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const loadedAt = useRef(0);

  const load = useCallback(
    async (wanted: number) => {
      const days = daysOf(wanted);
      const found = await getSlots(url, key(wanted ? days[0] : new Date()), key(days.at(-1)!), timeZone);
      loadedAt.current = Date.now();
      setSlots((all) => ({ ...all, [wanted]: found }));
    },
    [url, timeZone],
  );

  useEffect(() => {
    let live = true;
    getMeeting(url).then(
      (now) => {
        if (!live) return;
        setMeeting(now);
        setGuest((g) => ({ ...g, place: g.place || now.places[0]?.id || "" }));
      },
      () => {}, // the calendar works without it; Cal.com then picks the place
    );
    return () => {
      live = false;
    };
  }, [url]);

  useEffect(() => {
    if (slots[page]) return;
    let live = true;
    load(page).catch((problem) => live && setError(problem));
    return () => {
      live = false;
    };
  }, [page, slots, load]);

  // Times go stale, and a finished booking should not greet the next visit.
  useEffect(() => {
    if (open) {
      if (loadedAt.current && Date.now() - loadedAt.current > FRESH_MS) setSlots({});
      setError((now) => (now && !loadedAt.current ? null : now));
      return;
    }
    const timer = setTimeout(() => {
      setStep((now) => {
        if (now !== "done") return now;
        setSlots({});
        setPage(0);
        setPicked(undefined);
        setStart(undefined);
        setBack(false);
        setGuest((g) => ({ ...g, notes: "" }));
        return "when";
      });
    }, 400); // once it is out of sight
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error]);

  const go = (to: typeof step, backwards = false) => {
    setBack(backwards);
    setStep(to);
    setError(null);
    topRef.current?.parentElement?.scrollTo(0, 0);
  };
  const turn = (by: number) => {
    setPage(page + by);
    setPicked(undefined);
    setError(null);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || !start) return;
    setSending(true);
    setError(null);
    try {
      await book(url, start, timeZone, { ...guest, name: guest.name.trim(), email: guest.email.trim(), notes: guest.notes.trim() });
      go("done");
    } catch (problem) {
      setError(problem as CalError);
      if ((problem as CalError).kind === "refused") load(page).catch(() => {}); // the time may just have gone
    } finally {
      setSending(false);
    }
  };

  const days = daysOf(page);
  const free = slots[page];
  // The visitor's day while it still has times, otherwise the first one that does.
  const day = picked && free?.[picked]?.length ? picked : free && Object.keys(free).sort().find((d) => free[d].length);
  const months = [...new Set([days[0], days.at(-1)!].map(monthName))].join(" – ");
  const chosen = start && `${shortDay(new Date(start))}, ${time(start)}`;
  const elsewhere = (
    <a href={url} target="_blank" rel="noopener">
      Book on Cal.com
    </a>
  );
  const type = (field: keyof typeof guest) => (event: { target: { value: string } }) =>
    setGuest((g) => ({ ...g, [field]: event.target.value }));

  return (
    <div ref={topRef} className="booking-form">
      {step === "when" && (
        <div className="booking-step" data-back={back ? "true" : undefined}>
          <h2>{meeting?.title ?? "Discuss your project"}</h2>
          <p className="booking-meta">
            {meeting?.minutes ?? 30} min video call. Times are in {zoneName(timeZone)}.
          </p>

          <div className="booking-weeks">
            <h3 aria-live="polite">{months}</h3>
            <button type="button" aria-label="Earlier weeks" disabled={page === 0} onClick={() => turn(-1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m15 5-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="Later weeks" disabled={page === PAGES - 1} onClick={() => turn(1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 5 7 7-7 7" /></svg>
            </button>
          </div>
          <div className="booking-days" data-loading={!free && !error ? "true" : undefined}>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => (
              <span key={name} aria-hidden>{name}</span>
            ))}
            {days.map((date, i) => {
              const id = key(date);
              const open = Boolean(free?.[id]?.length);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={!open}
                  data-free={open ? "true" : undefined}
                  aria-pressed={id === day}
                  aria-label={dayName(date)}
                  onClick={() => setPicked(id)}
                >
                  {(i === 0 || date.getDate() === 1) && <small>{shortMonth(date)}</small>}
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          {error ? (
            <p className="booking-error" role="alert">The free times did not load. {elsewhere}</p>
          ) : day && free?.[day] ? (
            <section className="booking-times" aria-label={`Times on ${dayName(local(day))}`}>
              <h3>{dayName(local(day))}</h3>
              <div>
                {free[day].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      setStart(slot);
                      go("who");
                    }}
                  >
                    {time(slot)}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            free && <p className="booking-none">No free times in these weeks.</p>
          )}
        </div>
      )}

      {step === "who" && (
        <form className="booking-step" onSubmit={submit}>
          <h2>Your details</h2>
          <div className="booking-chosen">
            <span>{chosen}</span>
            <button type="button" onClick={() => go("when", true)}>Change</button>
          </div>
          <label htmlFor="booking-name">Name</label>
          <input id="booking-name" type="text" required maxLength={120} autoComplete="name" enterKeyHint="next" value={guest.name} onChange={type("name")} />
          <label htmlFor="booking-email">Email</label>
          <input id="booking-email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" enterKeyHint="next" value={guest.email} onChange={type("email")} />
          {meeting && meeting.places.length > 1 && (
            <fieldset>
              <legend>Where</legend>
              <div>
                {meeting.places.map(({ id, name }) => (
                  <label key={id} className="booking-place">
                    <input type="radio" name="place" value={id} checked={guest.place === id} onChange={type("place")} />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label htmlFor="booking-notes">What would you like to talk about? (optional)</label>
          <textarea id="booking-notes" rows={3} maxLength={2000} value={guest.notes} onChange={type("notes")} />
          {error && (
            <p ref={errorRef} className="booking-error" role="alert">
              {error.kind === "refused" ? (
                /not available|already has booking/i.test(error.message) ? (
                  "Someone just took that time. Please change it and pick another."
                ) : (
                  <>That did not go through. Try another time, or use this link: {elsewhere}</>
                )
              ) : (
                "No answer from Cal.com. Your booking may have gone through, so check your email before trying again."
              )}
            </p>
          )}
          <button type="submit" className="booking-confirm" disabled={sending}>
            {sending ? "Booking" : "Confirm booking"}
          </button>
          <p className="booking-small">
            Cal.com handles the booking and receives these details.{" "}
            <a href="https://cal.com/privacy" target="_blank" rel="noopener">Privacy policy</a>
          </p>
        </form>
      )}

      {step === "done" && (
        <div className="booking-step booking-done" role="status">
          <h2>You&rsquo;re booked</h2>
          <p>{chosen}. The invite and the call link are on their way to {guest.email.trim()}.</p>
          <button type="button" className="booking-confirm" onClick={onClose}>Done</button>
        </div>
      )}
    </div>
  );
}
