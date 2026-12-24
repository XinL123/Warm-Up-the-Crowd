/* Color Beneath the Surface — one crowd, several ways of painting it.
 *
 * crowd.png is the only line art. Each style is a finished picture of the same
 * crowd with its lines lifted out (styles/*.webp, made by tools/build_styles.py),
 * lying underneath it. Touching someone plays their note, and the style's colour
 * reaches them the way that sound behaves: sand settles, blue deepens, paper slides
 * in, ink spreads through water. voices.js holds the instruments.
 *
 * The drawing lies on a fine grid of springs, so people squish and nudge their
 * neighbours. crowd-map.png says which person each pixel belongs to
 * (tools/build_map.py makes it).
 *
 * Everything worth tuning is in CONFIG. Distances are in drawing pixels
 * (the drawing is 941 wide; a person is roughly 150 across).
 */
(() => {
  'use strict';

  const CONFIG = {
    image: 'crowd.png',
    map: 'crowd-map.png?v=2',      // bump ?v= after rebuilding the map
    cell: 13,                       // grid fineness; smaller = smoother, slower

    jelly: {
      stiffness: 150,               // higher = firmer, faster
      damping: 0.42,                // 0 = rings forever, 1 = no overshoot
      coupling: 320,                // how much a poke spreads through the sheet
      bulge: 7,                     // px the skin swells around the cursor
      bulgeRadius: 0.55,            // ... at this distance, in body radii
      swell: 4.5,                   // px the whole person grows at their outline
      lean: 0.08,                   // body leans toward the cursor
      leanMax: 8,
      drag: 3,                      // how much cursor motion drags the skin
      dragRadius: 55,
      touchImpulse: 85,             // the first soft dent on entering
    },

    // Each mood multiplies the jelly numbers above while that person is touched.
    moods: {
      soft:     {},
      shy:      { swell: -0.8, bulge: 0.5, lean: -1, stiffness: 0.8, damping: 1.5, touchImpulse: 0.5, fadeIn: 0.5 },   // shrinks and leans away
      ticklish: { damping: 0.36, stiffness: 1.3, drag: 2.2, bulge: 1.1 },                                              // keeps wobbling
      stiff:    { stiffness: 2.2, damping: 1.9, bulge: 0.35, swell: 0.3, touchImpulse: 0.4, drag: 0.4 },               // barely gives
      bouncy:   { damping: 0.55, stiffness: 1.25, swell: 1.5, bulge: 1.3, touchImpulse: 1.6 },                         // springs back at you
      sleepy:   { stiffness: 0.35, damping: 2.1, swell: 1.3, bulge: 1.2, touchImpulse: 0.3, fadeIn: 0.45 },            // slow to notice
    },

    crowd: {
      lag: 90,                      // larger = far neighbours react sooner
      edge: 28,                     // the drawing's border stays put within this margin
    },

    color: {
      dwell: 0,                     // seconds the pointer must be on someone before the touch adds colour (0 = at once)
      rearm: 0.15,                  // re-entering someone within this many seconds (a wobble on their outline) is the same touch
      touches: 3,                   // touches it takes to bring someone to full colour
    },

    // The styles. The notes are the same in all of them; the voice (voices.js)
    // and the way colour arrives change together.
    //   paper   colour of the empty sheet (pure white: the user's choice)         line   colour of the drawn line
    //   reveal  seconds the colour takes to arrive  ring   seconds the person keeps moving with the note
    //   shake   how far their lines sway (px), wave = length of the sway, hz = its speed
    //   beat    seconds between the notes of a melody
    //   hairs   (fluff) how many each person grows, length = how long when dry, px, rub = how quickly rubbing dries them
    // To add one: build styles/<name>.webp, add a line here, a button in index.html and a voice.
    styles: {
      grain:   { how: 0, paper: [255, 255, 255], line: [22, 20, 58], reveal: 1.0, ring: 1.0, shake: 0, beat: 0.27 },
      collage: { how: 2, paper: [255, 255, 255], line: [18, 18, 20], reveal: 0.75, ring: 0.7, shake: 0, beat: 0.3125 },
      fluff:   { how: 4, paper: [255, 255, 255], line: [18, 18, 20], reveal: 1.5, ring: 1.0, shake: 0, beat: 0.36, hairs: 420, length: 25, rub: 0.5 },
      ink:     { how: 3, paper: [255, 255, 255], line: [18, 20, 24], reveal: 3.0, ring: 1.6, shake: 1.2, wave: 44, hz: 5.2, beat: 0.40 },
      blue:    { how: 1, paper: [255, 255, 255], line: [10, 14, 30], reveal: 2.8, ring: 2.0, shake: 1.2, wave: 150, hz: 0.5, beat: 0.54 },
    },
    startWith: 'grain',
    swap: 0.9,                      // seconds it takes one mode to wash over another

    sound: {
      volume: 0.7,
    },
  };

  const AUTO_MOODS = ['soft', 'soft', 'soft', 'soft', 'ticklish', 'sleepy', 'stiff', 'shy', 'bouncy'];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const canvas = document.getElementById('crowd');
  const spacer = document.getElementById('spacer');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) { document.body.classList.add('no-gl'); return; }

  const loadImage = (src) => new Promise((ok, bad) => {
    const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = src;
  });

  const STYLES = CONFIG.styles, asked = (location.hash || '').slice(1);
  const first = STYLES[asked] ? asked : CONFIG.startWith, picture = (name) => loadImage(`styles/${name}.webp?v=3`);
  Promise.all([loadImage(CONFIG.image), loadImage(CONFIG.map), picture(first)]).then(([img, mapImg, firstPic]) => {
    const W = img.naturalWidth, H = img.naturalHeight;

    /* ---------- who is where ---------- */
    const ids = new Uint8Array(W * H);
    {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(mapImg, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data;
      for (let i = 0; i < W * H; i++) ids[i] = d[i * 4];
    }
    const people = [];              // index = id
    {
      const n = new Float64Array(256), sx = new Float64Array(256), sy = new Float64Array(256);
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const k = ids[i]; n[k]++; sx[k] += x; sy[k] += y; }
      for (let k = 1; k < 256; k++) if (n[k]) people[k] = { id: k, x: sx[k] / n[k], y: sy[k] / n[k], r: Math.sqrt(n[k] / Math.PI), amt: 0, level: 0, a0: 0, a1: 0, rev: 1, revT: 1, tx: 0, ty: 0, e: 0 };
    }
    const idAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : ids[(y | 0) * W + (x | 0)]);
    const everyone = people.filter(Boolean);

    /* ---------- who they are ---------- */
    {
      let seed = 20261116;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (const p of everyone) p.mood = AUTO_MOODS[Math.floor(rnd() * AUTO_MOODS.length)];
      for (const who of window.JELLY_PEOPLE || []) {
        const p = people[idAt(who.at[0], who.at[1])];
        if (!p) { console.warn('jelly crowd: nobody at', who.at); continue; }
        if (p.who) console.warn('jelly crowd: two entries for one person', who.at, p.who);
        Object.assign(p, { who: who.who, mood: who.mood });
      }
      // what is cut from paper on each of them, for the collage's band
      for (const p of everyone) p.part = 'paper';
      for (const [part, spots] of Object.entries(window.JELLY_PARTS || {})) for (const [x, y] of spots) { const p = people[idAt(x, y)]; if (p) p.part = part; else console.warn('jelly crowd: nobody at', x, y); }
    }
    // Colour builds with every touch: level 0 = untouched, CONFIG.color.touches = full.
    const restAmt = (p) => p.level / CONFIG.color.touches;
    for (const p of everyone) p.levels = {};       // how far each person has come, style by style
    const bar = document.getElementById('progress'), fill = document.getElementById('progress-fill');
    let finished = false;
    function showProgress(quiet) {
      const goal = Math.ceil(everyone.length * CONFIG.color.touches);
      const done = everyone.reduce((n, p) => n + p.level, 0), f = Math.min(1, done / goal);
      finished = done >= goal;
      if (fill) fill.style.width = f * 100 + '%';
      if (bar) { bar.setAttribute('aria-valuenow', Math.round(f * 100)); bar.classList.toggle('full', finished); }
      const label = document.getElementById('progress-label');
      if (fill) fill.style.transition = quiet ? 'none' : '';
      if (label) label.textContent = finished ? '100% Completed!' : Math.min(99, Math.ceil(f * 100)) + '%';
      document.body.classList.toggle('completed', finished);
    }

    /* ---------- grid ---------- */
    const nx = Math.round(W / CONFIG.cell), ny = Math.round(H / CONFIG.cell);
    const cols = nx + 1, rows = ny + 1, N = cols * rows;
    const rx = new Float32Array(N), ry = new Float32Array(N), pin = new Float32Array(N);
    const disp = new Float32Array(N * 2), vel = new Float32Array(N * 2), err = new Float32Array(N * 2), tgt = new Float32Array(N * 2);
    const rest = new Float32Array(N * 2);
    for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) {
      rx[i] = rest[i * 2] = (k / nx) * W; ry[i] = rest[i * 2 + 1] = (j / ny) * H;
      const e = clamp(Math.min(rx[i], ry[i], W - rx[i], H - ry[i]) / CONFIG.crowd.edge, 0, 1);
      pin[i] = e * e * (3 - 2 * e);
    }
    const index = new Uint16Array(nx * ny * 6);
    for (let j = 0, t = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      const a = j * cols + k, b = a + 1, c = a + cols, d = c + 1;
      index[t++] = a; index[t++] = c; index[t++] = b; index[t++] = b; index[t++] = c; index[t++] = d;
    }

    /* ---------- drawing ---------- */
    const VERT = `#version 300 es
      in vec2 aPos; in vec2 aDisp;
      uniform vec2 uSize, uOff; uniform vec4 uView;      // uView = scale, -, viewport w, viewport h (CSS px); uOff = where the drawing's corner is
      out vec2 vUv;
      void main() {
        vec2 p = (aPos + aDisp) * uView.x + uOff;
        gl_Position = vec4(p.x / uView.z * 2.0 - 1.0, 1.0 - p.y / uView.w * 2.0, 0.0, 1.0);
        vUv = aPos / uSize;
      }`;
    // uData holds one column per person: row 0 = colour before the last touch, -, colour after it,
    // how far the change has come (0..1); row 1 = where they were touched, how loudly they still
    // ring, their note (0..1); row 2 = body centre and radius; row 3 = their colour in the style being replaced, own colour; row 4 = their box.
    const FRAG = `#version 300 es
      precision highp float;
      in vec2 vUv; out vec4 outColor;
      uniform sampler2D uImg, uMap, uData, uPicNow, uPicWas, uKeep, uDry;
      uniform vec2 uOnly;                                 // x > 0: draw only this person; y = 1: only their face, hat and things, over the hair
      uniform vec2 uSize, uRes; uniform float uTime, uScale, uSwap, uLoud;
      uniform vec2 uHow; uniform vec3 uShake, uPaperNow, uPaperWas, uLineNow, uLineWas;
      #define DROPS 14
      uniform vec4 uDrop[DROPS];                          // where, how long ago, how hard
      #define F(id, row) texelFetch(uData, ivec2(id, row), 0)
      bool was;                                          // is this pixel still showing the previous style?
      float hash(vec2 v) { return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 3.1) + 0.15 * vnoise(p * 4.01 + 7.7); }
      vec4 state(int id) { return was ? vec4(F(id, 3).r, 0.0, F(id, 3).r, 1.0) : F(id, 0); }
      int idAt(vec2 uv) { return int(texture(uMap, uv).r * 255.0 + 0.5); }
      vec3 pic(vec2 p) { vec2 uv = p / uSize; return was ? texture(uPicWas, uv).rgb : texture(uPicNow, uv).rgb; }

      // a line sways sideways as a wave runs along it, whichever way it points
      vec2 waveAt(vec2 pos, float k, float ph) {
        vec2 b = 9.0 * vec2(sin(pos.y * 0.013 + 1.3), sin(pos.x * 0.015 + 4.1));
        return vec2(sin((pos.y + b.x) * k - ph) + 0.35 * sin((pos.y - b.y) * k * 1.7 - ph * 1.3),
                    sin((pos.x + b.y) * k - ph + 1.6) + 0.35 * sin((pos.x - b.x) * k * 1.7 - ph * 1.3 + 0.7)) * 0.78;
      }

      // SAND. The picture is made of grains. They fall into place around the fingertip,
      // and while the note sounds they dance: like sand on a ringing plate, they leave
      // the parts that shake and gather along the still lines. Higher note, finer figure.
      vec3 sand(int id, vec2 p, vec3 paper, vec4 z, vec4 T, vec4 k) {
        float d = distance(p, T.xy) / k.z;
        float n = vnoise(p * 0.06 + float(id));
        float l = clamp(z.a * 3.0 - d * 0.62 - n * 0.5, 0.0, 1.0); l = max(l, smoothstep(0.85, 1.0, z.a));
        float up = 1.0 - l, size = clamp(1.7 / uScale, 0.9, 3.4);
        vec2 q = p + vec2((vnoise(p * 0.05 + 9.0) - 0.5) * 26.0 * up, up * up * 46.0);      // where this grain is heading
        vec2 c = floor(q / size), at = (c + 0.5) * size;
        float h = hash(c + 0.7), h2 = hash(c + 5.3);
        float have = mix(z.r, z.b, step(h2, l * l * 1.15));
        have = have >= 0.999 ? 1.1 : 0.16 + have * 0.78;                                   // sparse, denser, whole
        if (max(z.r, z.b) < 0.01 || (z.r < 0.01 && h2 > l * 1.15)) have = 0.0;
        vec2 u = (p - k.xy) / k.z * 1.35; float a = 2.0 + floor(T.w * 3.0), b = a + 1.0 + floor(fract(T.w * 7.3) * 2.0);
        float plate = abs(cos(a * u.x * 1.57) * cos(b * u.y * 1.57) - cos(b * u.x * 1.57) * cos(a * u.y * 1.57));
        float jump = T.z * smoothstep(0.10, 0.75, plate);
        have -= jump * 1.25;
        vec2 shiver = (vec2(hash(c + floor(uTime * 24.0)), hash(c + floor(uTime * 24.0) + 3.3)) - 0.5) * size * 5.0 * T.z;
        vec3 ink = mix(pic(q), pic(at + shiver), clamp(up + T.z * 1.5 + step(have, 1.0), 0.0, 1.0));
        return h < have ? ink : paper;
      }

      // BLUE. The whole person deepens evenly and very slowly, from a breath of colour to
      // the full depth, a little further with every touch. Each note darkens it for a moment.
      vec3 deepen(int id, vec2 p, vec3 paper, vec4 z, vec4 T, vec4 k) {
        float t = z.a, ease = t * t * t * (t * (6.0 * t - 15.0) + 10.0), full = mix(z.r, z.b, ease);
        full *= 1.0 + 0.10 * T.z * (1.0 - full);
        vec3 c = pow(max(pic(p), vec3(0.004)), vec3(full));                                   // thinned like a glaze ...
        float between = 4.0 * full * (1.0 - full), deep = 1.0 - min(c.r, min(c.g, c.b));
        return paper * clamp(mix(c, c * vec3(0.80, 0.95, 1.22), between * deep * step(c.r, c.b)), 0.0, 1.0);      // ... and kept clearly blue on the way down
      }

      // COLLAGE. Three torn sheets slide in from the sides, one with each touch, and
      // throw a soft shadow until the paper lies flat.
      float sheet(int id, vec2 p, vec4 z, vec4 k, float hop, out vec2 from, out float edge) {
        vec2 q = (p - k.xy) / k.z; edge = 9.0; from = p;
        for (int i = 0; i < 3; i++) {
          float b = float(i), here = step((b + 0.5) / 3.0, z.r), come = step((b + 0.5) / 3.0, z.b);
          if (max(here, come) < 0.5) continue;
          float t = clamp(z.a * 1.25 - 0.10 * b, 0.0, 1.0), go = 1.0 - pow(1.0 - t, 3.0);
          float s = mix(here, come, go); if (s < 0.001) continue;
          float side = mod(float(id) + b, 2.0) < 0.5 ? -1.0 : 1.0;
          vec2 o = vec2(side * (1.0 - s) * 2.7 * k.z, (1.0 - s) * 10.0 - hop);
          vec2 r = (p - o - k.xy) / k.z;                                                    // the same spot on the sheet itself
          float tear = (fbm(vec2(r.x * 5.0, b * 7.0 + float(id))) - 0.5) * 0.30 + (vnoise(vec2(r.x * 26.0, b * 3.0)) - 0.5) * 0.05;
          float lo = b < 0.5 ? 9.0 : (0.62 - (b - 1.0) * 0.95) + tear, hi = b > 1.5 ? -9.0 : 0.62 - b * 0.95 + (fbm(vec2(r.x * 5.0, (b + 1.0) * 7.0 + float(id))) - 0.5) * 0.30 + (vnoise(vec2(r.x * 26.0, (b + 1.0) * 3.0)) - 0.5) * 0.05;
          if (r.y < lo && r.y >= hi && abs(r.x) < 2.6) { from = p - o; edge = min(lo - r.y, r.y - hi); return 1.0; }
        }
        return 0.0;
      }
      vec3 collage(int id, vec2 p, vec3 paper, vec4 z, vec4 T, vec4 k) {
        vec2 from; float edge, e2; vec2 f2; float hop = 5.0 * T.z;
        float on = sheet(id, p, z, k, hop, from, edge);
        bool flat_ = z.b > 0.99 && z.a >= 1.0;
        vec3 c = paper;
        if (on > 0.5) {
          c = pic(from);
          if (!flat_) c = mix(c, vec3(0.995, 0.975, 0.94), smoothstep(0.030, 0.018, edge) * 0.9);   // the white core of a tear
        } else {
          float sh = 0.0;
          for (int i = 1; i <= 4; i++) sh += sheet(id, p - vec2(0.7, 1.25) * float(i) * (1.3 + T.z), z, k, hop, f2, e2);
          c *= 1.0 - 0.055 * sh;
        }
        return c;
      }

      // INK. A drop falls into water: the colour feathers outward with a dark wet rim,
      // still drifting while the string rings.
      vec3 inkwater(int id, vec2 p, vec3 paper, vec4 z, vec4 T, vec4 k) {
        float d = distance(p, T.xy) / k.z, n = fbm(p * 0.040 + float(id)) - 0.5, wet = 1.0 - z.a;
        float front = z.a * 3.7 - d - n * 1.8 - 0.30 * (vnoise(p * 0.19) - 0.5);
        float R = max(smoothstep(0.0, 0.34, front), smoothstep(0.86, 1.0, z.a));
        vec2 w = p * 0.021 + uTime * 0.10;
        vec2 swirl = (vec2(fbm(w), fbm(w + 13.7)) - 0.5) * 2.0;
        float depth0 = z.r > 0.0 ? 0.30 + 0.70 * z.r : 0.0, depth1 = z.b > 0.0 ? 0.30 + 0.70 * z.b : 0.0;
        vec3 c = pic(p + swirl * (34.0 * wet * wet + 5.0 * T.z));
        float rim = exp(-pow((front - 0.13) / 0.14, 2.0)) * wet * step(z.r, z.b);
        c = mix(paper, c, mix(depth0, depth1, R));
        return c * mix(vec3(1.0), 0.35 + 0.65 * pic(p + swirl * 20.0), rim * 0.75);
      }

      // FLUFF. Everyone starts soaked: almost white, the fur stuck down in clumps. Wherever the
      // hand rubs, that spot dries: the colour comes back and the drawn outline dissolves into hair.
      float dryAt(int id, vec2 p) {                          // how dry they are just here (each person has an 8 x 8 patch)
        vec4 b = F(id, 4); vec2 g = clamp((p - b.xy) / (b.zw - b.xy) * 8.0 - 0.5, vec2(0.0), vec2(6.999)); ivec2 i = ivec2(g), o = ivec2((id % 16) * 8, (id / 16) * 8); vec2 f = fract(g);
        return mix(mix(texelFetch(uDry, o + i, 0).r, texelFetch(uDry, o + i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uDry, o + i + ivec2(0, 1), 0).r, texelFetch(uDry, o + i + ivec2(1, 1), 0).r, f.x), f.y);
      }
      vec3 felt(int id, vec2 p, float a) {
        vec2 uv = p / uSize; vec3 full = pic(p), soft = was ? textureLod(uPicWas, uv, 3.0).rgb : textureLod(uPicNow, uv, 3.0).rgb, own = F(id, 3).gba;
        vec4 k = F(id, 2); vec2 q = (p - k.xy) / k.z;
        float lock = vnoise(vec2(p.x * 0.17 - q.x * q.y * 3.0, p.y * 0.035 + float(id))), low = smoothstep(0.0, 1.7, q.y);
        vec3 wet = mix(vec3(0.985, 0.988, 0.995), own, 0.10 + 0.12 * smoothstep(0.35, 0.8, lock)) * (1.0 - 0.055 * smoothstep(0.45, 0.85, lock) - 0.05 * low);
        vec3 thing = mix(mix(vec3(dot(soft, vec3(0.333))), soft, 0.4), vec3(1.0), 0.55); thing = mix(thing, soft, a);
        wet = mix(thing, wet, smoothstep(0.35, 0.75, texture(uKeep, uv).b));
        return mix(wet, full, smoothstep(0.12, 0.95, a));
      }

      void main() {
        // while styles change, the new one washes across from the buttons
        was = false;
        if (uSwap < 1.0) {
          vec2 f = (gl_FragCoord.xy - vec2(uRes.x > uRes.y ? uRes.x : uRes.x * 0.5, uRes.x > uRes.y ? uRes.y * 0.5 : 0.0)) / max(uRes.x, uRes.y);
          was = length(f) + (fbm(gl_FragCoord.xy / uRes.x * 9.0) - 0.5) * 0.30 > uSwap * 1.40;
        }
        float how = was ? uHow.y : uHow.x; vec3 paper = was ? uPaperWas : uPaperNow, lineCol = was ? uLineWas : uLineNow;
        vec2 p = vUv * uSize, off = vec2(0.0); float glint = 0.0;

        // water: rings spread from every drop and bend whatever lies beneath them
        if (how > 2.5 && how < 3.5) for (int i = 0; i < DROPS; i++) {
          vec4 D = uDrop[i]; if (D.w <= 0.0) continue;
          vec2 v = p - D.xy; float r = length(v) + 0.001, x = r - D.z * 150.0;
          float w = D.w * exp(-D.z * 1.25) * exp(-r / 300.0) * exp(-x * x / (900.0 + 1500.0 * D.z)) * smoothstep(0.0, 14.0, r);
          off += v / r * sin(x * 0.21) * w * 6.5; glint += cos(x * 0.21) * w * (v.x + v.y) / r * -0.7;
        }
        if (uLoud > 0.5 && !was && uShake.x > 0.0) {
          // the note runs along the touched person's lines (averaged over a small ring,
          // so a line shared by two people moves as one)
          float e = F(idAt(vUv), 1).z * 2.0;
          for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; e += F(idAt(vUv + vec2(cos(a), sin(a)) * 5.0 / uSize), 1).z; }
          if (e > 0.01) off += waveAt(p, 6.2831853 / uShake.y, uShake.z) * e / 10.0 * uShake.x;
        }
        vec2 rim = min(p, uSize - p); off *= smoothstep(0.0, 12.0, min(rim.x, rim.y));
        p += off; vec2 uv = p / uSize;

        vec3 sheetCol = paper;
        vec3 col = sheetCol;
        // a few taps around the pixel soften the colour's edge where the line has gaps
        vec2 px = 0.5 / uSize; int ids[5];
        ids[0] = idAt(uv); ids[1] = idAt(uv + px); ids[2] = idAt(uv - px); ids[3] = idAt(uv + vec2(px.x, -px.y)); ids[4] = idAt(uv + vec2(-px.x, px.y));
        int id = 0;
        for (int i = 0; i < 5; i++) if (id == 0 && ids[i] > 0 && (how > 3.5 || max(state(ids[i]).r, state(ids[i]).b) > 0.004)) id = ids[i];
        if (id > 0) {
          float w = 0.0; for (int i = 0; i < 5; i++) if (ids[i] == id) w += i == 0 ? 2.0 : 1.0;
          vec4 z = state(id), T = F(id, 1), k = F(id, 2);
          vec3 c = how < 0.5 ? sand(id, p, sheetCol, z, T, k) : how < 1.5 ? deepen(id, p, sheetCol, z, T, k) : how < 2.5 ? collage(id, p, sheetCol, z, T, k) : how < 3.5 ? inkwater(id, p, sheetCol, z, T, k) : felt(id, p, dryAt(id, p));
          col = mix(sheetCol, c, w / 6.0);
        }
        float line = min(1.0, texture(uImg, uv).r * 1.05);
        if (how > 3.5) {
          int own = idAt(uv); vec4 keep = texture(uKeep, uv);
          if (uOnly.x > 0.5 && own != int(uOnly.x)) discard;
          if (uOnly.y > 0.5) {                                  // their face and things, laid back over the hair
            float ink = (1.0 - line) * max(keep.r, 1.0 - smoothstep(0.12, 0.55, dryAt(own, p))), thing = smoothstep(0.55, 0.30, keep.b) * smoothstep(0.02, 0.10, 1.0 - max(0.0, (max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b))) * 7.0));
            float al = max(ink, thing); if (al < 0.02) discard;
            outColor = vec4(mix(col, lineCol, ink / max(al, 0.001)) * al, al); return;
          }
          if (line < 0.985) {                                   // an outline belongs to whoever stands in front of it, and goes when they are combed
            int front = own; float nearest = own > 0 ? F(own, 2).w : 0.0;
            for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; int o = idAt(uv + vec2(cos(a), sin(a)) * 5.0 / uSize); if (o > 0 && F(o, 2).w > nearest) { nearest = F(o, 2).w; front = o; } }
            if (front > 0) line = mix(line, mix(1.0, line, keep.r), smoothstep(0.30, 0.85, dryAt(front, p)));
          }
        }
        col = mix(lineCol, col, line);
        col += glint * (glint > 0.0 ? 0.16 : 0.10);                                           // light on the ripples
        outColor = vec4(col, 1.0);
      }`;
    // One hair is a thin curved ribbon rooted in a person's felt. It is there all the time,
    // pressed flat; combing stands it up with a little spring, and the hand's movement parts it.
    const HAIR_V = `#version 300 es
      precision highp float; precision highp sampler2D;
      in vec2 aAt; in vec4 aRoot, aSeed;                   // aAt = along (0..1), side; aRoot = x, y, person, rim; aSeed = four random numbers
      uniform sampler2D uData, uDisp, uPic, uDry; uniform vec2 uSize, uOff, uGrid; uniform vec4 uView, uComb; uniform vec2 uHand; uniform float uTime, uLong, uShow;
      out vec4 vCol;
      vec2 bend(vec2 p) {                                    // where the squishy sheet has carried this root
        vec2 g = clamp(p / uSize * uGrid, vec2(0.0), uGrid - 0.001); ivec2 i = ivec2(g); vec2 f = fract(g);
        return mix(mix(texelFetch(uDisp, i, 0).xy, texelFetch(uDisp, i + ivec2(1, 0), 0).xy, f.x), mix(texelFetch(uDisp, i + ivec2(0, 1), 0).xy, texelFetch(uDisp, i + ivec2(1, 1), 0).xy, f.x), f.y);
      }
      void main() {
        int id = int(aRoot.z + 0.5); vec4 T = texelFetch(uData, ivec2(id, 1), 0), k = texelFetch(uData, ivec2(id, 2), 0), b = texelFetch(uData, ivec2(id, 4), 0);
        vec2 root = aRoot.xy, g = clamp((root - b.xy) / (b.zw - b.xy) * 8.0 - 0.5, vec2(0.0), vec2(6.999)), f = fract(g); ivec2 i = ivec2(g), o = ivec2((id % 16) * 8, (id / 16) * 8);
        float dry = mix(mix(texelFetch(uDry, o + i, 0).r, texelFetch(uDry, o + i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uDry, o + i + ivec2(0, 1), 0).r, texelFetch(uDry, o + i + ivec2(1, 1), 0).r, f.x), f.y);
        dry = clamp(dry * 1.25 - aSeed.x * 0.22, 0.0, 1.0);                                       // hairs let go one after another
        float loose = smoothstep(0.02, 0.45, dry), up = smoothstep(0.20, 1.0, dry), t = aAt.x;
        vec2 q = (root - k.xy) / k.z, h = root - uHand; float push = exp(-dot(h, h) / 4200.0);

        // wet: strands run down the body and stick together, meeting in points
        vec2 cell = vec2(12.0, 21.0), c = floor(root / cell + vec2(0.0, 0.5 * mod(floor(root.x / cell.x), 2.0))), j = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5);
        vec2 mid = (c + vec2(0.5, 0.5 - 0.5 * mod(c.x, 2.0)) + (j - 0.5) * 0.5) * cell, down = normalize(vec2(q.x * 0.55 + (j.x - 0.5) * 0.35, 1.0));
        vec2 tip = mid + down * (15.0 + 9.0 * j.y) + uComb.xy * push * 9.0;
        vec2 straight = root + down * 17.0 * t, wetP = mix(straight, tip, pow(t, 1.25) * 0.92);

        // dry: every hair for itself, standing out from the body
        vec2 out_ = normalize(root - k.xy + vec2(0.01, -0.35 * k.z)); float near = clamp(length(q), 0.0, 1.2);
        float ang = (aSeed.y - 0.5) * mix(2.6, 1.3, aRoot.w) + sin(uTime * (1.1 + aSeed.z) + aSeed.x * 40.0) * (0.05 + 0.25 * T.z) + sin(uTime * 31.0 + aSeed.y * 50.0) * push * length(uComb.xy) * 0.35;
        vec2 dir = normalize(mix(vec2(aSeed.z - 0.5, 0.55), out_, clamp(near + aRoot.w * 0.4, 0.0, 1.0)) + vec2(0.0, 0.001));
        dir = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * dir;
        dir += (uComb.xy * 1.5 + normalize(h + 0.01) * uComb.z * 0.5) * push;                      // parting under the hand
        float len = uLong * (0.45 + 0.75 * aSeed.w) * mix(0.72, 1.0, aRoot.w) * clamp(k.z / 78.0, 0.6, 1.25) * (0.35 + 0.65 * up) * (1.0 + 0.30 * T.z);
        vec2 side = vec2(-dir.y, dir.x), curl = side * (aSeed.x - 0.5) * 0.75 + vec2(0.0, 0.34), dryP = root + dir * len * t + curl * len * t * t;

        float s0 = max(0.0, t - 0.06), s1 = min(1.0, t + 0.06);                                    // direction of the strand here, for its width
        vec2 w0 = mix(mix(root + down * 17.0 * s0, tip, pow(s0, 1.25) * 0.92), root + dir * len * s0 + curl * len * s0 * s0, loose), w1 = mix(mix(root + down * 17.0 * s1, tip, pow(s1, 1.25) * 0.92), root + dir * len * s1 + curl * len * s1 * s1, loose);
        vec2 p = mix(wetP, dryP, loose) + bend(root), tan_ = normalize(w1 - w0 + 0.0001);
        float wide = max(mix(1.9, 1.25, loose), 0.95 / uView.x) * (1.0 - t * mix(0.55, 0.85, loose));
        p += vec2(-tan_.y, tan_.x) * aAt.y * wide * 0.5;
        vec2 s = p * uView.x + uOff; gl_Position = vec4(s.x / uView.z * 2.0 - 1.0, 1.0 - s.y / uView.w * 2.0, 0.0, 1.0);

        vec3 col = textureLod(uPic, root / uSize, 2.4).rgb, own = texelFetch(uData, ivec2(id, 3), 0).gba;
        vec3 fluffy = aSeed.z < 0.30 ? pow(col, vec3(1.7)) : mix(col, vec3(1.0), 0.15 + 0.55 * aSeed.w * t);
        float across = clamp((root.x - mid.x) / 7.0, -1.0, 1.0);                                   // each clump is lit from the left, shaded on the right
        vec3 soaked = mix(vec3(1.0), own, 0.16) * (0.93 - 0.115 * across - 0.05 * t); if (aSeed.z > 0.86) soaked = vec3(1.0);
        vec3 cc = mix(soaked, fluffy, smoothstep(0.10, 0.85, dry));
        float al = mix(0.85 - 0.25 * t, 0.80 - 0.45 * t, loose) * uShow; vCol = vec4(min(cc, vec3(1.0)) * al, al);
      }`;
    const HAIR_F = `#version 300 es
      precision mediump float; in vec4 vCol; out vec4 o; void main() { o = vCol; }`;
    const shader = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const hairProg = gl.createProgram();
    gl.attachShader(hairProg, shader(gl.VERTEX_SHADER, HAIR_V)); gl.attachShader(hairProg, shader(gl.FRAGMENT_SHADER, HAIR_F)); gl.linkProgram(hairProg);
    if (!gl.getProgramParameter(hairProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(hairProg));
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const U = (n) => gl.getUniformLocation(prog, n);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, rest, gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const dispBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dispBuf); gl.bufferData(gl.ARRAY_BUFFER, disp, gl.DYNAMIC_DRAW);
    const aDisp = gl.getAttribLocation(prog, 'aDisp'); gl.enableVertexAttribArray(aDisp); gl.vertexAttribPointer(aDisp, 2, gl.FLOAT, false, 0, 0);
    const sheetBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const tex = (unit, setup) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); setup(); return t; };
    const params = (min, mag) => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    tex(0, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D); params(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    });
    tex(1, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, ids); params(gl.NEAREST, gl.NEAREST); });
    // two style pictures are bound at a time: the current one and the one it replaces
    const makePic = (im) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); params(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); return t; };
    const pics = { [first]: makePic(firstPic) }, coming = {};
    const fetchPic = (name) => (pics[name] && (name !== 'fluff' || fur) ? Promise.resolve() : coming[name] || (coming[name] = (async () => {
      const im = await picture(name);
      if (name === 'fluff') growFur(await loadImage('styles/fluff-map.png?v=3'), im);
      if (!pics[name]) pics[name] = makePic(im);
    })()));

    /* ---------- fur ---------- */
    let fur = null;
    // dryness is what you see; it glides toward dryGoal, which is what the hand changes
    const dryness = new Float32Array(128 * 128), dryGoal = new Float32Array(128 * 128), patch = (id, x, y) => ((id >> 4) * 8 + y) * 128 + (id & 15) * 8 + x;
    let soaking = 0;                                            // seconds of getting wet again after Start over
    // The hand rubs one person: the spot under it dries, faster the more it moves, and the
    // warmth creeps outward. Once they are nearly done, the rest puffs up by itself.
    function rub(p, dt) {
      const [x0, y0, x1, y1] = p.box, quick = Math.min(420, Math.hypot(ptr.vx, ptr.vy)), gain = (0.60 + quick / 130) * STYLES.fluff.rub * dt, wide = 2 * Math.pow(Math.max(46, p.r * 0.72), 2);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const i = patch(p.id, x, y), dx = x0 + (x + 0.5) / 8 * (x1 - x0) - ptr.x, dy = y0 + (y + 0.5) / 8 * (y1 - y0) - ptr.y;
        const round = Math.max(x ? dryGoal[i - 1] : 0, x < 7 ? dryGoal[i + 1] : 0, y ? dryGoal[i - 128] : 0, y < 7 ? dryGoal[i + 128] : 0);
        dryGoal[i] = Math.min(1, dryGoal[i] + gain * Math.exp(-(dx * dx + dy * dy) / wide) + Math.max(0, round - dryGoal[i]) * 0.7 * dt);
      }
    }
    function weigh(p) {                                         // how dry they are altogether, 0..1
      let sum = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) sum += dryGoal[patch(p.id, x, y)] * p.fur[y * 8 + x];
      return sum;
    }
    function dryStep(dt) {
      if (!fur || style !== 'fluff') return;
      if (soaking > 0) { soaking -= dt; const f = Math.exp(-dt * 7); for (let i = 0; i < dryness.length; i++) { dryness[i] = soaking > 0 ? dryness[i] * f : 0; dryGoal[i] = 0; } gliding = soaking > 0; return; }
      const ease = 1 - Math.exp(-dt * 5.5); gliding = false;
      for (let i = 0; i < dryness.length; i++) { const d = dryGoal[i] - dryness[i]; if (d !== 0) { if (Math.abs(d) < 0.003) dryness[i] = dryGoal[i]; else { dryness[i] += d * ease; gliding = true; } } }
      const h = hovered && hoverReal ? people[hovered] : null;
      if (h && h.level < 3) rub(h, dt);
      for (const p of everyone) {
        if (p.level >= 3 || (p !== h && p.level < 1.65)) continue;
        if (p.level >= 1.65) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const i = patch(p.id, x, y); dryGoal[i] = Math.min(1, dryGoal[i] + 0.50 * dt); }
        const now = weigh(p); p.level = now > 0.995 ? 3 : now * 3; p.a0 = p.a1 = p.amt = p.level / 3; p.rev = 1;
        if (p.level === 3) { p.e = 1; sound.poof(p); }           // done: one last puff
        tally = true;
      }
    }
    let tally = false, gliding = false;
    function growFur(map, colours) {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(map, 0, 0, W, H);
      const px = x.getImageData(0, 0, W, H).data, furry = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && px[(Y * W + X) * 4 + 2] > 128, lined = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && px[(Y * W + X) * 4] > 90;
      gl.activeTexture(gl.TEXTURE5); const keep = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, keep); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map); params(gl.LINEAR, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE6); const bends = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, bends); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, cols, rows, 0, gl.RG, gl.FLOAT, disp); params(gl.NEAREST, gl.NEAREST);
      gl.activeTexture(gl.TEXTURE7); const dryTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dryTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 128, 128, 0, gl.RED, gl.FLOAT, dryness); params(gl.NEAREST, gl.NEAREST);
      // where hair may grow: on fur, clear of faces and things; the rim gets a denser share
      const spots = people.map(() => [[], []]), top = people.map(() => 1e9), box = people.map(() => [1e9, 1e9, 0, 0]), hue = people.map(() => [0, 0, 0, 0]);
      x.drawImage(colours, 0, 0, W, H); const art = x.getImageData(0, 0, W, H).data;           // everyone's own colour, averaged from the picture
      for (let Y = 1; Y < H; Y += 2) for (let X = 1; X < W; X += 2) {
        const id = ids[Y * W + X]; if (!id) continue; const b = box[id]; b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Y); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Y);
        if (!furry(X, Y)) continue; hue[id][3]++; const q = (Y * W + X) * 4; for (let n = 0; n < 3; n++) hue[id][n] += art[q + n]; top[id] = Math.min(top[id], Y);
        if (X < 16 || X > W - 16 || Y > H - 30 || lined(X, Y) || lined(X - 5, Y) || lined(X + 5, Y) || lined(X, Y - 5) || lined(X, Y + 5)) continue;
        const rim = [[-9, 0], [9, 0], [0, -9], [6, -7], [-6, -7]].some(([a, b2]) => idAt(X + a, Y + b2) !== id);
        spots[id][rim ? 1 : 0].push(X, Y);
      }
      for (const p of everyone) { const own = [], c4 = hue[p.id], n = Math.max(1, c4[3]); for (let i = 0; i < 3; i++) own[i] = c4[i] / n / 255;
        const grey = (own[0] + own[1] + own[2]) / 3; for (let i = 0; i < 3; i++) data[(3 * 256 + p.id) * 4 + 1 + i] = clamp(grey + (own[i] - grey) * 1.45 - 0.005, 0, 1); }      // clear, not muddy
      for (const p of everyone) {
        const b = box[p.id]; p.box = [b[0] - 1, b[1] - 1, b[2] + 2, b[3] + 2]; data.set(p.box, (4 * 256 + p.id) * 4);
        const n = new Float32Array(64), [x0, y0, x1, y1] = p.box; let all = 0;
        for (let Y = b[1]; Y <= b[3]; Y += 2) for (let X = b[0]; X <= b[2]; X += 2) if (ids[Y * W + X] === p.id && furry(X, Y)) { n[Math.min(7, Math.floor((Y - y0) / (y1 - y0) * 8)) * 8 + Math.min(7, Math.floor((X - x0) / (x1 - x0) * 8))]++; all++; }
        p.fur = n.map((v) => v / Math.max(1, all));             // how much of their fur lies in each part of the patch
      }
      let seed = 77; const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const each = Math.round(STYLES.fluff.hairs * (Math.min(innerWidth, innerHeight) < 600 ? 0.7 : 1)), all = [], order = everyone.slice().sort((a, b) => top[a.id] - top[b.id]);   // people further back first
      const cells = [];
      for (const p of order) {
        const [mid, rim] = spots[p.id], share = clamp(p.r / 78, 0.5, 1.5); p.hairFrom = all.length / 8;
        for (const [list, n] of [[mid, each * 0.52 * share], [rim, each * 0.62 * share]]) if (list.length) for (let i = 0; i < Math.min(n, list.length / 2); i++) { const at = Math.floor(R() * list.length / 2) * 2; all.push(list[at] + R() * 2 - 1, list[at + 1] + R() * 2 - 1, p.id, list === rim ? 1 : 0, R(), R(), R(), R()); }
        p.hairs = all.length / 8 - p.hairFrom;
        const b = box[p.id], x0 = clamp(Math.floor(b[0] / W * nx) - 1, 0, nx - 1), x1 = clamp(Math.ceil(b[2] / W * nx) + 1, 0, nx), y0 = clamp(Math.floor(b[1] / H * ny) - 1, 0, ny - 1), y1 = clamp(Math.ceil(b[3] / H * ny) + 1, 0, ny);
        data[(2 * 256 + p.id) * 4 + 3] = order.indexOf(p) + 1;
        p.cellFrom = cells.length; for (let j = y0; j < y1; j++) for (let k = x0; k < x1; k++) { const a = j * cols + k; cells.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); } p.cells = cells.length - p.cellFrom;
        const m = 34; p.reach = order.slice(0, order.indexOf(p)).filter((q) => { const o = box[q.id]; return o[0] - m < b[2] && o[2] + m > b[0] && o[1] - m < b[3] && o[3] + m > b[1]; });    // whose hair could fall across them
      }
      const cellBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cellBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetBuf);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const strip = []; for (let i = 0; i <= 5; i++) strip.push(i / 5, -1, i / 5, 1);
      const at = gl.getAttribLocation(hairProg, 'aAt'), root = gl.getAttribLocation(hairProg, 'aRoot'), sd = gl.getAttribLocation(hairProg, 'aSeed');
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      const hairBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, hairBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all), gl.STATIC_DRAW);
      for (const loc of [root, sd]) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); }
      gl.bindVertexArray(null);
      const v = {}; for (const n of ['uData', 'uDisp', 'uPic', 'uDry', 'uSize', 'uOff', 'uGrid', 'uView', 'uComb', 'uHand', 'uTime', 'uLong', 'uShow']) v[n] = gl.getUniformLocation(hairProg, n);
      gl.useProgram(hairProg); gl.uniform1i(v.uData, 2); gl.uniform1i(v.uDisp, 6); gl.uniform1i(v.uPic, 3); gl.uniform1i(v.uDry, 7); gl.uniform2f(v.uSize, W, H); gl.uniform2f(v.uGrid, nx, ny); gl.useProgram(prog);
      fur = { keep, bends, dryTex, vao, hairBuf, cellBuf, root, sd, v, order };
    }
    const comb = { x: 0, y: 0, z: 0 };                          // the hand's recent movement, smoothed
    function drawFur(show, layered) {
      const v = fur.v, view = [scale, 0, vw, vh], oy = offY - (fit ? 0 : window.scrollY || 0);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, fur.bends); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RG, gl.FLOAT, disp);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pics.fluff);
      gl.useProgram(hairProg);
      gl.uniform4f(v.uView, ...view); gl.uniform2f(v.uOff, offX, oy); gl.uniform1f(v.uTime, clock); gl.uniform1f(v.uLong, STYLES.fluff.length); gl.uniform1f(v.uShow, show);
      gl.uniform4f(v.uComb, comb.x, comb.y, comb.z, 0); gl.uniform2f(v.uHand, ptr.x, ptr.y);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, fur.dryTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 128, gl.RED, gl.FLOAT, dryness);
      const sheet = (p, over) => { gl.useProgram(prog); gl.uniform2f(u.uOnly, p.id, over); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fur.cellBuf); gl.drawElements(gl.TRIANGLES, p.cells, gl.UNSIGNED_SHORT, p.cellFrom * 2); };
      for (const p of fur.order) {                              // from the back of the crowd to the front
        if (layered && p.reach.length) sheet(p, 0);
        if (!p.hairs) continue;
        gl.useProgram(hairProg); gl.bindVertexArray(fur.vao); gl.bindBuffer(gl.ARRAY_BUFFER, fur.hairBuf);
        gl.vertexAttribPointer(fur.root, 4, gl.FLOAT, false, 32, p.hairFrom * 32); gl.vertexAttribPointer(fur.sd, 4, gl.FLOAT, false, 32, p.hairFrom * 32 + 16);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 12, p.hairs); gl.bindVertexArray(null);
        if (layered) sheet(p, 1);
      }
      gl.disable(gl.BLEND); gl.useProgram(prog); gl.uniform2f(u.uOnly, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetBuf);
    }

    // Everyone has one note, the same in every style: higher up the drawing is higher.
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];       // pentatonic, so any order sounds fine
    for (const p of everyone) p.note = clamp(Math.round((1 - p.y / H) * 10 + (p.id % 3) - 1), 0, 10);
    const pitch = (n) => 220 * Math.pow(2, SCALE[n] / 12), noteOf = (p) => pitch(p.note);
    // ... and a short melody that starts on it, also the same in every style
    const TUNES = [[0, 1, 2, 4, 2], [0, 2, 1, 2, 0], [0, -1, 1, 2, 4], [0, 2, 4, 2, 1], [0, 1, -1, 0, 2], [0, -2, -1, 1, 0]], WHEN = [0, 1, 2, 3, 4.5];
    for (const p of everyone) {
      p.sung = p.note;
      p.tune = TUNES[p.id % TUNES.length].map((d) => { const n = p.note + d; return n < 0 ? -n : n > 10 ? 20 - n : n; });
    }

    const ROWS = 5, data = new Float32Array(256 * ROWS * 4);
    for (const p of everyone) data.set([p.x, p.y, p.r], (2 * 256 + p.id) * 4);
    tex(2, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, ROWS, 0, gl.RGBA, gl.FLOAT, data); params(gl.NEAREST, gl.NEAREST); });
    gl.uniform1i(U('uImg'), 0); gl.uniform1i(U('uMap'), 1); gl.uniform1i(U('uData'), 2); gl.uniform1i(U('uPicNow'), 3); gl.uniform1i(U('uPicWas'), 4); gl.uniform1i(U('uKeep'), 5); gl.uniform1i(U('uDry'), 7);
    gl.uniform2f(U('uSize'), W, H);
    const u = {}; for (const n of ['uView', 'uOff', 'uTime', 'uScale', 'uHow', 'uSwap', 'uLoud', 'uShake', 'uRes', 'uPaperNow', 'uPaperWas', 'uLineNow', 'uLineWas', 'uDrop', 'uOnly']) u[n] = U(n);

    // ripples on the water: [x, y, seconds ago (negative = still falling), strength]
    const DROPS = 14, drops = [], dropData = new Float32Array(DROPS * 4);
    function drip(x, y, hard, after) { if (drops.length >= DROPS) drops.shift(); drops.push([x, y, -(after || 0), hard]); }

    let scale = 1, vw = 1, vh = 1, offX = 0, offY = 0, fit = false;
    const dock = document.getElementById('dock');
    function layout() {
      const wide = window.innerWidth > window.innerHeight;
      fit = !!dock && !(wide && window.innerHeight <= 480);
      document.body.classList.toggle('fit', fit);
      vw = document.documentElement.clientWidth || window.innerWidth || 1; vh = window.innerHeight || 1;
      if (fit && wide) {
        const pad = clamp(vh * 0.03, 14, 36), gap = clamp(vw * 0.045, 28, 80), panel = dock.offsetWidth;
        scale = Math.min((vh - pad * 2) / H, (vw - panel - gap * 3) / W);
        offX = (vw - (W * scale + gap + panel)) / 2; offY = (vh - H * scale) / 2;
        dock.style.setProperty('--x', Math.round(offX + W * scale + gap) + 'px');
      } else if (fit) {
        const top = 10, room = vh - dock.offsetHeight - top;
        scale = Math.min(vw / W, room / H);
        offX = (vw - W * scale) / 2; offY = top + Math.max(0, (room - H * scale) / 2);
      } else { scale = vw / W; offX = offY = 0; }
      spacer.style.height = fit ? '0px' : Math.round(H * scale) + (dock ? dock.offsetHeight + 28 : 0) + 'px';
      const dpr = Math.min(window.devicePixelRatio || 1, vw < 600 ? 3 : 2);
      canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    }
    const toDrawing = (cx, cy) => [(cx - offX) / scale, (cy - offY + (fit ? 0 : window.scrollY)) / scale];

    /* ---------- modes ---------- */
    let style = first, styleWas = first, swap = 1, wanted = first;
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = (c) => `rgb(${c.join(',')})`;
    function paintPage() { document.documentElement.style.setProperty('--paper', css(STYLES[style].paper)); document.documentElement.style.setProperty('--ink', css(STYLES[style].line)); const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = css(STYLES[style].paper); }
    function setStyle(name) {
      if (!STYLES[name]) return;
      wanted = name;
      fetchPic(name).then(() => {
        if (wanted !== name || name === style) return;
        for (const p of everyone) {                 // each style keeps its own progress
          p.levels[style] = p.level; p.old = p.amt; p.level = p.levels[name] || 0;
          p.a0 = p.a1 = p.amt = restAmt(p); p.rev = 1; p.e = 0;
        }
        sound.stop(); showProgress(true);
        styleWas = style; style = name; swap = calm ? 1 : 0; drops.length = 0;
        paintPage(); sound.styleChanged(); wake();
      });
    }
    function draw() {
      let loud = 0;
      for (const p of everyone) {
        data.set([p.a0, 0, p.a1, p.rev], p.id * 4); data.set([p.tx, p.ty, p.e, p.sung / 10], (256 + p.id) * 4);
        data[(3 * 256 + p.id) * 4] = p.old || 0;
        if (p.e > 0.01) loud = 1;
      }
      gl.activeTexture(gl.TEXTURE2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, ROWS, gl.RGBA, gl.FLOAT, data);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pics[style]);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, pics[styleWas]);
      gl.bindBuffer(gl.ARRAY_BUFFER, dispBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, disp);
      const Z = STYLES[style], Y = STYLES[styleWas], c01 = (loc, c) => gl.uniform3f(loc, c[0] / 255, c[1] / 255, c[2] / 255);
      gl.uniform4f(u.uView, scale, 0, vw, vh); gl.uniform2f(u.uOff, offX, offY - (fit ? 0 : window.scrollY || 0));
      gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uScale, scale); gl.uniform2f(u.uHow, Z.how, Y.how); gl.uniform1f(u.uSwap, swap);
      gl.uniform2f(u.uRes, canvas.width, canvas.height); gl.uniform1f(u.uLoud, loud);
      c01(u.uPaperNow, Z.paper); c01(u.uPaperWas, Y.paper); c01(u.uLineNow, Z.line); c01(u.uLineWas, Y.line);
      gl.uniform3f(u.uShake, Z.shake * (calm ? 0.3 : 1), Z.wave || 40, clock * 6.2832 * (Z.hz || 0));
      dropData.fill(0); drops.forEach((d, i) => { if (d[2] >= 0) dropData.set([d[0], d[1], d[2], d[3] * (calm ? 0.3 : 1)], i * 4); });
      gl.uniform4fv(u.uDrop, dropData);
      gl.clearColor(Z.paper[0] / 255, Z.paper[1] / 255, Z.paper[2] / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (fur) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, fur.keep); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, fur.dryTex); }
      gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
      if (fur && style === 'fluff') drawFur(clamp(swap * 2 - 1, 0, 1), swap >= 1);
    }

    /* ---------- sound ---------- */
    // voices.js decides what a note sounds like; left is left.
    const sound = (() => {
      let ctx = null, voices = null, on = true, waiting = null;
      const panOf = (p) => clamp((p.x / W - 0.5) * 1.3, -0.7, 0.7);
      let bus = null, timers = [], song = null, sungAt = 0, turn = 0;
      // Touching someone plays their melody. It lasts only as long as the hand stays:
      // moving away lets whatever is sounding fade and drops the rest.
      function speak(p) {
        stop();
        const mine = bus = voices.open(style, panOf(p)), Z = STYLES[style];
        const sing = (i) => {
          p.sung = p.tune[i]; mine.play(pitch(p.tune[i]), ctx.currentTime + 0.005, i, p);
          if (i) { p.e = Math.max(p.e, 0.85); if (style === 'ink') rippleFor(p, i); wake(); }
        };
        sing(0); sungAt = ctx.currentTime; turn = 0;
        if (style !== 'collage' && style !== 'fluff') for (let i = 1; i < p.tune.length; i++) timers.push(setTimeout(() => { if (bus === mine) sing(i); }, WHEN[i] * Z.beat * 1000));
      }
      function stop() {
        timers.forEach(clearTimeout); timers = [];
        if (bus) { bus.close(); bus = null; }
        if (song && !hovered) { song.close(); song = null; }
      }

      // Collage only: everyone already pasted in keeps playing their part of one song.
      // Each person owns a beat in a four-bar loop, so the crowd fills it in as it fills up.
      const BEAT = 60 / 96 / 2, STEPS = 32;                      // eighth notes at 96 bpm, four bars
      const PLACE = { sun: [0, 8, 16, 24, 6, 22], hill: [4, 12, 20, 28], wave: [0, 16], moon: [2, 10, 18, 26, 13, 29], bird: [3, 19, 11, 27], tulip: [2, 6, 10, 14, 18, 22, 26, 30], leaf: [5, 21, 13, 29], branch: [1, 5, 7, 9, 13, 15, 17, 21, 23, 25, 29, 31], paper: [4, 12, 20, 28, 7, 15, 23, 31] };
      const seat = new Map(), taken = {};
      for (const p of everyone.slice().sort((a, b) => a.x - b.x)) { const n = taken[p.part] = (taken[p.part] || 0) + 1, list = PLACE[p.part] || PLACE.paper; seat.set(p, list[(n - 1) % list.length]); }
      let step = 0, next = 0, timer = 0;
      function band() {
        if (!ctx || ctx.state !== 'running' || !on || style !== 'collage' || !hovered) return;      // the band plays only while a hand is on the crowd
        if (!song) song = voices.open('collage', 0);
        if (next < ctx.currentTime - 0.3) next = ctx.currentTime + 0.05;
        while (next < ctx.currentTime + 0.14) {
          const now = step % STEPS, swing = step % 2 ? BEAT * 0.14 : 0, here = everyone.filter((p) => p.level > 0 && seat.get(p) === now);
          const crowded = {};
          for (const p of here) {
            crowded[p.part] = (crowded[p.part] || 0) + 1;
            if (crowded[p.part] > 2) continue;                     // two of a kind on a beat is plenty
            song.band(p.part, p.note, Math.floor(now / 8), next + swing, panOf(p), 0.5 + 0.5 * p.level / CONFIG.color.touches);
            setTimeout(() => { if (style === 'collage' && hovered && !document.hidden) { p.e = Math.max(p.e, 0.55); wake(); } }, Math.max(0, (next + swing - ctx.currentTime) * 1000));
          }
          step++; next += BEAT;
        }
      }
      function tune() { clearInterval(timer); timer = 0; if (style === 'collage' && on && !document.hidden) timer = setInterval(band, 40); }
      document.addEventListener('visibilitychange', tune);
      return {
        get on() { return on; },
        // Sound is on from the start, but a browser stays silent until the first
        // click, key press or tap on the page. unlock() is called on those.
        unlock() {
          if (!on || !window.JELLY_VOICES) return;
          if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
            ctx = new AC();
            const master = ctx.createGain(), limit = ctx.createDynamicsCompressor();
            master.gain.value = CONFIG.sound.volume; limit.threshold.value = -10; limit.ratio.value = 6; limit.release.value = 0.2;
            master.connect(limit); limit.connect(ctx.destination);
            voices = window.JELLY_VOICES(ctx, master);
          }
          if (ctx.state !== 'running') ctx.resume().then(() => {
            if (waiting && performance.now() - waiting.t < 500 && on && hovered === waiting.p.id) speak(waiting.p);      // the very tap that unlocked it
            waiting = null;
          }).catch(() => {});
        },
        toggle() { on = !on; if (on) this.unlock(); else if (ctx) { stop(); ctx.suspend(); } tune(); return on; },
        styleChanged: tune,
        stop,
        // in the fur the hand plays the tune: the rubbing is heard all the time, and as it moves
        // it draws out the next note, sooner the faster it goes
        rub(speed, p) {
          if (!bus || !ctx || ctx.state !== 'running') return;
          const dry = p.level / 3, now = ctx.currentTime; bus.rub(speed, dry);
          if (speed < 0.07 || now - sungAt < 0.46 - 0.22 * speed) return;
          sungAt = now; turn++; p.sung = p.tune[turn % p.tune.length];
          bus.note(pitch(p.sung), now + 0.01, dry, 0.65 + 0.35 * speed); p.e = Math.max(p.e, 0.45);
        },
        poof(p) { if (on && ctx && ctx.state === 'running') { const b = voices.open('fluff', panOf(p)); b.poof([p.tune[0], p.tune[2], p.tune[0] + 5 > 10 ? 10 : p.tune[0] + 5].map(pitch)); setTimeout(() => b.close(), 1300); } },
        touch(p) {
          if (!on) return;
          if (ctx && ctx.state === 'running') speak(p); else waiting = { p, t: performance.now() };
        },
      };
    })();
    const soundBtn = document.getElementById('sound');
    if (soundBtn) soundBtn.addEventListener('click', () => {
      const on = sound.toggle();
      soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); soundBtn.title = on ? 'Sound on' : 'Sound off';
    });
    const resetBtn = document.getElementById('reset');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      for (const p of everyone) { p.level = 0; if (p.a1 > 0) spreadTo(p, p.x, p.y, 0.7); }
      if (style === 'fluff') soaking = 0.8;
      showProgress(); wake();
    });
    for (const radio of document.querySelectorAll('input[name="mode"]')) {
      radio.checked = radio.value === style;
      radio.addEventListener('change', () => { if (radio.checked) { setStyle(radio.value); history.replaceState(null, '', '#' + radio.value); } });
    }
    window.dispatchEvent(new Event('modechosen'));            // the buttons redraw themselves, see buttons.js
    sound.unlock();                 // works straight away only if the browser already trusts the page
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click']) window.addEventListener(type, () => sound.unlock(), { passive: true });

    /* ---------- pointer ---------- */
    const ptr = { x: 0, y: 0, vx: 0, vy: 0, t: 0, inside: false, cx: 0, cy: 0, speed: 0 };
    let hovered = 0;                // person id under the cursor, 0 = nobody
    let mood = {};                  // the mood of whoever was touched last, kept until the sheet settles
    const M = (key) => CONFIG.jelly[key] * (mood[key] === undefined ? 1 : mood[key]);

    let wake0 = [0, 0], hoverSince = 0, hoverReal = false, hoverWas = null;
    // one touch: the note sounds, the person rings with it, and their colour deepens
    function countTouch(p) {
      p.counted = true;
      p.sung = p.note;
      sound.touch(p);
      p.e = 1; p.tx = ptr.x; p.ty = ptr.y;
      if (style === 'ink') drip(ptr.x, ptr.y, 1);
      if (style === 'fluff') { if (fur && p.level < 3) for (let i = 0; i < 7; i++) rub(p, 0.03); return; }      // rubbing does the rest, see dryStep
      if (!finished && p.level < CONFIG.color.touches) { p.level++; showProgress(); spreadTo(p, ptr.x, ptr.y, STYLES[style].reveal); }
    }
    // on water every note of the melody sends out its own ring, higher notes from higher up
    function rippleFor(p, i) { drip(ptr.x + Math.sin(i * 2.4 + p.id) * p.r * 0.45, ptr.y - (p.tune[i] - p.note) * p.r * 0.13, 0.95 - i * 0.12); }
    function spreadTo(p, x, y, seconds) { p.a0 = p.amt; p.a1 = restAmt(p); p.rev = 0; p.revT = seconds; p.tx = x; p.ty = y; }
    function setHover(id, real) {
      if (id === hovered) {
        if (real && !hoverReal) { hoverReal = true; hoverSince = clock; }   // the pointer itself moved on them: start counting
        return;
      }
      hoverReal = !!real;
      hovered = id;
      if (hoverWas) hoverWas.leftAt = clock;
      hoverWas = id ? people[id] : null;
      if (id === 0 || !real) sound.stop();
      if (!id) return;
      const p = people[id];
      mood = CONFIG.moods[p.mood] || {};
      // colour is only added once the pointer has rested here (see step); a quick
      // pass or a wobble across the outline back into the same person adds nothing
      hoverSince = clock;
      if (p.leftAt === undefined || clock - p.leftAt > CONFIG.color.rearm) p.counted = false;
      if (hoverReal && CONFIG.color.dwell <= 0 && !p.counted) countTouch(p);      // at once, even for the briefest tap
      // first contact: a soft dent toward the fingertip
      const R = p.r * CONFIG.jelly.bulgeRadius, imp = M('touchImpulse');
      for (let i = 0; i < N; i++) {
        const ux = ptr.x - rx[i], uy = ptr.y - ry[i], d = Math.hypot(ux, uy);
        if (d > R * 3.5 || d < 0.01) continue;
        const g = (d / R) * Math.exp(0.5 * (1 - (d / R) * (d / R))) * imp * pin[i];
        vel[i * 2] += (ux / d) * g; vel[i * 2 + 1] += (uy / d) * g;
      }
    }
    // The cursor is looked up in the undeformed map, so a person squishing
    // under the cursor can never flicker out from beneath it.
    // real = an actual pointer event. A scroll moves the page under a still
    // pointer; that squishes whoever slides underneath but never adds colour.
    function pointerTo(x, y, now, real) {
      if (ptr.inside && now > ptr.t) {
        const dt = Math.max(0.004, (now - ptr.t) / 1000);
        ptr.vx += ((x - ptr.x) / dt - ptr.vx) * 0.5; ptr.vy += ((y - ptr.y) / dt - ptr.vy) * 0.5;
        if (real) ptr.speed += (Math.hypot(x - ptr.x, y - ptr.y) * scale / dt - ptr.speed) * 0.5;   // screen px/s, unclamped
        const sp = Math.hypot(ptr.vx, ptr.vy);
        if (sp > 420) { ptr.vx *= 420 / sp; ptr.vy *= 420 / sp; }
      }
      ptr.x = x; ptr.y = y; ptr.t = now; ptr.inside = true;
      // on water, simply moving the hand leaves small rings behind it
      if (real && style === 'ink' && Math.hypot(x - wake0[0], y - wake0[1]) > 46) { wake0 = [x, y]; drip(x, y, 0.22); }
      setHover(idAt(x, y), real);
      wake();
    }
    function pointerOut() { ptr.inside = false; ptr.vx = ptr.vy = ptr.speed = 0; setHover(0); wake(); }
    const overUi = (ev) => ev.target && ev.target.closest && ev.target.closest('.ui');
    const fromClient = (ev) => {
      if (overUi(ev)) { if (hovered) pointerOut(); return; }
      ptr.cx = ev.clientX; ptr.cy = ev.clientY;
      const [x, y] = toDrawing(ev.clientX, ev.clientY);
      pointerTo(x, y, ev.timeStamp || performance.now(), true);
    };
    // A finger paints freely when the whole crowd fits the screen. When the page
    // scrolls, a swipe scrolls and only a tap touches someone.
    let tap = null, tapOff = 0;
    const finger = (ev) => ev.pointerType !== 'mouse';
    const letGo = (ms) => { clearTimeout(tapOff); tapOff = setTimeout(pointerOut, ms); };
    window.addEventListener('pointermove', (ev) => { if (!finger(ev) || (fit && ev.isPrimary)) fromClient(ev); });
    window.addEventListener('pointerdown', (ev) => {
      if (!finger(ev)) return fromClient(ev);
      if (!ev.isPrimary || overUi(ev)) return;
      clearTimeout(tapOff);
      if (fit) fromClient(ev); else tap = { x: ev.clientX, y: ev.clientY };
    });
    window.addEventListener('pointerup', (ev) => {
      if (!finger(ev)) return;
      if (fit) return letGo(650);           // a tap still gets a phrase
      if (tap && Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 12) { fromClient(ev); letGo(900); }
      tap = null;
    });
    window.addEventListener('pointercancel', () => { tap = null; pointerOut(); });
    document.documentElement.addEventListener('pointerleave', (ev) => { if (!finger(ev)) pointerOut(); });
    window.addEventListener('blur', pointerOut);
    window.addEventListener('scroll', () => {
      if (ptr.inside) { const [x, y] = toDrawing(ptr.cx, ptr.cy); pointerTo(x, y, performance.now()); }
      if (!running) draw();
    }, { passive: true });
    window.addEventListener('resize', layout);
    if (dock && window.ResizeObserver) new ResizeObserver(layout).observe(dock);       // the hand-lettered font arriving, for one

    /* ---------- simulation ---------- */
    let clock = 0, moving = 0;
    function step(dt) {
      const J = CONFIG.jelly, C = CONFIG.crowd;
      clock += dt;
      const decay = Math.exp(-dt * 10); ptr.vx *= decay; ptr.vy *= decay; ptr.speed *= decay;
      const h = hovered ? people[hovered] : null;
      const stiffness = M('stiffness'), cN = 2 * Math.min(1.2, M('damping')) * Math.sqrt(stiffness), drag = M('drag');

      // 1. where the sheet wants to be
      if (h) {
        const Rb = h.r * J.bulgeRadius, r = h.r, swell = M('swell'), bulge = M('bulge'), lean = M('lean');
        const lx = clamp((ptr.x - h.x) * lean, -J.leanMax, J.leanMax), ly = clamp((ptr.y - h.y) * lean, -J.leanMax, J.leanMax);
        for (let i = 0; i < N; i++) {
          const vx = rx[i] - h.x, vy = ry[i] - h.y, dc = Math.hypot(vx, vy);
          let tx = 0, ty = 0;
          if (dc < r * 4.5) {
            const q = dc / r, body = Math.exp(-q * q / 1.2);
            const s = swell * q * Math.exp(0.5 * (1 - q * q)) / (dc || 1);      // the person grows (or shrinks); neighbours follow
            tx = vx * s + lx * body; ty = vy * s + ly * body;
            const ux = rx[i] - ptr.x, uy = ry[i] - ptr.y, d = Math.hypot(ux, uy), b = d / Rb;
            if (b < 3.5 && d > 0.01) { const g = bulge * b * Math.exp(0.5 * (1 - b * b)) / d; tx += ux * g; ty += uy * g; }
          }
          tgt[i * 2] = tx * pin[i]; tgt[i * 2 + 1] = ty * pin[i];
        }
      } else tgt.fill(0);
      for (let i = 0; i < N * 2; i++) err[i] = disp[i] - tgt[i];

      // 2. springs: each point to its target, and to its four neighbours
      let m = 0;
      for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) {
        if (pin[i] === 0) continue;
        const a = i * 2;
        const l = k > 0 ? a - 2 : a, r = k < nx ? a + 2 : a, u = j > 0 ? a - cols * 2 : a, d = j < ny ? a + cols * 2 : a;
        let kk = stiffness;
        if (h) { const far = Math.hypot(rx[i] - h.x, ry[i] - h.y) - h.r; if (far > 0) kk /= 1 + far / C.lag; }   // farther = later
        let fx = -kk * err[a] - cN * vel[a] + J.coupling * ((err[l] + err[r] + err[u] + err[d]) * 0.25 - err[a]);
        let fy = -kk * err[a + 1] - cN * vel[a + 1] + J.coupling * ((err[l + 1] + err[r + 1] + err[u + 1] + err[d + 1]) * 0.25 - err[a + 1]);
        if (h) {
          const ux = rx[i] - ptr.x, uy = ry[i] - ptr.y;
          const g = drag * Math.exp(-(ux * ux + uy * uy) / (J.dragRadius * J.dragRadius)) * pin[i];
          fx += ptr.vx * g; fy += ptr.vy * g;
        }
        vel[a] += fx * dt; vel[a + 1] += fy * dt;
        const s = Math.abs(vel[a]) + Math.abs(vel[a + 1]) + (Math.abs(disp[a]) + Math.abs(disp[a + 1])) * 20;
        if (s > m) m = s;
      }
      for (let i = 0; i < N * 2; i++) disp[i] += vel[i] * dt;
      moving = m;

      // 3. a touch counts once the pointer has rested on someone long enough;
      //    then their colour settles at whatever depth they have reached
      const K = CONFIG.color;
      if (h && hoverReal && !h.counted && clock - hoverSince >= K.dwell) {
        countTouch(h);
      }
      const cf = 1 - Math.exp(-dt * 12), quick = Math.hypot(ptr.vx, ptr.vy);
      comb.x += ((hovered ? ptr.vx / 260 : 0) - comb.x) * cf; comb.y += ((hovered ? ptr.vy / 260 : 0) - comb.y) * cf; comb.z += ((hovered ? 0.35 + Math.min(0.9, quick / 400) : 0) - comb.z) * cf * 0.6;
      swap = Math.min(1, swap + dt / CONFIG.swap);
      for (let i = drops.length - 1; i >= 0; i--) { drops[i][2] += dt; if (drops[i][2] > 3.6) drops.splice(i, 1); }
      dryStep(dt);
      const ring = Math.exp(-dt * 3.2 / STYLES[style].ring), hush = Math.exp(-dt * 6);      // without the hand they quieten quickly, like the sound
      for (const p of everyone) {
        if (p.rev < 1) p.rev = Math.min(1, p.rev + dt / p.revT);
        p.amt = p.a0 + (p.a1 - p.a0) * p.rev;
        p.e = p.e > 0.01 ? p.e * (p.id === hovered ? ring : Math.min(ring, hush)) : 0;
      }

    }
    function atRest() {
      if (hovered || moving > 0.4 || swap < 1 || drops.length || comb.z > 0.01 || soaking > 0 || (style === 'fluff' && gliding)) return false;
      for (const p of everyone) if (p.rev < 1 || p.e > 0 || (style === 'fluff' && p.level >= 1.65 && p.level < 3)) return false;
      return true;
    }
    // Put the sheet back exactly as it was (everyone keeps the colour they have reached).
    function snapHome() { disp.fill(0); vel.fill(0); moving = 0; mood = {}; for (const p of everyone) { p.amt = p.a0 = p.a1; p.rev = 1; } }

    /* ---------- loop ---------- */
    const STEP = 1 / 120;
    let running = false, last = 0, acc = 0;
    function advance(seconds) { acc += seconds; while (acc >= STEP) { step(STEP); acc -= STEP; } }
    function frame(now) {
      advance(Math.min(0.05, (now - last) / 1000)); last = now;
      if (atRest()) { snapHome(); draw(); running = false; return; }
      if (style === 'fluff' && hovered) sound.rub(Math.min(1, Math.hypot(ptr.vx, ptr.vy) / 330), people[hovered]);
      if (tally) { tally = false; showProgress(); }
      draw();
      requestAnimationFrame(frame);
    }
    function wake() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(frame); }

    showProgress(); paintPage();
    layout();
    if (first === 'fluff') { coming.fluff = null; fetchPic('fluff').then(() => draw()).catch((e) => console.error(e)); }
    // the other pictures arrive quietly afterwards, so switching is instant
    (async () => { for (const name of Object.keys(STYLES)) await fetchPic(name).catch(() => {}); })();
    document.body.classList.add('ready');

    // For tuning from the console: __jelly.CONFIG.jelly.bulge = 12, etc.
    window.__jelly = {
      CONFIG, people, everyone, drops, noteOf, layout, setStyle, countTouch,
      get style() { return style; }, dryness, patch, get fit() { return fit; }, toDrawing,
      fill(level) { for (const p of everyone) { p.level = level; p.a0 = p.a1 = p.amt = restAmt(p); p.rev = 1; if (style === 'fluff') for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) dryness[patch(p.id, x, y)] = dryGoal[patch(p.id, x, y)] = level / 3; } showProgress(); draw(); }, size: [W, H], sound,
      get hovered() { return hovered; },
      idAt,
      touch(x, y, real = true) { pointerTo(x, y, performance.now(), real); },
      release: pointerOut,
      advance(seconds) { advance(seconds); if (atRest()) snapHome(); draw(); },
      maxShift() { let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, Math.hypot(disp[i * 2], disp[i * 2 + 1])); return m; },
      shiftAt(x, y) { const i = Math.round((y / H) * ny) * cols + Math.round((x / W) * nx); return Math.hypot(disp[i * 2], disp[i * 2 + 1]); },
    };
  }).catch((e) => { console.error(e); document.body.classList.add('no-gl'); });
})();
