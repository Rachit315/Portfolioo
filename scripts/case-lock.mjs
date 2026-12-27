// The lock on the private case study.
//   node scripts/case-lock.mjs code           asks for a new 6-digit code
//   node scripts/case-lock.mjs live           puts it on the live site, and checks it there
//   node scripts/case-lock.mjs pack <folder>  encrypts slides (1-1440.webp, …) and study.json
// Everything secret goes to .env.local, which is never committed. The code itself is
// not stored anywhere, only a slow, salted hash of it.

import { execSync, spawnSync } from "node:child_process";
import { createCipheriv, createHmac, hkdfSync, randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";

const ENV = ".env.local";
const OUT = "private/case";
const PROJECT = "portfolioo"; // on Vercel
const SITE = "https://www.rachitdesign.xyz";
const LIMIT = "Case study code"; // the firewall rule's name

const read = () => (fs.existsSync(ENV) ? fs.readFileSync(ENV, "utf8") : "");
const get = (name) => read().match(new RegExp(`^${name}=(.*)$`, "m"))?.[1].trim();
const set = (name, value) => {
  const rest = read().split(/\r?\n/).filter((line) => line && !line.startsWith(`${name}=`));
  fs.writeFileSync(ENV, [...rest, `${name}=${value}`, ""].join("\n"), { mode: 0o600 });
};

if (!get("CASE_SECRET")) set("CASE_SECRET", randomBytes(32).toString("hex"));
const [task, folder] = process.argv.slice(2);

if (task === "code") {
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  const code = (await ask.question("New 6-digit code: ")).trim();
  ask.close();
  if (!/^\d{6}$/.test(code)) throw new Error("The code has to be exactly 6 digits.");
  const salt = randomBytes(16);
  set("CASE_CODE_HASH", `${salt.toString("hex")}:${scryptSync(code, salt, 32, { N: 2 ** 15, maxmem: 2 ** 26 }).toString("hex")}`);
  console.log("Saved. For the live site, now run: node scripts/case-lock.mjs live");
} else if (task === "pack" && folder) {
  const key = Buffer.from(hkdfSync("sha256", Buffer.from(get("CASE_SECRET"), "hex"), "", "files", 32));
  fs.mkdirSync(OUT, { recursive: true });
  for (const file of fs.readdirSync(folder)) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(file)); // a file cannot stand in for another
    const body = Buffer.concat([cipher.update(fs.readFileSync(path.join(folder, file))), cipher.final()]);
    fs.writeFileSync(path.join(OUT, `${file}.enc`), Buffer.concat([iv, cipher.getAuthTag(), body]));
  }
  console.log(`Encrypted ${fs.readdirSync(folder).length} files into ${OUT}.`);
} else if (task === "live") {
  await live();
} else {
  console.log("Use: code, live, or pack <folder>");
}

/** Runs the Vercel CLI without a shell. Secrets go in through stdin, never as arguments. */
function vercel(args, { input, show = true, optional = false } = {}) {
  const cli = path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "vercel", "dist", "vc.js");
  if (!fs.existsSync(cli)) throw new Error("The Vercel CLI is missing. Install it with: npm i -g vercel");
  const { status, stdout } = spawnSync(process.execPath, [cli, ...args], {
    input,
    encoding: "utf8",
    stdio: [input === undefined ? "inherit" : "pipe", show ? "inherit" : "pipe", "inherit"],
  });
  if (status !== 0 && !optional) throw new Error(`"vercel ${args.slice(0, 3).join(" ")}" did not work. Nothing after it was done.`);
  return { ok: status === 0, out: stdout ?? "" };
}

async function live() {
  const secret = get("CASE_SECRET");
  const hash = get("CASE_CODE_HASH");
  if (!/^[0-9a-f]{64}$/.test(secret ?? "") || !/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(hash ?? ""))
    throw new Error("Choose a code first: node scripts/case-lock.mjs code");

  console.log("1/4 Saving the two settings on Vercel, as secrets nobody can read back");
  for (const [name, value] of [["CASE_SECRET", secret], ["CASE_CODE_HASH", hash]])
    vercel(["env", "add", name, "--environment", "production", "--sensitive", "--force", "--yes", "--project", PROJECT], { input: value });

  // The server counts tries too, but each copy of it only knows its own.
  console.log("2/4 Limiting guesses at Vercel's firewall");
  const rules = vercel(["firewall", "rules", "list", "--json", "--project", PROJECT], { show: false, optional: true });
  let limited = rules.ok && rules.out.includes(LIMIT);
  if (rules.ok && !limited) {
    const is = (type, value) => ["--condition", JSON.stringify({ type, op: "eq", value })];
    limited =
      vercel(
        ["firewall", "rules", "add", LIMIT, ...is("path", "/api/case"), ...is("method", "POST"), "--action", "rate_limit",
          "--rate-limit-requests", "10", "--rate-limit-window", "600", "--rate-limit-keys", "ip", "--yes", "--project", PROJECT],
        { optional: true },
      ).ok && vercel(["firewall", "publish", "--project", PROJECT], { optional: true }).ok;
  }

  console.log("3/4 Rebuilding the live site (a minute or two)");
  vercel(["redeploy", new URL(SITE).host, "--environment", "production"]);

  console.log("4/4 Checking the live lock");
  // Signed the way the server does it, so the real slides are checked without the code.
  const until = String(Math.floor(Date.now() / 1000) + 60);
  const signer = Buffer.from(hkdfSync("sha256", Buffer.from(secret, "hex"), "", "cookie", 32));
  const cookie = `case=${until}.${createHmac("sha256", signer).update(`${until}.${hash}`).digest("hex")}`;
  const slide = (headers) => fetch(`${SITE}/api/case/1-1440`, { headers }).then((response) => response.status);
  let opened = 0;
  for (let i = 0; i < 10 && opened !== 200; i++) {
    if (i) await new Promise((done) => setTimeout(done, 3000));
    opened = await slide({ cookie });
  }
  const shut = await slide({});
  if (opened !== 200 || shut !== 404) throw new Error(`The live check failed (with a pass ${opened}, without ${shut}).`);
  console.log("\nDone. Your code works on the live site, and the slides stay shut without it.");
  if (!limited) console.log("The firewall limit is NOT on. The server's own limit still is.");
}
