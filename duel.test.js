const test = require('node:test'), assert = require('node:assert'), D = require('./duel.js'), M = require('./modem.js');
function pair(filter = () => true) {
  const t = { now: 0, q: [], sent: [] };
  const [a, b] = [0, 1].map(i => new D.Peer({ now: () => t.now, change() {}, send: f => { t.sent.push(f); if (filter(f, t.sent.length)) t.q.push([1 - i, f]); } }));
  t.run = () => { while (t.q.length) { const [to, f] = t.q.shift(); [a, b][to].receive(f); } };
  t.wait = () => { t.now += 10001; a.tick(); b.tick(); t.run(); };
  a.create(0, 4242); b.join(1, 4242); t.run();
  return { a, b, t };
}
const same = (a, b) => assert.deepEqual(a.state, b.state);
function finish({ a, b, t }) {
  for (let i = 0; a.state.winner === null && i < 600; i++) {
    const p = a.state.turn ? b : a;
    if (p.pending) { t.wait(); continue; }
    const k = p.state.p[p.me].hand.findIndex(c => D.CARDS[c][2] <= p.state.p[p.me].energy);
    p.act(k < 0 ? 255 : k); t.run();
  }
  for (let i = 0; (a.pending || b.pending) && i < 9; i++) t.wait();
}
test('join, full match, victory, rematch', () => { const g = pair(); same(g.a, g.b); finish(g); same(g.a, g.b); assert.notEqual(g.a.state.winner, null); g.a.rematch(); g.t.run(); same(g.a, g.b); assert.equal(g.b.state.winner, null); });
test('every third message lost: still finishes in sync', () => { const g = pair((f, n) => n % 3 !== 0); for (let i = 0; i < 9 && (!g.a.state || g.a.pending); i++) g.t.wait(); finish(g); same(g.a, g.b); assert.notEqual(g.a.state.winner, null); });
test('duplicate, out of order, wrong game and illegal moves are refused', () => {
  const { a, b, t } = pair(); a.act(255); const f = t.sent.at(-1); t.run();
  assert.equal(b.receive(f), 'duplicate'); t.run();
  const x = f.slice(); x[5] = 99; assert.equal(b.receive(x), 'out-of-order');
  x[2] = 0; assert.equal(b.receive(x), 'ignored');
  assert.throws(() => a.act(255)); assert.throws(() => b.act(50));
  const bad = Uint8Array.from([2, 1, f[2], f[3], 0, b.seq, 3, 255, 0, 0]); assert.equal(b.receive(bad), 'illegal'); same(a, b);
});
test('a move survives real modem audio with noise', () => {
  let seed = 3; const noise = () => ((seed = seed * 48271 % 2147483647) / 2147483647 - .5) * .6;
  const { a, b, t } = pair(); a.act(255); const s = M.encode(t.q.shift()[1], 48000), x = new Float32Array(s.length + 9000); x.set(s, 4000);
  assert.equal(b.receive(M.decode(x.map(v => v + noise()), 48000).bytes), 'ok'); t.run(); same(a, b);
});
