// File frames: [0, id, index, total, ...slice]. Payload: [gzipped?, nameLength, name, data].
(function (root) {
const CHUNK = 217, LIMIT = 8192;
const pipe = async (d, T) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new T('gzip'))).arrayBuffer());
async function pack(name, data, id) {
  let body = data, gz = 0;
  if (typeof CompressionStream !== 'undefined') { const z = await pipe(data, CompressionStream); if (z.length < data.length) { body = z; gz = 1; } }
  const n = new TextEncoder().encode(name.slice(-40));
  const all = new Uint8Array([gz, n.length, ...n, ...body]);
  if (all.length > LIMIT) throw new Error(`Too big: ${all.length} bytes after compression, max ${LIMIT}`);
  const total = Math.ceil(all.length / CHUNK);
  return Array.from({ length: total }, (_, i) => new Uint8Array([0, id, i, total, ...all.subarray(i * CHUNK, (i + 1) * CHUNK)]));
}
function assembler() {
  let key, parts, last = 0, done;
  const take = async (frame, now = Date.now()) => {
    const [zero, id, i, total] = frame;
    if (zero !== 0 || i >= total) return null;
    if (key !== `${id}/${total}`) { key = `${id}/${total}`; parts = Array(total); done = false; }
    last = now;
    if (done || parts[i]) return { id, duplicate: true, part: i + 1, total, missing: take.missing() };
    parts[i] = frame.slice(4);
    const missing = take.missing();
    if (missing.length) return { id, part: i + 1, total, missing };
    const all = new Uint8Array(await new Blob(parts).arrayBuffer()), end = 2 + all[1];
    const name = new TextDecoder().decode(all.subarray(2, end)).replace(/[\/\\]/g, '_') || 'file';
    let file = all.slice(end);
    if (all[0]) file = await pipe(file, DecompressionStream);
    done = true;
    return { id, name, file, total, missing };
  };
  take.missing = () => done ? [] : [...parts.keys()].filter(k => !parts[k]).map(k => k + 1);
  take.expire = (now = Date.now()) => { if (!key || done || now - last < 300000) return false; key = parts = undefined; return true; };
  return take;
}
if (typeof module !== 'undefined') module.exports = { pack, assembler }; else root.Files = { pack, assembler };
})(this);
