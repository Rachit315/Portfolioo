// Safari has WebGPU but not this ResizeObserver option, and throws when asked for it.
// The Figma shader library asks, outside any error handling, which took the whole page
// down on iPhones. It only reads the content size, so the ordinary box does the same job.

if (typeof ResizeObserver !== "undefined") {
  const probe = new ResizeObserver(() => {});
  try {
    probe.observe(document.documentElement, { box: "device-pixel-content-box" });
  } catch {
    const observe = ResizeObserver.prototype.observe;
    ResizeObserver.prototype.observe = function (target, options) {
      observe.call(this, target, options?.box === "device-pixel-content-box" ? { ...options, box: "content-box" } : options);
    };
  }
  probe.disconnect();
}

export {};
