import LoaderWatch from "./LoaderWatch";

const FIRST_MS = 3400; // the shortest it takes, seen for the first time
const AGAIN_MS = 2400; // and after that, in the same visit
const LIMIT_MS = 12000; // whatever happens to the page, it is let through by then

/**
 * The loading screen: a flight through the designs (public/loader/tunnel.js draws it).
 *
 * This part runs as the page is read, long before React, so nobody looks at an empty
 * screen. It is written out by hand because it goes into the page as it stands. Only a
 * fresh arrival at Home shows it; moving around the site never does.
 */
const START = `(function () {
  if (location.pathname !== "/") return;
  var screen = document.getElementById("loader"), canvas = screen.firstElementChild;
  var options = { least: ${FIRST_MS}, plain: matchMedia("(prefers-reduced-motion: reduce)").matches };
  try {
    if (sessionStorage.getItem("welcomed")) options.least = ${AGAIN_MS};
    sessionStorage.setItem("welcomed", "1");
  } catch (e) {}
  screen.setAttribute("data-on", "");

  var open = {}, code = "/loader/tunnel.js", goal = 0, worker, made, tell;
  var door = function (name) { return new Promise(function (resolve) { open[name] = resolve; }); };
  window.__loader = {
    goal: function (next) { goal = next; if (tell) tell({ goal: next }); },
    leaving: door("leaving"),
    gone: door("gone")
  };
  var heard = function (type) {
    screen.setAttribute("data-leaving", "");
    removeEventListener("resize", fit);
    open.leaving();
    if (type !== "gone") return;
    open.gone();
    if (worker) worker.terminate();
    tell = null;
  };
  var fail = function () { heard("gone"); }; // nobody waits for a tunnel that will not come

  // Sharp, but never more than four million pixels: a big screen gains nothing from more.
  var size = function () {
    var w = innerWidth, h = screen.clientHeight;
    var dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4e6 / (w * h)));
    return [Math.round(w * dpr), Math.round(h * dpr)];
  };
  var last = size();
  var fit = function () {
    var next = size();
    if (tell && String(next) !== String(last)) tell({ size: last = next });
  };
  addEventListener("resize", fit);
  setTimeout(function () {
    if (screen.hasAttribute("data-leaving")) return;
    if (tell) tell({ goal: 100 }); else fail();
  }, ${LIMIT_MS});

  if (canvas.transferControlToOffscreen && window.Worker) {
    var off = canvas.transferControlToOffscreen();
    options.origin = location.origin;
    // Fetched by hand: a worker's own script would queue behind the page's pictures.
    fetch(code, { priority: "high" }).then(function (r) { return r.ok ? r.blob() : Promise.reject(); }).then(function (file) {
      var url = URL.createObjectURL(new Blob([file], { type: "text/javascript" }));
      worker = new Worker(url);
      worker.onmessage = function (e) {
        if (e.data.type === "leaving" || e.data.type === "gone") heard(e.data.type);
      };
      worker.onerror = fail;
      tell = function (message) { worker.postMessage(message); };
      worker.postMessage({ canvas: off, options: options, size: last = size(), goal: goal }, [off]);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }).catch(fail);
    return;
  }
  var script = document.createElement("script");
  script.src = code;
  script.onerror = fail;
  script.onload = function () {
    options.send = heard;
    made = window.__tunnel(canvas, options);
    tell = function (message) {
      if (message.size) made.size.apply(null, message.size);
      if (message.goal !== undefined) made.goal(message.goal);
    };
    tell({ size: last = size(), goal: goal });
  };
  document.head.append(script);
})()`;

export default function Loader() {
  return (
    <>
      <div id="loader" className="loader" role="status" aria-label="Loading" suppressHydrationWarning>
        <canvas aria-hidden suppressHydrationWarning />
      </div>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <LoaderWatch />
    </>
  );
}
