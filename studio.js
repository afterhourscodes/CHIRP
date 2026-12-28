(function () {
const $ = i => document.getElementById(i), cv = $('pc'), g = cv.getContext('2d');
let palette = ['#14101f', '#ffffff', '#ff4d6d', '#ff9f1c', '#ffe14d', '#4ade80', '#22d3ee', '#3b82f6', '#6b3fd4', '#c084fc', '#f472b6', '#8b5a2b', '#94a3b8', '#475569', '#065f46', '#000000'];
let n = 16, px = new Uint8Array(256), color = 1, tool = 'pen', zoom = 20, grid = true, undo = [], redo = [], down = null, version = 0;
const image = () => ({ n, px, palette });
const snap = () => ({ n, px: px.slice() });
const commit = () => { undo.push(snap()); if (undo.length > 100) undo.shift(); redo = []; };
function paint(c, img, z, lines) {
  const x = c.getContext('2d'); c.width = c.height = img.n * z;
  img.px.forEach((v, i) => { x.fillStyle = img.palette[v]; x.fillRect(i % img.n * z, (i / img.n | 0) * z, z, z); });
  if (lines) { x.fillStyle = '#8886'; for (let i = 1; i < img.n; i++) { x.fillRect(i * z, 0, 1, c.height); x.fillRect(0, i * z, c.width, 1); } }
}
async function render() {
  paint(cv, image(), zoom, grid && zoom > 5);
  document.querySelectorAll('#pal button').forEach((b, i) => { b.style.background = palette[i]; b.className = i === color ? 'on' : ''; });
  document.querySelectorAll('[data-tool]').forEach(b => b.className = b.dataset.tool === tool ? 'on' : '');
  $('col').value = palette[color]; $('size').value = n;
  const v = ++version, data = Pix.encode(image());
  try {
    const f = await Files.pack('art.cpx', data, 0); if (v !== version) return;
    $('info').textContent = `Image ${data.length} B → ${f.reduce((s, x) => s + x.length, 0)} B in ${f.length} part(s), about ${Math.ceil(Pix.seconds(f))} s. (normal speed) ✅ Fits (55000 B max)`;
  } catch (e) { $('info').textContent = '❌ ' + e.message; }
}
function load(img) { commit(); n = img.n; px = img.px.slice(); img.palette.forEach((c, i) => palette[i] = c); zoom = Math.max(4, 320 / n | 0); render(); }
function apply(e) {
  const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * n), y = Math.floor((e.clientY - r.top) / r.height * n);
  if (x < 0 || y < 0 || x >= n || y >= n) return;
  const i = y * n + x, c = tool === 'erase' ? 0 : color;
  if (tool === 'pick') { color = px[i]; tool = 'pen'; down = null; }
  else if (tool === 'fill') {
    const from = px[i], todo = [i];
    while (from !== c && todo.length) { const p = todo.pop(); if (px[p] !== from) continue; px[p] = c;
      if (p % n) todo.push(p - 1); if (p % n < n - 1) todo.push(p + 1); if (p >= n) todo.push(p - n); if (p < n * n - n) todo.push(p + n); }
  } else { // line from the last point so fast strokes have no gaps
    const [a, b] = down || [x, y], steps = Math.max(Math.abs(x - a), Math.abs(y - b), 1);
    for (let s = 0; s <= steps; s++) px[Math.round(b + (y - b) * s / steps) * n + Math.round(a + (x - a) * s / steps)] = c;
    down = [x, y];
  }
  render();
}
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); if (tool !== 'pick') commit(); down = null; apply(e); };
cv.onpointermove = e => { if (e.buttons && down) apply(e); };
cv.onpointerup = () => down = null;
palette.forEach((_, i) => { const b = document.createElement('button'); b.ariaLabel = 'Color ' + (i + 1); b.onclick = () => { color = i; render(); }; $('pal').append(b); });
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = b.dataset.tool; render(); });
$('col').oninput = e => { palette[color] = e.target.value; render(); };
const travel = (a, b) => { const s = a.pop(); if (!s) return; b.push(snap()); n = s.n; px = s.px; render(); };
$('un').onclick = () => travel(undo, redo); $('re').onclick = () => travel(redo, undo);
$('clr').onclick = () => { commit(); px = new Uint8Array(n * n); render(); };
$('size').onchange = e => { commit(); const m = +e.target.value, q = new Uint8Array(m * m); for (let y = 0; y < Math.min(n, m); y++) q.set(px.slice(y * n, y * n + Math.min(n, m)), y * m); n = m; px = q; zoom = 320 / n | 0; render(); };
$('zoom').oninput = e => { zoom = +e.target.value; render(); };
$('grid').onclick = () => { grid = !grid; render(); };
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); };
$('ex').onclick = () => save(new Blob([Pix.encode(image())]), 'art.cpx');
$('png').onclick = () => { const c = document.createElement('canvas'); paint(c, image(), 8); c.toBlob(b => save(b, 'art.png')); };
$('im').onchange = async e => { try { load(Pix.decode(new Uint8Array(await e.target.files[0].arrayBuffer()))); } catch (x) { $('info').textContent = x.message; } e.target.value = ''; };
window.Studio = { image, load, preview: img => { paint($('rx'), img, 256 / img.n); $('rx').hidden = $('edit').hidden = false; $('edit').onclick = () => load(img); } };
render();
})();
