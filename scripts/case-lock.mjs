// The lock on the private case study.
//   node scripts/case-lock.mjs code           asks for a new 6-digit code
//   node scripts/case-lock.mjs pack <folder>  encrypts slides (1-1440.webp, …) and study.json
// Everything secret goes to .env.local, which is never committed. The code itself is
// not stored anywhere, only a slow, salted hash of it.

import { createCipheriv, hkdfSync, randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";

const ENV = ".env.local";
const OUT = "private/case";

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
  console.log("Saved. Restart the site, and set the same two values where it is hosted.");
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
} else {
  console.log("Use: code, or pack <folder>");
}
