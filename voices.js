/* The instruments. Every style plays the SAME notes; only the sound changes.
 * All synthesised, no audio files.
 *
 *   const v = JELLY_VOICES(audioContext, destination);
 *   const hand = v.open('ink', pan)                   one touch: everything it plays goes through here
 *   hand.play(440, time, i, person)                   the i-th note of the melody
 *   hand.band('sun', 4, 0, time, pan, 1)              collage: one part of the song (note 0-10, bar 0-3)
 *   hand.close()                                      the hand has gone: let it fade
 */
window.JELLY_VOICES = (ctx, dest) => {
  const sr = ctx.sampleRate;
  // loudness of each voice, balanced so switching modes never jumps in volume
  const LEVEL = { grain: 1.05, blue: 0.9, collage: 1.35, fluff: 1.9, ink: 0.46 };
  // how much of each voice goes to the room
  const ROOM = { grain: 0.18, blue: 0.4, collage: 0.16, fluff: 0.22, ink: 0.4 };

  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to, db) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (db) b.gain.value = db; if (to) b.connect(to); return b; };

  const room = ctx.createConvolver();
  {
    const n = Math.floor(sr * 1.7), ir = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * t); d[i] = lp * Math.pow(1 - t, 3); } }
    room.buffer = ir; room.connect(gain(0.9, dest));
  }
  const hiss = ctx.createBuffer(1, sr, sr);
  { const d = hiss.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = Math.random() * 2 - 1; }

  // a note's envelope: quick rise, exponential fall
  function env(t, peak, attack, decay, to) {
    const g = gain(0, to);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }
  function tone(f, t, peak, attack, decay, to, type) {
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.value = f;
    o.connect(env(t, peak, attack, decay, to)); o.start(t); o.stop(t + attack + decay + 0.02); return o;
  }
  function noise(t, dur, peak, type, f, q, to) {
    const s = ctx.createBufferSource(); s.buffer = hiss; s.loop = true;
    const b = filter(type, f, q); s.connect(b); b.connect(env(t, peak, Math.min(0.008, dur / 4), dur, to));
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.03);
  }

  // a plucked string (Karplus-Strong): a burst of noise circling a delay line
  const strings = new Map();
  function string(f, ring, damp) {
    const key = f.toFixed(1) + '|' + ring + '|' + damp;
    if (strings.has(key)) return strings.get(key);
    const N = Math.floor(sr / f), n = Math.floor(sr * Math.min(ring * 1.1, 3.4)), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    // the string pulled into a triangle near one end, plus a little nail noise
    const g = Math.pow(10, -3 / (ring * f)), pick = N * 0.16, burst = new Float32Array(N);
    let lp = 0; for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.7; burst[i] = (i < pick ? i / pick : (N - i) / (N - pick)) * 2 - 1 + lp * 0.35; }
    let peak = 0;
    for (let i = 0; i < n; i++) {
      let v = i < N ? burst[i] : 0;
      if (i > N) v += g * ((1 - damp) * d[i - N] + damp * d[i - N - 1]);
      d[i] = v; peak = Math.max(peak, Math.abs(v));
    }
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < n; i++) d[i] = d[i] / peak * Math.min(1, (n - i) / fade);
    const out = { buf, rate: f * (N + damp) / sr };      // rate corrects the whole-sample delay to the exact pitch
    strings.set(key, out); return out;
  }

  function pluck(f, t, peak, ring, damp, to) {
    const { buf, rate } = string(f, ring, damp), n = ctx.createBufferSource(); n.buffer = buf; n.playbackRate.value = rate;
    n.connect(gain(peak, to)); n.start(t); return { node: n, rate };
  }

  // sand on a ringing plate: hundreds of tiny grains, some just dust, some tuned to the note
  const sands = new Map();
  function sand(f) {
    if (sands.has(f)) return sands.get(f);
    const n = Math.floor(sr * 1.25), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let g = 0; g < 420; g++) {
      const u = Math.pow(Math.random(), 1.9), at = Math.floor((0.004 + u * 1.1) * sr), tuned = Math.random() < 0.42;
      const len = Math.floor(sr * (tuned ? 0.010 + Math.random() * 0.022 : 0.0015 + Math.random() * 0.004)), a = (tuned ? 0.20 : 0.26) * Math.pow(1 - u, 1.3) * (0.3 + Math.random() * 0.7);
      const w = 2 * Math.PI * f * [1, 1, 2, 3][g & 3] / sr; let hp = 0, last = 0;
      for (let i = 0; i < len && at + i < n; i++) {
        const e = Math.sin(Math.PI * i / len), r = Math.random() * 2 - 1; hp = 0.75 * (hp + r - last); last = r;
        d[at + i] += a * e * (tuned ? Math.sin(w * i) : hp);
      }
    }
    sands.set(f, buf); return buf;
  }

  // a note heard through water: it wells up into pitch like a drop, round and small
  function droplet(f, t, v, to) {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f * 0.72, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    o.connect(env(t, v, 0.008, 0.26, to)); o.start(t); o.stop(t + 0.34);
  }
  // ripples in sound: soft repeats whose pitch wavers, each fainter than the last
  function rippling(to) {
    const inp = gain(1, to), d = ctx.createDelay(1), fb = gain(0.42), lp = filter('lowpass', 1900, 0.3), l = ctx.createOscillator(), dep = gain(0.0032, d.delayTime);
    d.delayTime.value = 0.2; l.frequency.value = 1.7; l.connect(dep); l.start();
    inp.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(gain(0.5, to));
    return { inp, end: () => { l.stop(); fb.disconnect(); } };
  }

  // Cotton being teased apart, as one long loop: overlapping soft handfuls of fibre, dark and
  // close, with the odd strand giving way. No pitch anywhere.
  let cottons = null;
  function cotton() {
    if (cottons) return cottons;
    const n = Math.floor(sr * 5), make = (count, lenLo, lenHi, cut, amp) => {
      const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      for (let g = 0; g < count; g++) {
        const len = Math.floor(sr * (lenLo + Math.random() * (lenHi - lenLo))), at = Math.floor(Math.random() * n), a = amp * (0.25 + Math.random() * Math.random()), k = cut * (0.6 + Math.random() * 0.8);
        let l1 = 0, l2 = 0; for (let i = 0; i < len; i++) { const e = Math.sin(Math.PI * Math.pow(i / len, 0.7)); l1 += (Math.random() * 2 - 1 - l1) * k; l2 += (l1 - l2) * k; d[(at + i) % n] += l2 * e * e * a; }
      }
      let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= pk; return buf;
    };
    return cottons = { damp: make(300, 0.05, 0.16, 0.085, 1), airy: make(620, 0.03, 0.11, 0.30, 1), strands: make(260, 0.002, 0.007, 0.42, 1) };
  }
  // the hand in the fur: louder and brighter the faster it moves; heavy while wet, light once dry
  function rubbing(to) {
    const c = cotton(), t = ctx.currentTime, part = (buf, type, f, q) => { const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; const g = gain(0, to), b = filter(type, f, q, g); n.connect(b); n.start(t, Math.random() * 4); return { n, g, b }; };
    const damp = part(c.damp, 'lowpass', 900, 0.3), airy = part(c.airy, 'bandpass', 1500, 0.35), strands = part(c.strands, 'highpass', 1200, 0.4), all = [damp, airy, strands]; let last = 0;
    return {
      set(speed, dry) {
        const now = ctx.currentTime; if (now - last < 0.03) return; last = now;
        const s = Math.pow(speed, 0.75), to_ = (g, v, k) => g.gain.setTargetAtTime(v, now, k || 0.055);
        to_(damp.g, s * (0.56 - 0.28 * dry)); to_(airy.g, s * (0.13 + 0.50 * dry)); to_(strands.g, s * (0.06 + 0.08 * dry));
        damp.b.frequency.setTargetAtTime(420 + 900 * s + 500 * dry, now, 0.08); airy.b.frequency.setTargetAtTime(900 + 1100 * s + 700 * dry, now, 0.08);
        all.forEach((p) => p.n.playbackRate.setTargetAtTime(0.82 + 0.38 * s, now, 0.08));
      },
      end() { all.forEach((p) => p.n.stop()); },
    };
  }
  // a tuft coming loose: a breath of air with a soft body to it
  function puff(t, size, to) {
    const n = ctx.createBufferSource(), b = filter('lowpass', 500, 0.4), g = gain(0, to); n.buffer = hiss; n.loop = true;
    b.frequency.setValueAtTime(1500 * size + 500, t); b.frequency.exponentialRampToValueAtTime(260, t + 0.16 + 0.16 * size);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42 * size, t + 0.022); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18 + 0.24 * size);
    n.connect(b); b.connect(g); n.start(t, Math.random() * 0.6); n.stop(t + 0.5);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.10); o.connect(env(t, 0.20 * size, 0.006, 0.11, to)); o.start(t); o.stop(t + 0.16);
  }

  // a note breathed through the fibres: the same cotton noise, narrowed until it has a pitch, over
  // something soft and round like a felt mallet. It gets clearer and airier as the fur dries.
  function woolNote(f, t, dry, v, to) {
    const n = ctx.createBufferSource(), g = gain(0, to), bend = f * 0.985; n.buffer = hiss; n.loop = true;
    [[1, 26, 2.6], [2, 30, 1.0 + 0.5 * dry], [3, 30, 0.30 + 0.45 * dry]].forEach(([m, q, a]) => { const b = filter('bandpass', bend * m, q); b.frequency.setValueAtTime(bend * m, t); b.frequency.linearRampToValueAtTime(f * m, t + 0.09); n.connect(b); b.connect(gain(a, g)); });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85 * v, t + 0.045); g.gain.setTargetAtTime(0, t + 0.10, 0.17 + 0.10 * dry); n.start(t, Math.random() * 0.8); n.stop(t + 1.6);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(bend, t); o.frequency.linearRampToValueAtTime(f, t + 0.06);
    o.connect(filter('lowpass', f * 1.5, 0.3, env(t, 0.42 * v, 0.022, 0.62 + 0.35 * dry, to))); o.start(t); o.stop(t + 1.3);
  }

  // ---- the collage band: each thing cut from paper is an instrument
  const snip = (t, to, v) => { noise(t, 0.016, 0.42 * v, 'highpass', 4200, 0.7, to); noise(t + 0.05, 0.022, 0.55 * v, 'bandpass', 3000, 1.2, to); };
  const rustle = (t, to, v) => { for (let i = 0; i < 5; i++) noise(t + i * 0.021 + Math.random() * 0.012, 0.022, 0.13 * v, 'bandpass', 3400 + Math.random() * 2600, 0.8, to); };
  const kalimba = (f, t, to, v) => { tone(f, t, 0.50 * v, 0.003, 0.75, to); tone(f * 2.02, t, 0.07 * v, 0.002, 0.25, to); tone(f * 5.9, t, 0.05 * v, 0.001, 0.04, to); };
  const marimba = (f, t, to, v) => { tone(f, t, 0.72 * v, 0.004, 0.95, to); tone(f * 3.98, t, 0.13 * v, 0.002, 0.13, to); noise(t, 0.012, 0.10 * v, 'bandpass', 900, 1, to); };
  const PART = {
    sun: (f, t, to, v) => marimba(f, t, to, v),
    hill: (f, t, to, v) => marimba(f, t, to, v * 0.72),
    wave(f, t, to, v) {                                        // a sheet of paper drawn slowly across another
      const n = ctx.createBufferSource(); n.buffer = hiss; n.loop = true; const b = filter('bandpass', 700, 0.9), g = gain(0, to);
      b.frequency.setValueAtTime(600, t); b.frequency.exponentialRampToValueAtTime(2600, t + 0.55); b.frequency.exponentialRampToValueAtTime(700, t + 1.25);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.17 * v, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 1.25); n.connect(b); b.connect(g); n.start(t, Math.random() * 0.7); n.stop(t + 1.3);
      kalimba(f, t, to, v * 0.45);
    },
    moon(f, t, to, v) { [[2, 0.26, 1.3], [4.01, 0.11, 0.8], [8.2, 0.05, 0.3]].forEach(([m, a, d]) => tone(f * m, t, a * v, 0.002, d, to)); },
    bird(f, t, to, v) {                                        // three notes on a small wooden flute
      [[0, 1, 0.11], [0.125, 1.125, 0.10], [0.25, 1.5, 0.34]].forEach(([d, m, len]) => {
        const o = ctx.createOscillator(), g = gain(0, to), vib = ctx.createOscillator(), dep = gain(f * m * 2 * 0.008, o.frequency); o.type = 'triangle'; o.frequency.value = f * m * 2; vib.frequency.value = 6; vib.connect(dep);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.17 * v, t + d + 0.03); g.gain.setValueAtTime(0.15 * v, t + d + len * 0.6); g.gain.linearRampToValueAtTime(0, t + d + len);
        o.connect(g); o.start(t + d); o.stop(t + d + len + 0.02); vib.start(t + d); vib.stop(t + d + len + 0.02); noise(t + d, len * 0.6, 0.02 * v, 'bandpass', f * m * 4, 3, to);
      });
    },
    tulip: (f, t, to, v) => { pluck(f, t, 0.62 * v, 0.55, 0.45, filter('lowpass', 2800, 0.4, to)); },
    leaf: (f, t, to, v) => { kalimba(f, t, to, v * 0.8); rustle(t + 0.03, to, v); },
    branch: (f, t, to, v) => kalimba(f, t, to, v * 0.7),
    paper: (f, t, to, v) => snip(t, to, v),
  };

  const VOICE = {
    fluff: (f, t, to) => { puff(t, 0.45, to); woolNote(f, t, 0.3, 0.8, to); },      // the first touch; rubbing() and more notes follow the hand
    // a clear kalimba tune, each note throwing up a little sand
    grain(f, t, to) {
      const n = ctx.createBufferSource(); n.buffer = sand(f); n.connect(gain(0.62, to)); n.start(t);
      tone(f, t, 0.62, 0.003, 0.85, to); tone(f * 2.01, t, 0.13, 0.002, 0.32, to); tone(f * 5.4, t, 0.05, 0.001, 0.05, to);
    },
    // a slow, sad tune on a dim electric piano, down in the cello's range: one octave below the other
    // styles, two for people whose melody starts high, so nobody in the crowd sounds bright; the bass and a minor chord come in under its first note
    blue(high, t, to, i, p) {
      const f = high / (p && p.note >= 5 ? 4 : 2), trem = gain(0.85, filter('lowpass', 820, 0.4, to)), l = ctx.createOscillator(); l.frequency.value = 3.2; l.connect(gain(0.2, trem.gain)); l.start(t); l.stop(t + 3);
      tone(f, t, 0.62, 0.028, 2.7, trem); tone(f * 2.003, t, 0.20, 0.020, 1.5, trem); tone(f * 3.01, t, 0.09, 0.016, 0.8, trem);      // the overtones keep it audible on small speakers
      if (i) return;
      const [root, chord] = p && p.id % 3 === 1 ? [73.42, [146.83, 185, 220, 277.18]] : [92.5, [185, 220, 277.18, 329.63]];      // Dmaj7 / F#m7: both share the melody's scale
      const lp = filter('lowpass', 420, 0.5, to), { node, rate } = pluck(root / 2, t, 0.42, 2.8, 0.5, lp);
      node.playbackRate.setValueAtTime(rate * 0.944, t); node.playbackRate.setValueAtTime(rate * 0.944, t + 0.05); node.playbackRate.exponentialRampToValueAtTime(rate, t + 0.2);
      tone(root / 2, t + 0.02, 0.26, 0.04, 2.2, to); 
      chord.forEach((c, n) => tone(c, t + 0.10 + n * 0.05, 0.028, 0.05, 2.6, trem));
    },
    collage: (f, t, to, i, p) => { const part = p ? p.part : 'paper'; (PART[part] || PART.paper)(part === 'sun' || part === 'hill' ? f / 2 : f, t, to, 1); rustle(t, to, 0.7); if (part === 'paper') kalimba(f, t, to, 0.4); },
    // guzheng in water: the string rings, and every note is answered by its own reflection
    ink(f, t, to, i) {
      const { buf, rate } = string(f, 6.5, 0.24), n = ctx.createBufferSource(); n.buffer = buf;
      n.playbackRate.setValueAtTime(rate * 1.02, t); n.playbackRate.exponentialRampToValueAtTime(rate, t + 0.07);
      const vib = ctx.createOscillator(), depth = gain(0); vib.frequency.value = 5.2; vib.connect(depth);
      if (n.detune) { depth.connect(n.detune); depth.gain.setValueAtTime(0, t + 0.35); depth.gain.linearRampToValueAtTime(13, t + 0.8); depth.gain.linearRampToValueAtTime(3, t + 2.4); }
      const body = filter('peaking', 420, 1.1, filter('peaking', 2300, 0.8, to, 4), 5);
      n.connect(gain(0.70, body)); n.start(t); n.stop(t + 3.2); vib.start(t); vib.stop(t + 3.2);
      noise(t, 0.018, 0.13, 'highpass', 2600, 0.6, to);
      droplet(f * 2, t + 0.13, 0.17, to); droplet(f * (i % 2 ? 3 : 4), t + 0.27, 0.075, to);
    },
  };

  const ROOTS = [110, 92.5, 146.83, 164.81], SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];      // A, F#m, D, E
  let live = 0;
  return {
    LEVEL,
    open(style, pan) {
      const out = gain(LEVEL[style] || 1), send = gain(ROOM[style] || 0, room), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (p) { p.pan.value = pan || 0; out.connect(p); p.connect(dest); } else out.connect(dest);
      out.connect(send);
      const water = style === 'ink' ? rippling(out) : null, hand = style === 'fluff' ? rubbing(out) : null, into = water ? water.inp : out, born = ctx.currentTime;
      return {
        play(f, t, i, person) { (VOICE[style] || VOICE.grain)(f, t, into, i || 0, person); },
        band(part, note, bar, t, pan2, v) {
          if (live > 26) return;                               // keep phones comfortable
          const f = part === 'sun' ? ROOTS[bar] : part === 'hill' ? ROOTS[bar] * 1.5 : 220 * Math.pow(2, SCALE[note] / 12);
          const one = gain(0.70), q = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
          if (q) { q.pan.value = pan2; one.connect(q); q.connect(out); } else one.connect(out);
          live++; (PART[part] || PART.paper)(f, t, one, v);
          setTimeout(() => { live--; one.disconnect(); if (q) q.disconnect(); }, Math.max(0, t - ctx.currentTime) * 1000 + 1800);
        },
        rub(speed, dry) { if (hand) hand.set(speed, dry); },
        note(f, t, dry, v) { woolNote(f, t, dry, v, out); },
        poof(chord) { const t = ctx.currentTime + 0.01; puff(t, 1.1, out); (chord || []).forEach((f, i) => woolNote(f, t + 0.03 + i * 0.09, 1, 0.75, out)); },
        close() {
          const at = Math.max(ctx.currentTime, born + 0.16);      // even the briefest brush is heard
          out.gain.setTargetAtTime(0, at, 0.13);
          setTimeout(() => { if (water) water.end(); if (hand) hand.end(); out.disconnect(); send.disconnect(); if (p) p.disconnect(); }, (at - ctx.currentTime) * 1000 + 900);
        },
      };
    },
  };
};
