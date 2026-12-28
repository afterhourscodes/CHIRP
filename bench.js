// Simulated channel benchmark: node bench.js. Not a real speaker/mic measurement.
const M = require('./modem.js');
let seed = 11; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
const R = 48000, channels = {
  clean: s => s,
  noise: s => s.map(v => v + 0.06 * (rnd() - .5)),
  loud: s => s.map(v => v + 0.3 * (rnd() - .5)),
  echo2ms: s => s.map((v, i) => v + .3 * (s[i - 96] || 0)),
  echo8ms: s => s.map((v, i) => v + .3 * (s[i - 384] || 0)),
  muffled: s => { let y = 0; return s.map(v => y += .35 * (v - y)); },
  drift200ppm: s => Float32Array.from({ length: s.length - 99 }, (_, i) => { const p = i * 1.0002, k = p | 0; return s[k] + (p - k) * (s[k + 1] - s[k]); })
};
const modes = { safe: [false, 221, .6], turbo: [true, 221, .6], ultra: ['ultra', 1764, .2], max: ['max', 1764, .2] };
for (const [name, [mode, size, gap]] of Object.entries(modes)) {
  let audio; try { audio = M.encode(new Uint8Array(size).map(() => rnd() * 256), R, mode); } catch { continue; }
  const s = new Float32Array(audio.length + 9600); s.set(audio, 4800);
  let ms = 0, n = 0;
  const res = Object.entries(channels).map(([c, f]) => { let ok = 0; for (let t = 0; t < 3; t++) { const x = f(s), t0 = performance.now(); if (M.decode(x, R)?.bytes?.length === size) ok++; ms += performance.now() - t0; n++; } return `${c} ${ok}/3`; });
  console.log(`${name}: ${Math.round((size - 4) / (audio.length / R + gap))} B/s, decode ${Math.round(ms / n)} ms per frame | ${res.join(', ')}`);
}
