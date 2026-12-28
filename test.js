const test = require('node:test'), assert = require('node:assert'), M = require('./modem.js');
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const msg = 'yo, sent through thin air 🔊 0123456789';
const pad = (s, r) => { const o = new Float32Array(s.length + r); o.set(s, r >> 1); return o; };
const noisy = (s, a) => s.map(v => v + a * (rnd() * 2 - 1));
const got = (x, r) => M.decode(x, r)?.text;
for (const r of [44100, 48000]) test(`clean ${r}`, () => assert.equal(got(pad(M.encode(msg, r), r), r), msg));
test('loud noise', () => assert.equal(got(noisy(pad(M.encode(msg, 48000), 48000), 0.8), 48000), msg));
test('quiet + echo', () => { const s = pad(M.encode(msg, 48000), 48000); assert.equal(got(s.map((v, i) => 0.05 * (v + 0.4 * (s[i - 700] || 0))), 48000), msg); });
test('150ms dropout is repaired', () => { const s = pad(M.encode(msg, 48000), 48000); s.fill(0, 50000, 57200); const r = M.decode(s, 48000); assert.equal(r.text, msg); assert.ok(r.fixed > 0); });
test('sender 44.1k, clock 0.05% off', () => { const s = M.encode(msg, 48000); const o = Float32Array.from({ length: Math.floor(s.length / 1.0005) }, (_, i) => { const p = i * 1.0005, k = p | 0; return s[k] + (p - k) * ((s[k + 1] || 0) - s[k]); }); assert.equal(got(pad(o, 9000), 48000), msg); });
test('pure noise gives nothing', () => assert.equal(M.decode(noisy(new Float32Array(96000), 0.5), 48000)?.text, undefined));
test('truncated gives nothing', () => assert.equal(M.decode(M.encode(msg, 48000).slice(0, 30000), 48000)?.text, undefined));
test('max length', () => { const t = 'a'.repeat(M.MAX); assert.equal(got(M.encode(t, 48000), 48000), t); assert.throws(() => M.encode(t + 'a', 48000)); });
test('RS fixes up to 16 byte errors, 200 trials', () => {
  for (let t = 0; t < 200; t++) {
    const d = Array.from({ length: 40 }, () => rnd() * 256 | 0), w = M.rsEncode(d), bad = w.slice(), at = new Set();
    while (at.size < 1 + t % 16) at.add(rnd() * w.length | 0);
    at.forEach(i => bad[i] ^= 1 + (rnd() * 255 | 0));
    assert.deepEqual(M.rsDecode(bad)?.data, d);
  }
});
test('streaming: two messages arrive in small chunks', () => {
  const rx = M.receiver(48000), out = [];
  for (const t of ['first one', 'second one']) {
    const s = noisy(pad(M.encode(t, 48000), 30000), 0.2);
    for (let i = 0; i < s.length; i += 9600) { const r = rx(s.slice(i, i + 9600)); if (r) out.push(r.text); }
  }
  assert.deepEqual(out, ['first one', 'second one']);
});
test('file survives noisy audio, streamed, with one part lost then resent', async () => {
  const F = require('./files.js'), data = Uint8Array.from({ length: 500 }, () => rnd() * 256 | 0);
  const frames = await F.pack('a.bin', data, 9), rx = M.receiver(48000), asm = F.assembler();
  let out;
  for (const k of [0, 2, 1]) {
    const s = noisy(pad(M.encode(frames[k], 48000), 30000), 0.3);
    for (let i = 0; i < s.length; i += 9600) { const r = rx(s.slice(i, i + 9600)); if (r) out = await asm(r.bytes); }
    if (k === 2) assert.deepEqual(out.missing, [2]);
  }
  assert.equal(out.name, 'a.bin'); assert.deepEqual(out.file, data);
});
const P = require('./pix.js'), F = require('./files.js');
const art = (n, colors, f) => ({ n, palette: Array.from({ length: colors }, (_, i) => '#' + (i * 1118481).toString(16).padStart(6, '0')), px: Uint8Array.from({ length: n * n }, f) });
for (const n of P.SIZES) for (const [name, c, f] of [['empty', 1, () => 0], ['2 colors', 2, (_, i) => i & 1], ['16 colors full', 16, () => 1 + rnd() * 15 | 0]])
  test(`image ${n} ${name}: exact through chunking, any order, with duplicate`, async () => {
    const img = art(n, c, f), frames = await F.pack('art.cpx', P.encode(img), 3), asm = F.assembler();
    let out; for (const fr of [...frames].reverse()) { out = await asm(fr); if (!out.file) assert.ok((await asm(fr)).duplicate); }
    assert.deepEqual(P.decode(out.file), img); assert.ok(frames.every(x => x.length <= M.MAX));
  });
test('damaged or truncated image is rejected', () => { const b = P.encode(art(32, 4, (_, i) => i % 4)); b[40] ^= 1; assert.throws(() => P.decode(b)); assert.throws(() => P.decode(b.slice(0, -1))); });
test('max payload fits, one byte more is refused; stale transfer expires', async () => {
  const data = n => Uint8Array.from({ length: n }, () => rnd() * 256 | 0);
  const frames = await F.pack('a', data(54989), 1); assert.equal(frames.length, 254);
  await assert.rejects(F.pack('a', data(54990), 1));
  const asm = F.assembler(); await asm(frames[0], 0); assert.ok(!asm.expire(1000)); assert.ok(asm.expire(300001));
});
test('image survives noisy audio', async () => {
  const img = art(16, 16, (_, i) => i % 16), [fr] = await F.pack('art.cpx', P.encode(img), 5);
  const r = M.decode(noisy(pad(M.encode(fr, 48000), 9000), 0.5), 48000);
  assert.deepEqual(P.decode((await F.assembler()(r.bytes)).file), img);
});
for (const r of [44100, 48000]) test(`turbo ${r}: noise, echo, full frame`, () => {
  const d = Uint8Array.from({ length: M.MAX }, () => rnd() * 256 | 0), s = pad(M.encode(d, r, true), 20000);
  const out = M.decode(noisy(s.map((v, i) => v + 0.3 * (s[i - 200] || 0)), 0.15), r);
  assert.deepEqual(out.bytes, d); assert.ok(s.length / r < 3.6);
});
for (const r of [44100, 48000]) test(`ultra ${r}: full frame with noise and short echo`, () => {
  const d = Uint8Array.from({ length: M.UMAX }, () => rnd() * 256 | 0), s = pad(M.encode(d, r, 'ultra'), 20000);
  const out = M.decode(noisy(s.map((v, i) => v + 0.25 * (s[i - 90] || 0)), 0.03), r);
  assert.deepEqual(out?.bytes, d); assert.ok(s.length / r < 2.5);
});
test('ultra: file parts, streamed back to back', async () => {
  const d = Uint8Array.from({ length: 4000 }, () => rnd() * 256 | 0), rx = M.receiver(48000), asm = F.assembler();
  let out;
  for (const f of await F.pack('b', d, 2, M.UMAX - 4)) { const s = pad(M.encode(f, 48000, 'ultra'), 19200); for (let i = 0; i < s.length; i += 9600) { const r = rx(s.slice(i, i + 9600)); if (r) out = await asm(r.bytes); } }
  assert.deepEqual(out.file, d);
});
test('max mode round trip, both sample rates', () => { for (const r of [44100, 48000]) { const d = Uint8Array.from({ length: M.UMAX }, () => rnd() * 256 | 0); assert.deepEqual(M.decode(pad(M.encode(d, r, 'max'), 20000), r)?.bytes, d); } });
test('encryption: hides name and data, wrong passphrase refused, resend works', async () => {
  const data = new TextEncoder().encode('secret plans '.repeat(5)), [fr] = await F.pack('plans.txt', data, 4, 217, 'owl');
  assert.ok(!Buffer.from(fr).includes('plans'));
  let pass = 'cat'; const asm = F.assembler(() => pass); await assert.rejects(asm(fr), /passphrase/);
  pass = 'owl'; const out = await asm(fr); assert.equal(out.name, 'plans.txt'); assert.deepEqual(out.file, data);
});
test('tampered file payload is refused', async () => { const [fr] = await F.pack('a', new Uint8Array([1, 2, 3]), 8); fr[8] ^= 1; await assert.rejects(F.assembler()(fr), /Integrity/); });
