import "server-only";

import { createDecipheriv, createHmac, hkdfSync, scrypt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CaseStudy } from "../case-studies";

// The private case study. Its slides and even their titles are kept encrypted in
// private/case, and leave the server only for someone who has entered the code. The
// code is known here only as a hash. See scripts/case-lock.mjs.

export const COOKIE = "case";
export const COOKIE_PATH = "/api/case";
export const OPEN_FOR = 12 * 60 * 60; // seconds

const TRIES = 5; // wrong codes one visitor gets…
const TRIES_WINDOW = 10 * 60_000; // …in this long
const TRIES_ALL = 100; // and everyone together, so changing address does not help
const TRIES_ALL_WINDOW = 60 * 60_000;

/** Without its settings the case study simply stays shut. */
const settings = () => {
  const { CASE_SECRET: secret, CASE_CODE_HASH: hash } = process.env;
  if (!/^[0-9a-f]{64}$/.test(secret ?? "") || !/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(hash ?? "")) return null;
  return { secret: Buffer.from(secret!, "hex"), hash: hash! };
};
const key = (secret: Buffer, use: string) => Buffer.from(hkdfSync("sha256", secret, "", use, 32));

export const isSet = () => settings() !== null;

export async function isCode(code: string) {
  const set = settings();
  if (!set) return false;
  const [salt, hash] = set.hash.split(":").map((part) => Buffer.from(part, "hex"));
  const given = await new Promise<Buffer>((resolve, reject) =>
    scrypt(code, salt, 32, { N: 2 ** 15, maxmem: 2 ** 26 }, (error, result) => (error ? reject(error) : resolve(result))),
  );
  return timingSafeEqual(given, hash);
}

/** Signed with the code's hash too, so a new code closes every open door. */
const sign = (until: string) => {
  const set = settings()!;
  return createHmac("sha256", key(set.secret, "cookie")).update(`${until}.${set.hash}`).digest();
};

export const pass = () => {
  const until = String(Math.floor(Date.now() / 1000) + OPEN_FOR);
  return `${until}.${sign(until).toString("hex")}`;
};

export function mayRead(cookie: string | undefined) {
  const [, until, signature] = cookie?.match(/^(\d{10})\.([0-9a-f]{64})$/) ?? [];
  if (!until || !isSet() || Number(until) < Date.now() / 1000) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), sign(until));
}

/** Null when there is no such file. */
export async function open(file: string) {
  try {
    const sealed = await readFile(path.join(process.cwd(), "private", "case", `${file}.enc`));
    const decipher = createDecipheriv("aes-256-gcm", key(settings()!.secret, "files"), sealed.subarray(0, 12));
    decipher.setAAD(Buffer.from(file));
    decipher.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}

export async function study(): Promise<CaseStudy | null> {
  const text = await open("study.json");
  if (!text) return null;
  const { name, titles } = JSON.parse(text.toString("utf8")) as { name: string; titles: string[] };
  return {
    id: "private",
    name,
    slides: titles.map((title, i) => {
      const file = `${COOKIE_PATH}/${i + 1}`;
      return {
        src: `${file}-1440`,
        srcSet: `${file}-1440 1440w, ${file}-2880 2880w`,
        alt: `${name}, slide ${i + 1} of ${titles.length}: ${title}`,
      };
    }),
  };
}

// Six digits are only a million guesses: the limits below are what makes them safe.
type Tally = { count: number; until: number };
const store = globalThis as typeof globalThis & { caseTries?: Map<string, Tally> };
const tries = (store.caseTries ??= new Map());

const tally = (who: string, window: number) => {
  const now = Date.now();
  let entry = tries.get(who);
  if (!entry || entry.until < now) {
    entry = { count: 0, until: now + window };
    tries.set(who, entry);
  }
  return entry;
};

/**
 * Counts the try before the code is looked at, so many at once cannot slip through.
 * Returns the seconds to wait, or what is left once this one turns out wrong.
 */
export function take(visitor: string) {
  if (tries.size > 5000) for (const [who, entry] of tries) if (entry.until < Date.now()) tries.delete(who);
  const mine = tally(`visitor ${visitor}`, TRIES_WINDOW);
  const all = tally("everyone", TRIES_ALL_WINDOW);
  const full = mine.count >= TRIES ? mine : all.count >= TRIES_ALL ? all : null;
  if (full) return { wait: Math.ceil((full.until - Date.now()) / 1000), left: 0 };
  mine.count++;
  all.count++;
  return {
    wait: 0,
    left: TRIES - mine.count,
    /** It was right: it does not count. */
    giveBack() {
      tries.delete(`visitor ${visitor}`);
      all.count--;
    },
  };
}
