// File frames: [0, id, index, total, ...slice]. Payload: [flags, body..., SHA-256 prefix (8)].
// flags: 1 gzip, 2 hashed, 4 AES-GCM. body: [nameLength, name, data], encrypted as salt+iv+ciphertext.
(function (root) {
const CHUNK = 217, LIMIT = 55000;
const pipe = async (d, T) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new T('gzip'))).arrayBuffer());
const sha = async d => new Uint8Array(await crypto.subtle.digest('SHA-256', d)).subarray(0, 8);
async function key(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function pack(name, data, id, chunk = CHUNK, pass = '') {
  const limit = chunk > CHUNK ? chunk * 254 : LIMIT;
  let body = data, flags = 2;
  const z = typeof CompressionStream === 'undefined' ? data : await pipe(data, CompressionStream); if (z.length < data.length) { body = z; flags |= 1; }
  const n = new TextEncoder().encode(name.slice(-40));
  let inner = new Uint8Array([n.length, ...n, ...body]);
  if (pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), inner));
    inner = new Uint8Array([...salt, ...iv, ...ct]); flags |= 4;
  }
  const head = new Uint8Array([flags, ...inner]), all = new Uint8Array([...head, ...await sha(head)]);
  if (all.length > limit) throw new Error(`Too big: ${all.length} bytes after packing, max ${limit}`);
  const total = Math.ceil(all.length / chunk);
  return Array.from({ length: total }, (_, i) => new Uint8Array([0, id, i, total, ...all.subarray(i * chunk, (i + 1) * chunk)]));
}
async function open(all, pass) {
  const flags = all[0], head = all.subarray(0, -8);
  if (!(flags & 2) || String(await sha(head)) !== String(all.subarray(-8))) throw new Error('Integrity check failed, send again');
  let inner = head.slice(1);
  if (flags & 4) {
    if (!pass) throw new Error('This file is encrypted: enter the passphrase, then send again');
    try { inner = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: inner.subarray(16, 28) }, await key(pass, inner.subarray(0, 16)), inner.subarray(28))); }
    catch { throw new Error('Wrong passphrase, fix it and send again'); }
  }
  const end = 1 + inner[0];
  const name = new TextDecoder().decode(inner.subarray(1, end)).replace(/[\/\\]/g, '_') || 'file';
  let file = inner.slice(end);
  if (flags & 1) file = await pipe(file, DecompressionStream);
  return { name, file };
}
function assembler(getPass = () => '') {
  let current, parts, last = 0, done;
  const take = async (frame, now = Date.now()) => {
    const [zero, id, i, total] = frame;
    if (zero !== 0 || i >= total) return null;
    if (current !== `${id}/${total}`) { current = `${id}/${total}`; parts = Array(total); done = false; }
    last = now;
    if (done || parts[i]) return { id, duplicate: true, part: i + 1, total, missing: take.missing() };
    parts[i] = frame.slice(4);
    const missing = take.missing();
    if (missing.length) return { id, part: i + 1, total, missing };
    try {
      const result = await open(new Uint8Array(await new Blob(parts).arrayBuffer()), getPass());
      done = true; return { id, ...result, total, missing };
    } catch (e) { current = undefined; throw e; }
  };
  take.missing = () => done ? [] : [...parts.keys()].filter(k => !parts[k]).map(k => k + 1);
  take.expire = (now = Date.now()) => { if (!current || done || now - last < 300000) return false; current = parts = undefined; return true; };
  return take;
}
if (typeof module !== 'undefined') module.exports = { pack, assembler }; else root.Files = { pack, assembler };
})(this);
