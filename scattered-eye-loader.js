/* Scattered ASCII Eye Loader
   10 eyes appear one after another in different sizes and scattered positions.
   Usage: set window.EyeLoaderConfig before loading this file:
   { speed: 0.5, once: false }
*/
(function () {
  "use strict";
  const config = Object.assign({
    speed: 0.5,
    once: false,
    bg: "#0b090c",
    pink: "#ff5fa2",
    eyeCount: 10
  }, window.EyeLoaderConfig || {});

  const ramp = " .`-':,_^=;><+!rc*/z?sLTv)J7(|Fi{C}fI31tlu[neoZ5Yxjya]2ESwqkP6h9d4VpOGbUAKXHm8RD#$Bg0MNWQ%&@";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const mix = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);

  let canvas, ctx, W = 0, H = 0, cols = 0, rows = 0;
  let raf = 0, start = 0, active = false, dissolving = false;
  let eyes = [], originalOverflow = "", finishTimer = 0;

  const positions = [
    [0.15, 0.18, 0.72], [0.49, 0.14, 0.55], [0.83, 0.20, 0.78],
    [0.31, 0.42, 0.62], [0.69, 0.46, 0.88], [0.11, 0.72, 0.58],
    [0.43, 0.76, 0.82], [0.83, 0.74, 0.64], [0.25, 0.91, 0.48],
    [0.62, 0.91, 0.70], [0.96, 0.48, 0.45], [0.04, 0.48, 0.5]
  ];

  function makeEyes() {
    const count = clamp(Number(config.eyeCount) || 10, 10, positions.length);
    const base = Math.min(W * 0.155, H * 0.245);
    eyes = positions.slice(0, count).map((p, i) => ({
      x: W * p[0], y: H * p[1], size: base * p[2],
      delay: i * 0.42, seed: rand(0, 10), blink: rand(0.2, 0.8)
    }));
  }

  function resize() {
    if (!canvas) return;
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * Math.min(devicePixelRatio || 1, 2));
    canvas.height = Math.round(H * Math.min(devicePixelRatio || 1, 2));
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(Math.min(devicePixelRatio || 1, 2), 0, 0,
      Math.min(devicePixelRatio || 1, 2), 0, 0);
    cols = Math.ceil(W / 8); rows = Math.ceil(H / 12);
    makeEyes();
  }

  function eyeValue(nx, ny, open, time, seed) {
    const x = nx / 0.92, y = ny / 0.64;
    const top = 0.58 * Math.sqrt(Math.max(0, 1 - x * x));
    const bottom = -0.38 * Math.sqrt(Math.max(0, 1 - x * x));
    const inside = Math.abs(x) < 1 && y < top * open && y > bottom * open;
    const lid = Math.min(Math.abs(y - top * open), Math.abs(y - bottom * open));
    let b = 0.10 + 0.28 * Math.exp(-Math.pow(lid / 0.12, 2));
    let color = [130, 75, 103];
    if (inside) {
      const dx = x - 0.02 * Math.sin(time * 1.3 + seed);
      const dy = y + 0.015 * Math.cos(time + seed);
      const r = Math.hypot(dx, dy);
      b = 0.55;
      color = [225, 211, 221];
      if (r < 0.34) {
        const f = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * 25 + seed);
        color = [mix(255, 255, f), mix(105, 205, f), mix(162, 220, f)];
        b = 0.76;
      }
      if (r < 0.105) { color = [24, 12, 23]; b = 0.98; }
      if ((dx + 0.13) ** 2 + (dy + 0.12) ** 2 < 0.002) {
        color = [255, 255, 255]; b = 1;
      }
    }
    if (Math.abs(y - top * open) < 0.035 && Math.abs(x) < 0.98) {
      color = [48, 22, 39]; b = 0.95;
    }
    return { b, color };
  }

  function draw(t) {
    ctx.fillStyle = config.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textBaseline = "top";

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = (c + 0.5) * 8, py = (r + 0.5) * 12;
        let best = { b: 0, color: [255, 95, 162] };
        for (const e of eyes) {
          const local = t - e.delay;
          if (local < 0) continue;
          const appear = smooth(local / 0.48);
          if (appear <= 0) continue;
          const blink = Math.max(0, 1 - Math.abs(local - 1.8 - e.blink) / 0.12);
          const openness = 1 - blink * 0.94;
          const v = eyeValue((px - e.x) / e.size, (py - e.y) / e.size,
            openness, local, e.seed);
          const strength = v.b * appear;
          if (strength > best.b) best = { b: strength, color: v.color };
        }
        const ambient = 0.018 + 0.018 * Math.sin(c * 12.98 + r * 78.23);
        const brightness = Math.max(best.b, ambient);
        if (brightness < 0.045) continue;
        const index = Math.floor(clamp(brightness, 0, 1) * (ramp.length - 1));
        const col = best.b > ambient ? best.color : [255, 95, 162];
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${clamp(brightness, 0, 1)})`;
        ctx.fillText(ramp[index], px, py);
      }
    }
  }

  function cleanup() {
    active = false;
    cancelAnimationFrame(raf);
    clearTimeout(finishTimer);
    if (canvas) canvas.remove();
    document.documentElement.style.overflow = originalOverflow;
    window.removeEventListener("resize", resize);
    document.documentElement.classList.add("eye-loaded");
    document.dispatchEvent(new CustomEvent("eyeloader:done"));
  }

  function frame(now) {
    if (!active) return;
    const speed = Math.max(0.05, Number(config.speed) || 0.5);
    const t = ((now - start) / 1000) / speed;
    const lastDelay = eyes[eyes.length - 1]?.delay || 0;
    const total = lastDelay + 4.1;
    if (!dissolving) {
      draw(t);
      if (t > total) {
        dissolving = true;
        const fadeStart = now;
        const fade = () => {
          if (!active) return;
          const p = clamp((performance.now() - fadeStart) / 850, 0, 1);
          ctx.fillStyle = `rgba(11,9,12,${p})`;
          ctx.fillRect(0, 0, W, H);
          if (p >= 1) cleanup();
          else raf = requestAnimationFrame(fade);
        };
        raf = requestAnimationFrame(fade);
        return;
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (active) return;
    if (config.once !== false) {
      try {
        if (sessionStorage.getItem("scattered-eye-loader-seen")) return;
        sessionStorage.setItem("scattered-eye-loader-seen", "1");
      } catch (_) {}
    }
    originalOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
    active = true; dissolving = false;
    resize();
    window.addEventListener("resize", resize);
    start = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function skip() {
    if (!active || dissolving) return;
    dissolving = true;
    const begin = performance.now();
    const fade = () => {
      if (!active) return;
      const p = clamp((performance.now() - begin) / 450, 0, 1);
      ctx.fillStyle = `rgba(11,9,12,${p})`;
      ctx.fillRect(0, 0, W, H);
      if (p >= 1) cleanup();
      else raf = requestAnimationFrame(fade);
    };
    raf = requestAnimationFrame(fade);
  }

  document.addEventListener("keydown", e => {
    if (active && !dissolving) skip();
  }, true);
  document.addEventListener("pointerdown", () => {
    if (active && !dissolving) skip();
  }, true);

  window.EyeLoader = { replay: start, skip };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
