/* The round buttons: five small balls, each made of its style's material (no faces:
 * the user's choice). They rest quietly and come alive when chosen. Everything is drawn here in
 * code, in units of the ball's radius x 22, so it stays sharp at any size.
 */
(() => {
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 11; const R = (a = 1, b) => { seed = (seed * 48271) % 2147483647; const v = seed / 2147483647; return b === undefined ? v * a : a + (b - a) * v; };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const rgb = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join(',')},${a})`, blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, back = (t) => { t = clamp(t); const s = 1.9; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  const fbm = (x, y) => 0.55 * noise(x, y) + 0.3 * noise(x * 2.03 + 3, y * 2.03 + 3) + 0.15 * noise(x * 4.1 + 7, y * 4.1 + 7);
  const RAD = 22;

  // the ball's edge, slightly uneven like the drawing's lines
  function ball(c, r, wob) { c.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, q = r + (wob === undefined ? 0.35 : wob) * (Math.sin(a * 2 + 0.6) + 0.6 * Math.sin(a * 3 + 2)); c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); }

  /* ---------- grain: shaded by nothing but dots ---------- */
  const grains = [];
  for (let k = 0; k < 5200 && grains.length < 1250; k++) {
    const a = R(Math.PI * 2), d = Math.sqrt(R()) * 21.4, x = Math.cos(a) * d, y = Math.sin(a) * d, u = x / 22, v = y / 22, z = Math.sqrt(Math.max(0, 1 - u * u - v * v));
    const light = clamp(-0.50 * u - 0.62 * v + 0.60 * z), dark = Math.pow(1 - light, 1.7), rim = Math.pow(clamp(d / 22), 9) * 0.25;
    if (R() > 0.06 + 0.95 * dark + rim) continue;
    const w = dark + R(-0.17, 0.17); grains.push({ x, y, s: R(0.36, 0.66) + dark * 0.12, c: w > 0.60 ? [38, 62, 190] : w > 0.27 ? [238, 96, 58] : [246, 190, 62], a: R(Math.PI * 2), f: R(0.4, 1), late: R() });
  }
  function grain(c, on, t) {
    c.fillStyle = '#fff9ea'; ball(c, 21.6); c.fill();
    const fly = t < 0 ? 0 : Math.sin(Math.PI * Math.pow(clamp(t / 0.95), 0.55));
    for (const g of grains) { if (g.late > 0.70 + 0.30 * on) continue; const q = fly * g.f * 11; c.fillStyle = rgb(g.c, 0.95); c.beginPath(); c.arc(g.x * (1 + 0.10 * fly) + Math.cos(g.a) * q, g.y * (1 + 0.10 * fly) + Math.sin(g.a) * q + fly * fly * 2, g.s, 0, 7); c.fill(); }
  }

  /* ---------- collage: torn sheets ---------- */
  const torn = (n, amp, f) => Array.from({ length: n + 1 }, (_, i) => { const x = -26 + 52 * i / n; return [x, f(x) + (R() - 0.5) * amp + (noise(x * 0.5 + n, 3) - 0.5) * 1.6]; });
  const sheets = [['#e3a02c', torn(40, 0.7, (x) => 4 - 6 * Math.exp(-Math.pow((x + 9) / 9, 2))), 0.08], ['#23438f', torn(44, 0.8, (x) => 11 - 6.5 * Math.exp(-Math.pow((x - 10) / 9, 2)) + x * 0.05), 0.18]];
  const flecks = Array.from({ length: 260 }, () => [R(-22, 22), R(-22, 22), R(0.25, 0.6), R() < 0.5]);
  function collage(c, on, t) {
    c.save(); ball(c, 21.6); c.fillStyle = '#f8ecd6'; c.fill(); c.clip();
    const rise = (d) => t < 0 ? 0 : 26 * (1 - back((t - d) / 0.55));
    const shadow = (b) => { c.shadowColor = 'rgba(40,25,10,.38)'; c.shadowBlur = b * c.k; c.shadowOffsetX = 0.5 * c.k; c.shadowOffsetY = 0.8 * c.k; }, clear = () => { c.shadowColor = 'transparent'; };
    shadow(2.2); c.fillStyle = '#e4572e'; c.beginPath(); c.arc(5.5, -4 + rise(0), 7.6, 0, 7); c.fill(); clear();
    for (const [col, line, d] of sheets) {
      const y = rise(d), path = (dy) => { c.beginPath(); c.moveTo(-27, 40); for (const [px, py] of line) c.lineTo(px, py + y + dy); c.lineTo(27, 40); c.closePath(); };
      shadow(2.4); c.fillStyle = '#fdf5e6'; path(-0.75); c.fill(); clear(); c.fillStyle = col; path(0.25); c.fill();
    }
    for (const [x, y, s, w] of flecks) { c.fillStyle = w ? 'rgba(255,255,255,.17)' : 'rgba(60,35,10,.08)'; c.fillRect(x, y, s * 2, s); }
    c.restore();
  }

  /* ---------- fluffy: wet and small, then a great ball of fur ---------- */
  const hairs = Array.from({ length: 900 }, () => { const a = R(Math.PI * 2), d = Math.sqrt(R()) * 19.5; return { x: Math.cos(a) * d, y: Math.sin(a) * d, d, r1: R(), r2: R(), r3: R() }; }).sort((a, b) => b.d - a.d);
  function fluffy(c, on, t) {
    const up = t < 0 ? on : clamp(1 - Math.exp(-7.5 * Math.max(0, t - 0.03)) * Math.cos(13 * Math.max(0, t - 0.03)), 0, 1.35), size = mix(0.86, 1.0, clamp(up));
    c.fillStyle = rgb(blend([240, 222, 238], [246, 200, 224], clamp(up))); ball(c, 20 * size); c.fill();
    c.lineCap = 'round';
    for (const h of hairs) {
      const x = h.x * size, y = h.y * size, a = Math.atan2(h.y + 5, h.x) + (h.r1 - 0.5) * mix(0.3, 1.5, clamp(up)), len = (4.2 + 7.6 * h.r2) * up * (0.62 + 0.38 * h.d / 20), side = clamp((h.x + h.y * 0.35) / 34 + 0.5 + (h.r3 - 0.5) * 0.35);
      // wet: strands run down and meet in points
      const lock = Math.round(x / 5) * 5, wx = mix(x, lock, 0.75) + x * 0.03, wy = y + 4.2, ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len + len * 0.20, m = clamp(up * 1.6);
      const dry = blend(blend([247, 158, 198], [178, 146, 240], side), [255, 255, 255], h.r3 > 0.72 ? 0.62 : h.r3 * 0.26), wet = h.r3 > 0.5 ? blend([232, 178, 206], [190, 174, 226], side) : [252, 240, 249];
      c.strokeStyle = rgb(blend(wet, dry, clamp(up * 1.3)), mix(0.85, 0.80, m)); c.lineWidth = mix(0.75, 0.62, m);
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mix((x + wx) / 2, x + Math.cos(a) * len * 0.55, m), mix(y + 3, y + Math.sin(a) * len * 0.55, m), mix(wx, ex, m), mix(wy, ey, m)); c.stroke();
    }
  }

  /* ---------- ink: a drop of wash ---------- */
  const wash = (() => {
    const n = 200, k = document.createElement('canvas'); k.width = k.height = n; const c = k.getContext('2d'), im = c.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * 2.1, y = (j / n - 0.5) * 2.1, wy = y + (fbm(x * 2.4, y * 2.4 + 9) - 0.5) * 0.20, wx = x;
      const far = -0.06 - 0.20 * Math.exp(-Math.pow((wx - 0.38) / 0.42, 2)) + 0.13 * (fbm(wx * 3.4 + 2, 1) - 0.5), near = 0.42 - 0.24 * Math.exp(-Math.pow((wx + 0.42) / 0.44, 2)) + 0.13 * (fbm(wx * 3.8, 8) - 0.5);
      const ridge = (e, fade) => wy < e ? 0 : Math.exp(-(wy - e) / fade), a = ridge(far, 0.42) * 0.55, b = ridge(near, 0.60) * 0.90, tide = (Math.exp(-Math.pow((wy - far) / 0.022, 2)) * 0.10 + Math.exp(-Math.pow((wy - near) / 0.024, 2)) * 0.14), g = 0.93 + 0.14 * noise(i * 0.7, j * 0.7);
      const d = clamp((1 - (1 - a) * (1 - b) + tide + 0.06 * Math.max(0, -y)) * g), rim = Math.pow(clamp(Math.hypot(x, y) / 0.95), 7), col = blend(blend([238, 244, 245], [206, 222, 225], rim), blend([104, 160, 178], [24, 78, 92], clamp(b * 1.2)), d), q = (j * n + i) * 4; for (let z = 0; z < 3; z++) im.data[q + z] = col[z]; im.data[q + 3] = 255;
    }
    c.putImageData(im, 0, 0); return k;
  })();
  function ink(c, on, t) {
    c.save(); ball(c, 21.6); c.fillStyle = '#fff'; c.fill(); c.clip(); c.globalAlpha = t < 0 ? mix(0.72, 1, on) : 1;
    if (t >= 0 && t < 1.5) { c.globalAlpha = 0.30; c.drawImage(wash, -23.1, -23.1, 46.2, 46.2); c.globalAlpha = 1; const r = 34 * smooth(t / 1.4); c.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.2832, q = r * (0.78 + 0.5 * noise(Math.cos(a) * 2.2 + 4, Math.sin(a) * 2.2 + 4)); c[i ? 'lineTo' : 'moveTo'](2 + Math.cos(a) * q, 6 + Math.sin(a) * q); } c.clip(); }
    c.drawImage(wash, -23.1, -23.1, 46.2, 46.2); c.restore();
  }

  /* ---------- blue: pale, then deep ---------- */
  function blue(c, on, t) {
    const d = t < 0 ? on : smooth(t / 1.7), g = c.createLinearGradient(-5, -22, 5, 23);
    g.addColorStop(0, rgb(blend([232, 240, 255], [134, 168, 244], d))); g.addColorStop(0.5, rgb(blend([206, 221, 252], [46, 86, 208], d))); g.addColorStop(1, rgb(blend([164, 191, 247], [18, 36, 108], d)));
    c.fillStyle = g; ball(c, 21.6); c.fill();
  }

  const DRAW = { grain, collage, fluff: fluffy, ink, blue }, LAST = { grain: 1, collage: 0.8, fluff: 1.1, ink: 1.5, blue: 1.7 };
  const chips = [...document.querySelectorAll('.mode')].map((m) => ({ name: m.querySelector('input').value, input: m.querySelector('input'), canvas: m.querySelector('canvas'), box: m.querySelector('.chip'), on: 0, big: 0, v: 0, at: -1 }));
  let going = false, before = 0;
  function paint(p, now) {
    const size = p.box.clientWidth || 44, dpr = Math.min(3, window.devicePixelRatio || 1), side = Math.round(size * 2.3), px = Math.round(side * dpr);
    if (p.canvas.width !== px) { p.canvas.width = p.canvas.height = px; p.canvas.style.width = p.canvas.style.height = side + 'px'; }
    const c = p.canvas.getContext('2d'), k = size / 2 / RAD * dpr * (0.93 + 0.15 * p.big); c.k = k;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, px); c.setTransform(k, 0, 0, k, px / 2, px / 2);
    DRAW[p.name](c, p.on, p.at < 0 ? -1 : (now - p.at) / 1000);
  }
  function tick(now) {
    const dt = Math.min(0.04, (now - before) / 1000); before = now; let busy = false;
    for (const p of chips) {
      const want = p.input.checked ? 1 : 0;
      p.v += (260 * (want - p.big) - 17 * p.v) * dt; p.big += p.v * dt; p.on += (want - p.on) * (1 - Math.exp(-dt * 7));
      if (p.at >= 0 && now - p.at > LAST[p.name] * 1000) { p.at = -1; p.on = want; }
      const still = Math.abs(want - p.big) < 0.003 && Math.abs(p.v) < 0.01 && Math.abs(want - p.on) < 0.004 && p.at < 0;
      if (still) { p.big = p.on = want; p.v = 0; } else busy = true;
      paint(p, now);
    }
    going = busy; if (busy) requestAnimationFrame(tick);
  }
  function go() { if (!going) { going = true; before = performance.now(); requestAnimationFrame(tick); } }
  function choose(play) { for (const p of chips) { if (p.input.checked && play && !calm) { p.at = performance.now(); p.on = 1; } else p.at = -1; if (calm || !play) { p.on = p.big = p.input.checked ? 1 : 0; p.v = 0; } } for (const p of chips) paint(p, performance.now()); go(); }
  for (const p of chips) { p.input.addEventListener('change', () => choose(true)); p.input.addEventListener('click', () => { if (p.input.checked && p.at < 0) choose(true); }); }
  window.addEventListener('modechosen', () => choose(false));
  window.addEventListener('resize', () => choose(false));
  choose(false);
  window.__buttons = { chips, paint };
})();
