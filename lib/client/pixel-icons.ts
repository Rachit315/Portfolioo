// 16 × 16 pixel-art app icons. Each character is a palette key, "." is the tile colour.
type Icon = {
  id: "linkedin" | "x" | "instagram" | "mail";
  base: string | string[];
  shade: string;
  palette: Record<string, string>;
  rows: string[];
};

export const ICONS: Icon[] = [
  {
    id: "linkedin",
    base: "#2f7de9",
    shade: "#1c57b0",
    palette: { w: "#ffffff" },
    rows: [
      "................",
      "................",
      "...ww...........",
      "...ww...........",
      "................",
      "...ww..ww.www...",
      "...ww..wwwwwww..",
      "...ww..www..ww..",
      "...ww..ww...ww..",
      "...ww..ww...ww..",
      "...ww..ww...ww..",
      "...ww..ww...ww..",
      "...ww..ww...ww..",
      "................",
      "................",
      "................",
    ],
  },
  {
    id: "x",
    base: "#111111",
    shade: "#3a3a3a",
    palette: { w: "#ffffff" },
    rows: [
      "................",
      "................",
      "................",
      "..wwww.....ww...",
      "..ww.ww...ww....",
      "...ww.ww.ww.....",
      "....ww.ww.......",
      ".....ww.w.......",
      "......w.ww......",
      "......ww.ww.....",
      ".....ww.w.ww....",
      "....ww...w.ww...",
      "...ww.....wwww..",
      "................",
      "................",
      "................",
    ],
  },
  {
    id: "instagram",
    base: ["#6a3fd8", "#a634c4", "#d92e8b", "#f0484f", "#f9862f", "#fdc04a"],
    shade: "#8f2459",
    palette: { w: "#ffffff" },
    rows: [
      "................",
      "................",
      "...wwwwwwwwww...",
      "..w..........w..",
      "..w.......ww.w..",
      "..w...wwww.w.w..",
      "..w..w....w..w..",
      "..w..w....w..w..",
      "..w..w....w..w..",
      "..w..w....w..w..",
      "..w...wwww...w..",
      "..w..........w..",
      "..w..........w..",
      "...wwwwwwwwww...",
      "................",
      "................",
    ],
  },
  {
    id: "mail", // the Gmail envelope
    base: "#ffffff",
    shade: "#aeb4bf",
    palette: { b: "#4285f4", g: "#34a853", r: "#ea4335", y: "#fbbc04", d: "#c5221f" },
    rows: [
      "................",
      "................",
      "................",
      "..ddr......ryy..",
      "..ddrr....rryy..",
      "..bdrrr..rrryg..",
      "..bb.rrrrrr.gg..",
      "..bb..rrrr..gg..",
      "..bb...rr...gg..",
      "..bb........gg..",
      "..bb........gg..",
      "..bb........gg..",
      "..bb........gg..",
      "................",
      "................",
      "................",
    ],
  },
];

/** Draws an icon at `scale` px per art pixel, with a bevel and `corner` steps cut from each corner. */
export function drawIcon(icon: Icon, scale: number, corner = 2) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16 * scale;
  const ctx = canvas.getContext("2d")!;
  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, scale, scale);
  };
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const cornerX = Math.min(x, 15 - x);
      const cornerY = Math.min(y, 15 - y);
      if (cornerX + cornerY < corner) continue;
      const base = Array.isArray(icon.base)
        ? icon.base[Math.min(5, Math.floor((x * 0.35 + y) / 3.6))]
        : icon.base;
      px(x, y, icon.palette[icon.rows[y][x]] ?? base);
      if (y === 15 || x === 15) px(x, y, icon.shade);
      if (y === 0 || x === 0) px(x, y, "rgba(255,255,255,0.35)");
    }
  }
  return canvas;
}
