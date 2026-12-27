"use client";

import { useEffect, useRef } from "react";
import Matter from "matter-js";
import { links } from "@/lib/links";
import { ICONS, drawIcon } from "@/lib/client/pixel-icons";
import { fitCanvas, loop, onScreen, onTileReveal, prefersReducedMotion } from "@/lib/client/motion";
import { PHONE } from "@/lib/client/phone";
import { onWebWave } from "@/lib/client/web-wave";

const LABELS = { linkedin: "LinkedIn", x: "X", instagram: "Instagram", mail: "Email" };
const STEP = 1000 / 120; // small fixed steps keep a tall stack stable
const DROP_EVERY = 85;
const MAX_BOXES = 90;
// On phones: one big cube per link, side by side, easy to hit with a thumb.
const CUBES = 4;
const CUBE_EVERY = 150;

const { Bodies, Body, Composite, Engine, Query } = Matter;

function openLink(id: keyof typeof LABELS) {
  const href = links[id];
  if (href.startsWith("mailto:")) window.location.href = href;
  else window.open(href, "_blank", "noopener");
}

export default function SocialTile() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false };
    let stopLoop = () => {};
    let started = false;
    let boxes: Matter.Body[] = [];
    let engine = Engine.create();
    let size = 0;

    const build = () => {
      stopLoop();
      const { width, height, dpr } = fitCanvas(canvas);
      const w = width / dpr;
      const h = height / dpr;
      const big = window.matchMedia(PHONE).matches;
      size = big ? Math.min(w * 0.216, h * 0.7) : w / 3.72;
      const most = big ? CUBES : MAX_BOXES;
      const every = big ? CUBE_EVERY : DROP_EVERY;
      const sprites = ICONS.map((icon) => drawIcon(icon, Math.max(1, Math.ceil((size * dpr) / 16)), big ? 1 : 2));

      engine = Engine.create({ enableSleeping: true, positionIterations: 10 });
      engine.gravity.y = 1.5;
      boxes = [];
      const wall = { isStatic: true, friction: 0.2 };
      Composite.add(engine.world, [
        Bodies.rectangle(w / 2, h + 50, w * 3, 100, wall),
        Bodies.rectangle(-50, h / 2 - h, 100, h * 5, wall),
        Bodies.rectangle(w + 50, h / 2 - h, 100, h * 5, wall),
      ]);

      let full = false;
      let sinceDrop = every;
      let blocked = 0;
      let carry = 0;
      let quiet = 0;
      let bag: number[] = [];

      const drop = () => {
        // Deal the four icons from a shuffled bag so they repeat evenly.
        if (!bag.length) bag = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
        const icon = bag.pop()!;
        const lane = (boxes.length * 2 + (Math.floor(boxes.length / 3) % 2)) % 3;
        const x = big
          ? (w * (boxes.length + 0.5)) / CUBES
          : size * 0.62 + lane * ((w - size * 1.24) / 2) + (Math.random() - 0.5) * size * 0.3;
        const box = Bodies.rectangle(x, -size, size, size, {
          chamfer: { radius: size * 0.1 },
          restitution: 0.18,
          friction: 0.35,
          density: 0.002,
          angle: (Math.random() - 0.5) * (big ? 0.08 : 0.9),
          plugin: { icon },
        });
        Body.setVelocity(box, { x: 0, y: 7 });
        Body.setAngularVelocity(box, (Math.random() - 0.5) * (big ? 0.02 : 0.08));
        boxes.push(box);
        Composite.add(engine.world, box);
      };

      const step = (ms: number) => {
        sinceDrop += ms;
        if (!full && sinceDrop >= every) {
          const jammed = boxes.some((b) => b.position.y < size * 0.35 && b.speed < 0.6);
          blocked = jammed ? blocked + 1 : 0;
          if (blocked > 8 || boxes.length >= most) full = true;
          else if (!jammed) drop();
          sinceDrop = 0;
        }
        if (pointer.inside) {
          for (const box of boxes) {
            const dx = box.position.x - pointer.x;
            const dy = box.position.y - pointer.y;
            const reach = size * 1.1;
            const distance = Math.hypot(dx, dy);
            if (distance > reach) continue;
            const push = (1 - distance / reach) * 0.0016 * box.mass;
            Matter.Sleeping.set(box, false);
            Body.applyForce(box, box.position, {
              x: (pointer.vx * 0.5 + dx * 0.05) * push,
              y: (pointer.vy * 0.5 - 1.5) * push,
            });
          }
          pointer.vx *= 0.9;
          pointer.vy *= 0.9;
        }
        Engine.update(engine, ms);
      };

      const draw = () => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        for (const box of boxes) {
          ctx.setTransform(dpr, 0, 0, dpr, box.position.x * dpr, box.position.y * dpr);
          ctx.rotate(box.angle);
          ctx.drawImage(sprites[box.plugin.icon], -size / 2, -size / 2, size, size);
        }
      };

      const run = () => {
        quiet = 0;
        stopLoop();
        stopLoop = loop((_, delta) => {
          carry += delta;
          while (carry >= STEP) {
            step(STEP);
            carry -= STEP;
          }
          draw();
          // Once the pile is asleep there is nothing left to compute.
          const resting = full && !pointer.inside && !knocks.size && boxes.every((b) => b.isSleeping);
          quiet = resting ? quiet + 1 : 0;
          if (quiet > 10) stopLoop();
        });
      };
      wake = run;

      if (prefersReducedMotion()) {
        for (let i = 0; i < 2400 && !full; i++) step(STEP);
        for (let i = 0; i < 240; i++) step(STEP);
        draw();
      } else {
        run();
      }
    };

    let wake = () => {};
    // They wait to fall until there is someone to see it.
    let offScreen = () => {};
    const cancelReveal = onTileReveal(canvas, () => {
      offScreen = onScreen(canvas, (visible) => {
        if (!visible) return;
        offScreen();
        started = true;
        build();
      }, 0.4);
    });

    const hit = (event: PointerEvent | MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      return { point, body: Query.point(boxes, point)[0] };
    };
    const move = (event: PointerEvent) => {
      const { point, body } = hit(event);
      pointer.vx = point.x - pointer.x;
      pointer.vy = point.y - pointer.y;
      if (!pointer.inside) pointer.vx = pointer.vy = 0;
      Object.assign(pointer, point);
      canvas.style.cursor = body ? "pointer" : "";
      if (!pointer.inside && !prefersReducedMotion()) {
        pointer.inside = true;
        wake();
      }
    };
    const leave = () => {
      pointer.inside = false;
    };
    const click = (event: MouseEvent) => {
      const { body } = hit(event);
      if (!body) return;
      if (!prefersReducedMotion()) {
        Matter.Sleeping.set(body, false);
        Body.setVelocity(body, { x: (Math.random() - 0.5) * 4, y: -9 });
        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.3);
        wake();
      }
      openLink(ICONS[body.plugin.icon].id);
    };
    // A wave through the web knocks each icon as it passes.
    const knocks = new Set<ReturnType<typeof setTimeout>>();
    const offWave = onWebWave((wave) => {
      const { left, top } = canvas.getBoundingClientRect();
      for (const box of boxes) {
        const x = left + box.position.x;
        const y = top + box.position.y;
        const knock = setTimeout(() => {
          knocks.delete(knock);
          const distance = Math.hypot(x - wave.x, y - wave.y) || 1;
          Matter.Sleeping.set(box, false);
          Body.setVelocity(box, { x: ((x - wave.x) / distance) * 1.6, y: -3.4 - Math.random() * 1.4 });
          Body.setAngularVelocity(box, (Math.random() - 0.5) * 0.09);
        }, wave.delayTo(x, y));
        knocks.add(knock);
      }
      if (boxes.length) wake();
    });
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("click", click);

    let resizeTimer: ReturnType<typeof setTimeout>;
    let lastSize = `${canvas.clientWidth}x${canvas.clientHeight}`;
    const observer = new ResizeObserver(() => {
      const next = `${canvas.clientWidth}x${canvas.clientHeight}`;
      if (next === lastSize) return;
      lastSize = next;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => started && build(), 200);
    });
    observer.observe(canvas);

    return () => {
      cancelReveal();
      offScreen();
      offWave();
      knocks.forEach(clearTimeout);
      stopLoop();
      clearTimeout(resizeTimer);
      observer.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("click", click);
    };
  }, []);

  return (
    <nav className="tile social" aria-label="Social links">
      <canvas ref={canvasRef} className="fill" aria-hidden />
      {ICONS.map(({ id }) => (
        <a key={id} className="skip-link" href={links[id]} {...(id !== "mail" && { target: "_blank", rel: "noopener" })}>
          {LABELS[id]}
        </a>
      ))}
    </nav>
  );
}
