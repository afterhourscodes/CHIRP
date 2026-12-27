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
function encode(text, rate) {
  const msg = [...(typeof text === 'string' ? new TextEncoder().encode(text) : text)];
  if (!msg.length || msg.length > MAX) throw new Error(`Message must be 1-${MAX} bytes`);
  const c = crc16(msg), word = rsEncode([...msg, c >> 8, c & 255]);
  const bytes = [msg.length, msg.length, msg.length, ...word];
  const head = chirp(rate), gap = Math.round(rate * 0.03), sl = SYM * rate;
  const out = new Float32Array(Math.ceil(head.length + gap + bytes.length * 2 * sl));
  out.set(head.map(v => v * 0.7));
  bytes.flatMap(b => [b >> 4, b & 15]).forEach((s, k) => {
    const a = Math.round(head.length + gap + k * sl), z = Math.round(head.length + gap + (k + 1) * sl);
    for (let i = a; i < z; i++) out[i] = 0.7 * Math.sin(2 * Math.PI * (F0 + s * DF) * (i - a) / rate) * Math.min(1, (i - a) / 60, (z - i) / 60);
  });
  return out;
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
  const nibble = k => {
    const a = Math.round(start + (k + 0.2) * sl), z = Math.round(start + (k + 0.95) * sl);
    if (z > x.length) { short = true; return -1; }
    let best = 0, sym = 0;
    for (let s = 0; s < 16; s++) {
      const w = 2 * Math.cos(2 * Math.PI * (F0 + s * DF) / rate);
      let p = 0, q = 0;
      for (let i = a; i < z; i++) { const n = x[i] + w * p - q; q = p; p = n; }
      const e = p * p + q * q - w * p * q;
      if (e > best) { best = e; sym = s; }
    }
    return sym;
  };
  const byte = i => { const h = nibble(2 * i), l = nibble(2 * i + 1); return h < 0 || l < 0 ? -1 : h << 4 | l; };
  const [a, b, c] = [byte(0), byte(1), byte(2)];
  const len = (a & b) | (a & c) | (b & c); // bitwise majority vote
  if (short || len < 1 || len > MAX) return fail();
  if (start + (3 + len + 2 + PAR) * 2 * sl > x.length + 0.05 * sl) return { pending: true, at };
  const word = [];
  for (let i = 0; i < len + 2 + PAR; i++) { const v = byte(3 + i); if (v < 0) return fail(); word.push(v); }
  const r = rsDecode(word);
  if (!r) return fail();
  const msg = r.data.slice(0, len);
  if (crc16(msg) !== (r.data[len] << 8 | r.data[len + 1])) return fail();
  const bytes = new Uint8Array(msg);
  return { bytes, text: new TextDecoder().decode(bytes), fixed: r.fixed, end: Math.round(start + (3 + word.length) * 2 * sl) };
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
const api = { receiver, encode, decode, rsEncode, rsDecode, MAX };
if (typeof module !== 'undefined') module.exports = api; else root.Modem = api;
})(this);
