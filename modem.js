// chirp modem: 16-tone FSK + Reed-Solomon over GF(256). Runs in browser and Node.
(function (root) {
const SYM = 0.03, F0 = 1500, DF = 100, PAR = 32, MAX = 255 - PAR - 2;
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
const div = (a, b) => a ? EXP[LOG[a] + 255 - LOG[b]] : 0;
const evalPoly = (p, x) => p.reduce((s, c) => mul(s, x) ^ c, 0); // high degree first

function rsEncode(data) {
  let g = [1];
  for (let i = 0; i < PAR; i++) g = [...g, 0].map((c, j) => c ^ (j ? mul(g[j - 1], EXP[i]) : 0));
  const r = [...data, ...Array(PAR).fill(0)];
  for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) g.forEach((v, j) => r[i + j] ^= mul(v, c)); }
  return [...data, ...r.slice(data.length)];
}
function rsDecode(word) {
  const S = Array.from({ length: PAR }, (_, i) => evalPoly(word, EXP[i]));
  if (!S.some(Boolean)) return { data: word.slice(0, -PAR), fixed: 0 };
  let C = [1], B = [1], L = 0, m = 1, b = 1; // Berlekamp-Massey, low degree first
  for (let n = 0; n < PAR; n++) {
    let d = S[n];
    for (let i = 1; i <= L; i++) d ^= mul(C[i] || 0, S[n - i]);
    if (!d) { m++; continue; }
    const T = C.slice(), f = div(d, b);
    B.forEach((v, i) => C[i + m] = (C[i + m] || 0) ^ mul(f, v));
    if (2 * L <= n) { L = n + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L > PAR / 2) return null;
  const pos = [];
  for (let p = 0; p < word.length; p++) {
    const xi = EXP[(255 - p) % 255];
    let v = 0, x = 1;
    for (let i = 0; i <= L; i++) { v ^= mul(C[i] || 0, x); x = mul(x, xi); }
    if (!v) pos.push(p); // p = power of x
  }
  if (pos.length !== L) return null;
  const M = Array.from({ length: L }, (_, r) => [...pos.map(p => EXP[(p * r) % 255]), S[r]]);
  for (let c = 0; c < L; c++) { // Gaussian elimination for error magnitudes
    const k = M.findIndex((row, i) => i >= c && row[c]);
    if (k < 0) return null;
    [M[c], M[k]] = [M[k], M[c]];
    const inv = div(1, M[c][c]);
    M[c] = M[c].map(v => mul(v, inv));
    M.forEach((row, i) => { const f = row[c]; if (i !== c && f) M[i] = row.map((v, j) => v ^ mul(f, M[c][j])); });
  }
  const out = word.slice();
  pos.forEach((p, i) => out[out.length - 1 - p] ^= M[i][L]);
  if (Array.from({ length: PAR }, (_, i) => evalPoly(out, EXP[i])).some(Boolean)) return null;
  return { data: out.slice(0, -PAR), fixed: L };
}
function crc16(d) {
  let c = 0xffff;
  for (const x of d) { c ^= x << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; }
  return c;
}
function chirp(rate) {
  const n = Math.round(rate * 0.1), T = n / rate;
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / rate;
    return Math.sin(2 * Math.PI * (800 * t + 1600 * t * t / T)) * Math.min(1, i / 200, (n - i) / 200);
  });
}
// Turbo: 6 tone groups at once (3 bytes per 30 ms), 50 Hz spacing. Header stays in normal mode.
function encode(text, rate, fast = false) {
  const msg = [...(typeof text === 'string' ? new TextEncoder().encode(text) : text)];
  if (fast === 'ultra' || fast === 'max') return ultra(msg, rate, fast === 'max' ? 300 : NC);
  if (!msg.length || msg.length > MAX) throw new Error(`Message must be 1-${MAX} bytes`);
  const c = crc16(msg), word = rsEncode([...msg, c >> 8, c & 255]);
  const bytes = fast ? [0, msg.length, msg.length] : [msg.length, msg.length, msg.length, ...word];
  const head = chirp(rate), gap = Math.round(rate * 0.03), sl = SYM * rate;
  const turbo = fast ? Math.ceil(word.length / 3) : 0;
  const out = new Float32Array(Math.ceil(head.length + gap + (bytes.length * 2 + turbo) * sl));
  out.set(head.map(v => v * 0.7));
  bytes.flatMap(b => [b >> 4, b & 15]).forEach((s, k) => {
    const a = Math.round(head.length + gap + k * sl), z = Math.round(head.length + gap + (k + 1) * sl);
    for (let i = a; i < z; i++) out[i] = 0.7 * Math.sin(2 * Math.PI * (F0 + s * DF) * (i - a) / rate) * Math.min(1, (i - a) / 60, (z - i) / 60);
  });
  for (let k = 0; k < turbo; k++) {
    const a = Math.round(head.length + gap + (6 + k) * sl), z = Math.round(head.length + gap + (7 + k) * sl);
    for (let g = 0; g < 6; g++) {
      const byte = word[k * 3 + (g >> 1)] || 0, f = F0 + (g * 16 + (g & 1 ? byte & 15 : byte >> 4)) * 50;
      for (let i = a; i < z; i++) out[i] += 0.13 * Math.sin(2 * Math.PI * f * (i - a) / rate + g * g) * Math.min(1, (i - a) / 60, (z - i) / 60);
    }
  }
  return out;
}
// Ultra: 160 carriers, differential QPSK, 20 ms symbols + 5 ms guard, up to 8 interleaved RS blocks.
const NC = 160, UMAX = 1764;
function layout(total, NC) { // total = message + CRC bytes
  const nb = Math.ceil(total / 223), lens = Array.from({ length: nb }, (_, b) => Math.ceil((total - b) / nb) + PAR);
  const order = [];
  for (let j = 0; j < lens[0]; j++) lens.forEach((n, b) => { if (j < n) order.push([b, j]); });
  return { nb, lens, order, symbols: Math.ceil(order.length * 4 / NC) };
}
function ultra(msg, rate, NC) {
  if (!msg.length || msg.length > UMAX) throw new Error(`Message must be 1-${UMAX} bytes`);
  const c = crc16(msg), all = [...msg, c >> 8, c & 255], { nb, order, symbols } = layout(all.length, NC);
  const blocks = Array.from({ length: nb }, (_, b) => rsEncode(all.filter((_, i) => i % nb === b)));
  const wire = order.map(([b, j]) => blocks[b][j]);
  const h0 = 224 | (NC > 160 ? 8 : 0) | msg.length >> 8, h1 = msg.length & 255, head = chirp(rate), gap = Math.round(rate * 0.03), sl = SYM * rate;
  const start = head.length + gap + 6 * sl, step = 0.025 * rate;
  const out = new Float32Array(Math.ceil(start + (symbols + 1) * step));
  out.set(head.map(v => v * 0.7));
  [h0, h1, h0 ^ h1 ^ 0x5a].flatMap(b => [b >> 4, b & 15]).forEach((s, k) => {
    const a = Math.round(head.length + gap + k * sl), z = Math.round(head.length + gap + (k + 1) * sl);
    for (let i = a; i < z; i++) out[i] = 0.7 * Math.sin(2 * Math.PI * (F0 + s * DF) * (i - a) / rate) * Math.min(1, (i - a) / 60, (z - i) / 60);
  });
  const phase = Array.from({ length: NC }, (_, k) => Math.PI * k * k / NC);
  for (let s = 0; s <= symbols; s++) {
    if (s) for (let k = 0; k < NC; k++) { const n = (s - 1) * NC + k, q = (wire[n >> 2] || 0) >> (6 - 2 * (n & 3)) & 3; phase[k] += [0, 1, 3, 2][q] * Math.PI / 2; }
    const a = Math.round(start + s * step), z = Math.round(start + (s + 1) * step);
    for (let k = 0; k < NC; k++) {
      const w = 2 * Math.PI * (F0 + k * 50) / rate, p = phase[k] + w * (a - Math.round(0.005 * rate)) - w * a;
      let re = Math.cos(p), im = Math.sin(p); const cw = Math.cos(w), sw = Math.sin(w);
      for (let i = a; i < z; i++) { out[i] += im * (NC > 160 ? 0.02 : 0.028); const t = re * cw - im * sw; im = re * sw + im * cw; re = t; }
    }
  }
  return out.map(v => Math.max(-1, Math.min(1, v)));
}
function ultraRead(x, rate, start, L, NC) {
  const { nb, lens, order, symbols } = layout(L + 2, NC), step = 0.025 * rate, len = Math.round(0.02 * rate);
  const wire = new Uint8Array(order.length); let prev;
  for (let s = 0; s <= symbols; s++) {
    const a = Math.round(start + s * step + 0.004 * rate);
    const now = Array.from({ length: NC }, (_, k) => {
      const w = 2 * Math.PI * (F0 + k * 50) / rate, c = 2 * Math.cos(w);
      let p = 0, q = 0;
      for (let i = a; i < a + len; i++) { const n = x[i] + c * p - q; q = p; p = n; }
      return Math.atan2(q * Math.sin(w), p - q * Math.cos(w));
    });
    if (prev) for (let k = 0; k < NC; k++) {
      const n = (s - 1) * NC + k; if (n >> 2 >= wire.length) break;
      const turn = Math.round((now[k] - prev[k]) / (Math.PI / 2)) & 3;
      wire[n >> 2] |= [0, 1, 3, 2][turn] << (6 - 2 * (n & 3));
    }
    prev = now;
  }
  const blocks = lens.map(n => Array(n)); order.forEach(([b, j], i) => blocks[b][j] = wire[i]);
  const done = blocks.map(rsDecode); if (done.some(d => !d)) return null;
  const all = Array.from({ length: L + 2 }, (_, i) => done[i % nb].data[i / nb | 0]);
  return { all, fixed: done.reduce((s, d) => s + d.fixed, 0), samples: (symbols + 1) * step };
}
function findChirp(x, rate, from = 0) {
  const h = chirp(rate), he = h.reduce((s, v) => s + v * v, 0);
  const score = (o, k = 1) => { let d = 0, e = 0; for (let i = 0; i < h.length; i += k) { const v = x[o + i]; d += v * h[i]; e += v * v; } return e > 1e-6 ? Math.abs(d) / Math.sqrt(e * he / k) : 0; };
  let best = 0, at = -1;
  for (let o = from; o + h.length <= x.length; o += 3) { const s = score(o, 4); if (s > best) { best = s; at = o; } }
  if (at < 0) return -1;
  best = score(at);
  for (let o = Math.max(0, at - 3), end = Math.min(x.length - h.length, at + 3); o <= end; o++) { const s = score(o); if (s > best) { best = s; at = o; } }
  return best > 0.2 ? at : -1;
}
function decode(x, rate, from = 0, known = -1) {
  const at = known >= 0 ? known : findChirp(x, rate, from);
  if (at < 0) return null;
  const start = at + Math.round(rate * 0.1) + Math.round(rate * 0.03), sl = SYM * rate;
  let short = false;
  const fail = () => short ? { pending: true, at } : { bad: true, at };
  const nibble = (k, base = F0, df = DF, lead = 0.2, len = 0.75 * SYM) => {
    const a = Math.round(start + (k + lead) * sl), z = a + Math.round(len * rate);
    if (z > x.length) { short = true; return -1; }
    let best = 0, sym = 0;
    for (let s = 0; s < 16; s++) {
      const w = 2 * Math.cos(2 * Math.PI * (base + s * df) / rate);
      let p = 0, q = 0;
      for (let i = a; i < z; i++) { const n = x[i] + w * p - q; q = p; p = n; }
      const e = p * p + q * q - w * p * q;
      if (e > best) { best = e; sym = s; }
    }
    return sym;
  };
  const byte = i => { const h = nibble(2 * i), l = nibble(2 * i + 1); return h < 0 || l < 0 ? -1 : h << 4 | l; };
  const [a, b, c] = [byte(0), byte(1), byte(2)];
  if (!short && a >= 224 && a < 240 && c === (a ^ b ^ 0x5a)) {
    const L = (a & 7) << 8 | b, from = start + 6 * sl, nc = a & 8 ? 300 : NC;
    if (L < 1 || L > UMAX) return fail();
    if (from + (layout(L + 2, nc).symbols + 1) * 0.025 * rate > x.length + 0.002 * rate) return { pending: true, at };
    const u = ultraRead(x, rate, from, L, nc);
    if (!u || crc16(u.all.slice(0, L)) !== (u.all[L] << 8 | u.all[L + 1])) return fail();
    const bytes = new Uint8Array(u.all.slice(0, L));
    return { bytes, text: new TextDecoder().decode(bytes), fixed: u.fixed, end: Math.round(from + u.samples) };
  }
  const fast = a === 0 && b === c && b > 0;
  const len = fast ? b : (a & b) | (a & c) | (b & c); // bitwise majority vote
  if (short || len < 1 || len > MAX) return fail();
  const symbols = fast ? 6 + Math.ceil((len + 2 + PAR) / 3) : (3 + len + 2 + PAR) * 2;
  if (start + symbols * sl > x.length + 0.05 * sl) return { pending: true, at };
  const word = [];
  for (let i = 0; i < len + 2 + PAR; i++) { const half = g => nibble(6 + (i / 3 | 0), F0 + g * 800, 50, 0.25, 0.02);
    const g = i % 3 * 2, h = fast ? half(g) : 0, l = fast ? half(g + 1) : 0;
    const v = !fast ? byte(3 + i) : h < 0 || l < 0 ? -1 : h << 4 | l; if (v < 0) return fail(); word.push(v); }
  const r = rsDecode(word);
  if (!r) return fail();
  const msg = r.data.slice(0, len);
  if (crc16(msg) !== (r.data[len] << 8 | r.data[len + 1])) return fail();
  const bytes = new Uint8Array(msg);
  return { bytes, text: new TextDecoder().decode(bytes), fixed: r.fixed, end: Math.round(start + symbols * sl) };
}
// Streaming receiver: scans only new audio, waits for partial frames, skips broken ones.
function receiver(rate) {
  let buf = new Float32Array(0), from = 0, lock = -1;
  return chunk => {
    const n = new Float32Array(buf.length + chunk.length); n.set(buf); n.set(chunk, buf.length); buf = n;
    const r = decode(buf, rate, from, lock), chirpLen = Math.round(rate * 0.1);
    lock = -1;
    if (r && r.pending) from = lock = r.at;
    else if (r && r.bad) from = r.at + chirpLen;
    else if (r) from = r.end;
    else from = Math.max(from, buf.length - chirpLen - 3);
    const drop = Math.max(0, from - chirpLen);
    buf = buf.slice(drop); from -= drop; if (lock >= 0) lock -= drop;
    return r && r.text !== undefined ? r : null;
  };
}
const api = { UMAX, receiver, encode, decode, rsEncode, rsDecode, MAX };
if (typeof module !== 'undefined') module.exports = api; else root.Modem = api;
})(this);
