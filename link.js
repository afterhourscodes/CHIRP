// Envelope: [3, version, from(2), to(2), id, type, ...body]. Modem adds CRC16 + Reed-Solomon.
(function (root) {
const T = { MSG: 1, ACK: 2, HELLO: 3, HERE: 4, PING: 5, PONG: 6 }, ALL = 0xffff, MAXTEXT = 200;
const enc = s => [...new TextEncoder().encode(s)], dec = b => new TextDecoder().decode(new Uint8Array(b));
const air = n => ((n + 37) * 0.06 + 0.13) * 1000;
class Link {
  // io: send(bytes), now(), event(kind, data)
  constructor(io, id, name, random = Math.random) { Object.assign(this, { io, id, name, random, next: random() * 256 | 0, peers: {}, seen: [], pending: null, later: [] }); }
  frame(type, to, body, id = this.next = (this.next + 1) % 256) { return [3, 1, this.id >> 8, this.id & 255, to >> 8, to & 255, id, type, ...body]; }
  tx(f) { this.io.send(new Uint8Array(f)); }
  wait(f) { return air(f.length) + 7000 + this.random() * 3000; }
  request(f, to, kind) { this.pending = { f, to, kind, id: f[6], tries: 1, sent: this.io.now(), due: this.io.now() + this.wait(f) }; this.tx(f); }
  message(to, text) {
    const b = enc(text);
    if (!b.length || b.length > MAXTEXT) throw new Error(`Message must be 1-${MAXTEXT} bytes`);
    if (this.pending) throw new Error('Still waiting on the last one');
    const f = this.frame(T.MSG, to, b);
    if (to === ALL) this.tx(f); else this.request(f, to, 'MSG');
    return f[6];
  }
  ping(to) { if (this.pending) throw new Error('Still waiting on the last one'); this.request(this.frame(T.PING, to, []), to, 'PING'); }
  discover() { this.tx(this.frame(T.HELLO, ALL, enc(this.name.slice(0, 16)))); }
  cancel() { this.pending = null; }
  receive(b) {
    if (b.length < 8 || b[0] !== 3 || b[1] !== 1) return 'ignored';
    const from = b[2] << 8 | b[3], to = b[4] << 8 | b[5], id = b[6], type = b[7], body = [...b].slice(8);
    if (from === this.id || from === ALL || (to !== this.id && to !== ALL)) return 'ignored';
    if (type < 1 || type > 6) return 'ignored';
    this.peers[from] ||= 'Device ' + from;
    if (type === T.HELLO || type === T.HERE) {
      this.peers[from] = dec(body.slice(0, 64)) || this.peers[from];
      if (type === T.HELLO) this.later.push({ at: this.io.now() + 500 + this.random() * 6000, f: this.frame(T.HERE, from, enc(this.name.slice(0, 16))) });
      this.io.event('peers');
    } else if (type === T.MSG) {
      const key = `${from}:${id}:${body}`;
      if (to === this.id) this.tx(this.frame(T.ACK, from, [], id));
      if (this.seen.includes(key)) return 'duplicate';
      this.seen.push(key); if (this.seen.length > 50) this.seen.shift();
      this.io.event('message', { from, to, text: dec(body) });
    } else if (type === T.PING) this.tx(this.frame(T.PONG, from, [], id));
    else {
      const p = this.pending;
      if (!p || p.id !== id || p.to !== from || p.kind !== (type === T.ACK ? 'MSG' : 'PING')) return 'duplicate';
      this.pending = null;
      this.io.event(type === T.ACK ? 'delivered' : 'pong', { from, id, ms: this.io.now() - p.sent, tries: p.tries });
    }
    return 'ok';
  }
  tick() {
    const now = this.io.now(), p = this.pending;
    this.later = this.later.filter(x => x.at > now || (this.tx(x.f), false));
    if (!p || now < p.due) return;
    if (p.tries >= 3) { this.pending = null; return this.io.event('failed', p); }
    p.tries++; p.due = now + this.wait(p.f); this.tx(p.f);
  }
}
const api = { Link, ALL };
if (typeof module !== 'undefined') module.exports = api; else root.ChirpLink = api;
})(this);
