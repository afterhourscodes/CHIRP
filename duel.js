// VOIDSONG rules + stop-and-wait protocol. No DOM, no audio.
(function (root) {
// name, category, cost, band(0 low,1 mid,2 high), rarity, effects, lore
const CARDS = [
 ['Pulse Lance','Attack',1,0,'Common',{d:3},'A spear of bass.'], ['Shatter Note','Attack',3,2,'Rare',{d:6},'Glass remembers.'],
 ['Needle Trill','Attack',2,1,'Uncommon',{p:3},'Slips through shields.'], ['Supernova','Attack',5,0,'Mythic',{d:10},'The last downbeat.'],
 ['Hush Wall','Defense',1,1,'Common',{s:4},'Silence, made solid.'], ['Aegis Chord','Defense',3,0,'Rare',{s:7,h:2},'Three voices hold.'],
 ['Mend Hymn','Ability',2,2,'Common',{h:4},'Hulls sing shut.'], ['Siphon','Ability',4,1,'Rare',{d:4,h:4},'Your song, now mine.'],
 ['Capacitor','Resource',0,2,'Common',{e:2},'Stored lightning.'], ['Dynamo','Resource',2,0,'Uncommon',{m:1},'+1 max energy.'],
 ['Deep Scan','Utility',1,1,'Common',{c:2},'Listen harder.'], ['Recoil','Utility',0,2,'Uncommon',{d:2,c:1},'A quick jab.']];
const DECKS = { Ember:[0,0,0,1,1,2,2,3,4,8,8,11,11,10,9,7], Bulwark:[0,0,4,4,4,5,5,6,6,7,7,2,9,10,3,8], Flux:[0,2,2,8,8,9,9,10,10,11,11,1,3,4,6,7] };
const NAMES = Object.keys(DECKS);
const rand = (s, n) => (s.rng = (s.rng * 48271) % 2147483647) % n;
function draw(s, p, k) { while (k--) { if (!p.deck.length) p.deck = p.discard.splice(0); if (!p.deck.length) return; const c = p.deck.splice(rand(s, p.deck.length), 1)[0]; if (p.hand.length < 6) p.hand.push(c); else p.discard.push(c); } }
function begin(s) { const p = s.p[s.turn]; s.round++; p.max = Math.min(6, p.max + 1); p.energy = p.max; p.shield = 0; if (s.round > 30) p.hp -= 2; draw(s, p, 1); check(s); }
function check(s) { s.p.forEach((p, i) => { if (p.hp <= 0 && s.winner === null) s.winner = 1 - i; }); }
function newGame(seed, decks) {
  const s = { rng: seed % 2147483646 + 1, turn: 0, round: 0, last: -1, winner: null, log: [], p: decks.map(d => ({ hp: 24, shield: 0, max: 0, energy: 0, hand: [], discard: [], deck: DECKS[NAMES[d]].slice() })) };
  draw(s, s.p[0], 3); draw(s, s.p[1], 4); begin(s); return s;
}
const harmonic = (s, c) => s.last >= 0 && CARDS[c][3] === (s.last + 1) % 3;
// action: hand index, or 255 to end the turn. Returns a new state; throws if illegal.
function apply(state, who, a) {
  const s = structuredClone(state);
  if (s.winner !== null || s.turn !== who) throw new Error('Not your turn');
  if (a === 255) { s.turn = 1 - who; begin(s); return s; }
  const me = s.p[who], foe = s.p[1 - who], id = me.hand[a];
  if (id === undefined) throw new Error('No such card');
  const [name, , cost, band, , fx] = CARDS[id];
  if (cost > me.energy) throw new Error('Not enough energy');
  const b = harmonic(s, id) ? 2 : 0;
  me.energy -= cost; me.hand.splice(a, 1); me.discard.push(id); s.last = band;
  if (fx.d) { const hit = fx.d + b, block = Math.min(foe.shield, hit); foe.shield -= block; foe.hp -= hit - block; }
  if (fx.p) foe.hp -= fx.p + b;
  if (fx.s) me.shield += fx.s + b;
  if (fx.h) me.hp = Math.min(24, me.hp + fx.h + b);
  if (fx.e) me.energy += fx.e;
  if (fx.m) me.max = Math.min(6, me.max + fx.m);
  if (fx.c) draw(s, me, fx.c);
  s.log.unshift(`P${who + 1} played ${name}${b ? ' ♫ harmonic' : ''}`); s.log.length = Math.min(s.log.length, 8);
  check(s); return s;
}
const hash = s => { let h = 2166136261; for (const c of JSON.stringify(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h & 0xffff; };

// Frame: [2, version, gameHi, gameLo, sender, seq, type, ...payload]. CRC16 + Reed-Solomon come from the modem.
const T = { JOIN: 1, START: 2, ACT: 3, ACK: 4, NAK: 5 };
class Peer {
  constructor(io, saved) { this.io = io; Object.assign(this, { me: 0, game: 0, seq: 0, state: null, pending: null, phase: 'menu', error: '', deck: 0 }, saved); }
  frame(type, seq, pay) { return [2, 1, this.game >> 8, this.game & 255, this.me, seq, type, ...pay]; }
  tx(f) { this.io.send(new Uint8Array(f)); }
  queue(type, pay, next) { this.pending = { f: this.frame(type, this.seq, pay), seq: this.seq, next, tries: 1, due: this.io.now() + 10000 }; this.error = ''; this.tx(this.pending.f); this.io.change(); }
  create(deck, game) { Object.assign(this, { me: 0, game, deck, seq: 0, state: null, pending: null, phase: 'waiting' }); this.io.change(); }
  join(deck, game) { Object.assign(this, { me: 1, game, deck, seq: 0, state: null, phase: 'joining' }); this.queue(T.JOIN, [deck]); }
  start(guestDeck, seed = Math.random() * 2e9 >>> 0) { this.guest = guestDeck; this.queue(T.START, [seed >>> 24, seed >> 16 & 255, seed >> 8 & 255, seed & 255, this.deck, guestDeck], newGame(seed, [this.deck, guestDeck])); }
  rematch() { if (this.me === 0 && this.state?.winner !== null && !this.pending) this.start(this.guest); }
  act(a) { if (this.pending) throw new Error('Still sending'); const next = apply(this.state, this.me, a), h = hash(next); this.queue(T.ACT, [a, h >> 8, h & 255], next); }
  commit() { const p = this.pending; if (p.next) { this.state = p.next; this.phase = 'playing'; } this.seq = p.seq + 1; this.pending = null; }
  reply(type, seq) { this.last = this.frame(type, seq, []); this.tx(this.last); }
  receive(b) {
    const [tag, ver, hi, lo, sender, seq, type, ...pay] = b;
    if (tag !== 2 || ver !== 1 || (hi << 8 | lo) !== this.game || sender !== 1 - this.me || this.phase === 'menu') return 'ignored';
    const p = this.pending;
    if (type === T.ACK) { if (!p || seq !== p.seq) return 'duplicate'; this.commit(); this.io.change(); return 'ok'; }
    if (type === T.NAK) { this.error = 'Devices disagree on the game state. Start a new match.'; this.pending = null; this.io.change(); return 'desync'; }
    if (type === T.JOIN && this.me === 0) { if (this.phase === 'waiting' && !p && pay[0] < 3) { this.seq = 1; this.start(pay[0]); return 'ok'; } if (p) this.tx(p.f); return 'duplicate'; }
    if (p && type === T.ACT && seq === p.seq + 1) this.commit(); // their next move proves they got ours
    if (type === T.START && this.me === 1 && pay.length === 6) {
      if (this.phase === 'playing' && seq < this.seq) { this.tx(this.last); return 'duplicate'; }
      if (this.state && this.state.winner === null) return 'rejected';
      this.state = newGame(((pay[0] << 24) | (pay[1] << 16) | (pay[2] << 8) | pay[3]) >>> 0, [pay[4], pay[5]]);
      this.pending = null; this.phase = 'playing'; this.seq = seq + 1; this.reply(T.ACK, seq); this.io.change(); return 'ok';
    }
    if (type !== T.ACT || !this.state) return 'rejected';
    if (seq < this.seq) { if (this.last) this.tx(this.last); return 'duplicate'; }
    if (seq > this.seq) return 'out-of-order';
    let next; try { next = apply(this.state, sender, pay[0]); } catch { return 'illegal'; }
    if (hash(next) !== (pay[1] << 8 | pay[2])) { this.reply(T.NAK, seq); return 'desync'; }
    this.state = next; this.seq++; this.reply(T.ACK, seq); this.io.change(); return 'ok';
  }
  tick() { const p = this.pending; if (!p || this.io.now() < p.due) return; if (p.tries >= 4) { if (!this.error) { this.error = 'No answer. Move devices closer, then Retry.'; this.io.change(); } return; } p.tries++; p.due = this.io.now() + 10000; this.tx(p.f); }
  retry() { if (this.pending) { Object.assign(this.pending, { tries: 1, due: this.io.now() + 10000 }); this.error = ''; this.tx(this.pending.f); this.io.change(); } }
}
const api = { CARDS, NAMES, newGame, apply, harmonic, Peer };
if (typeof module !== 'undefined') module.exports = api; else root.Duel = api;
})(this);
