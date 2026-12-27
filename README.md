# Rachit Thakur · Portfolio, version 2

Design engineer. [rachitdesign.xyz](https://www.rachitdesign.xyz)

Built with Next.js, React, TypeScript, plain CSS, WebGL and WebGPU.

## Run it

```bash
npm install
npm run dev
```

It opens on http://localhost:3000. `npm run build` makes the production version.

## Where things are

| Folder | What it holds |
| --- | --- |
| `app` | Pages, styles, and the two server routes |
| `components` | The interface |
| `lib` | Content (`products`, `designs`, `case-studies`, `experiments`) and the effects behind it |
| `public` | Images, videos, sounds and fonts. Sound credits are in `public/sounds/CREDITS.md` |
| `private` | One case study, encrypted |

## The private case study

Its slides are encrypted in this repository and only leave the server for someone who
enters the code. The site needs two settings for that, from `.env.local`:

- `CASE_SECRET`
- `CASE_CODE_HASH`

Without them everything else works and that case study stays locked. To choose a new code:

```bash
node scripts/case-lock.mjs code
```

To put the settings on the live site, limit guesses at Vercel's firewall, redeploy and
check the result (needs the Vercel CLI, signed in):

```bash
node scripts/case-lock.mjs live
```
