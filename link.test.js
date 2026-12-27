const test = require('node:test'), assert = require('node:assert'), { Link, ALL } = require('./link.js'), M = require('./modem.js');
function net(drop = () => false) {
  const n = { now: 0, q: [], log: [], count: 0 };
  n.nodes = [1, 2].map(id => new Link({ now: () => n.now, send: f => { if (!drop(++n.count)) n.q.push([2 - id, f]); }, event: (k, d) => n.log.push([id, k, d]) }, id, 'n' + id, () => 0.5));
  n.run = () => { while (n.q.length) { const [to, f] = n.q.shift(); n.nodes[to].receive(f); } };
  n.step = ms => { n.now += ms; n.nodes.forEach(x => x.tick()); n.run(); };
  return n;
}
const kinds = (n, k) => n.log.filter(e => e[1] === k);
test('discovery and ping', () => { const n = net(); n.nodes[0].discover(); n.run(); n.step(7000); assert.equal(n.nodes[0].peers[2], 'n2'); assert.equal(n.nodes[1].peers[1], 'n1'); n.nodes[0].ping(2); n.run(); assert.equal(kinds(n, 'pong').length, 1); });
test('lost receipt: retried, shown once, then delivered', () => { const n = net(c => c === 2); n.nodes[0].message(2, 'hi 👋'); n.run(); n.step(20000); assert.equal(kinds(n, 'message').length, 1); assert.equal(kinds(n, 'delivered').length, 1); });
test('gives up after 3 tries', () => { const n = net(() => true); n.nodes[0].message(2, 'x'); for (let i = 0; i < 3; i++) n.step(20000); assert.equal(kinds(n, 'failed').length, 1); assert.equal(n.count, 3); });
test('malformed, foreign and oversized input', () => { const n = net(), a = n.nodes[0]; for (const b of [[], [3], [3, 9, 0, 2, 0, 1, 0, 1], [3, 1, 0, 2, 0, 7, 0, 1], [3, 1, 0, 2, 0, 1, 0, 99]]) assert.equal(a.receive(b), 'ignored'); assert.throws(() => a.message(2, 'é'.repeat(101))); });
test('envelope survives real modem audio', () => { const n = net(); n.nodes[0].message(ALL, 'over the air'); const s = M.encode(n.q[0][1], 48000), x = new Float32Array(s.length + 9000); x.set(s, 4000); assert.equal(n.nodes[1].receive(M.decode(x, 48000).bytes), 'ok'); });
