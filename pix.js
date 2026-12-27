// CPX image: [0xC4, sizeCode, colors-1, RGB x colors, 4-bit pixels, CRC32]
(function (root) {
const SIZES = [16, 32, 64];
function crc32(d) { let c = ~0; for (const x of d) { c ^= x; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }
function encode({ n, px, palette }) {
  if (!SIZES.includes(n) || px.length !== n * n || px.some(v => v > 15 || v >= palette.length)) throw new Error('Invalid image');
  const colors = px.reduce((m, v) => Math.max(m, v), 0) + 1;
  const out = [0xc4, SIZES.indexOf(n), colors - 1];
  for (const c of palette.slice(0, colors)) out.push(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
  for (let i = 0; i < px.length; i += 2) out.push(px[i] << 4 | px[i + 1]);
  const c = crc32(out);
  return new Uint8Array([...out, c >>> 24, c >> 16 & 255, c >> 8 & 255, c & 255]);
}
function decode(b) {
  const n = SIZES[b[1]], colors = b[2] + 1, start = 3 + colors * 3;
  if (b[0] !== 0xc4 || !n || colors > 16 || b.length !== start + n * n / 2 + 4) throw new Error('Not a valid CPX image');
  const e = b.length - 4;
  if (crc32(b.subarray(0, e)) !== ((b[e] << 24 | b[e + 1] << 16 | b[e + 2] << 8 | b[e + 3]) >>> 0)) throw new Error('Image checksum failed');
  const palette = Array.from({ length: colors }, (_, i) => '#' + [0, 1, 2].map(k => b[3 + i * 3 + k].toString(16).padStart(2, '0')).join(''));
  const px = new Uint8Array(n * n);
  for (let i = 0; i < px.length; i++) px[i] = b[start + (i >> 1)] >> (i & 1 ? 0 : 4) & 15;
  if (px.some(v => v >= colors)) throw new Error('Bad color index');
  return { n, px, palette };
}
// exact air time for a list of frames: 3 length + frame + 2 CRC + 32 parity bytes, 2 tones each
const seconds = frames => frames.reduce((s, f) => s + 0.13 + (f.length + 37) * 0.06, 0);
const api = { encode, decode, seconds, SIZES };
if (typeof module !== 'undefined') module.exports = api; else root.Pix = api;
})(this);
