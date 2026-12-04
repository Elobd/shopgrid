// Freistellen von Produktfotos mit dem KI-Modul "cutout" (rembg) auf der NAS.
// Das Modul läuft als eigener Container (siehe compose.yaml) und ist auch für andere Zwecke nutzbar:
//   Web-Oberfläche/API: http://<NAS>:7000  ·  POST /api/remove (Formularfeld "file") → PNG ohne Hintergrund
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.CUTOUT_URL || 'http://cutout:7000';
const MODEL = process.env.CUTOUT_MODEL || 'isnet-general-use';
const status = { state: 'unbekannt', done: 0, queue: 0, error: null };
const queue = [], failed = new Set();
let running = false, onDone = () => {}, photosDir = '';

async function ping() {
  try { const r = await fetch(BASE + '/api', { signal: AbortSignal.timeout(4000) }); status.state = r.status < 500 ? 'bereit' : 'fehler'; }
  catch { status.state = 'nicht installiert'; }
  return status.state === 'bereit';
}
async function removeBg(buf) {
  const fd = new FormData();
  fd.append('file', new Blob([buf]), 'bild.jpg');
  fd.append('model', MODEL);
  const r = await fetch(BASE + '/api/remove', { method: 'POST', body: fd, signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error('KI-Modul antwortet mit ' + r.status);
  const out = Buffer.from(await r.arrayBuffer());
  if (out.length < 100 || out.toString('latin1', 1, 4) !== 'PNG') throw new Error('keine PNG-Antwort');
  return out;
}
// file: Dateiname im Fotoordner · replace(neuerName): Datenbank aktualisieren
function add(file, replace) {
  if (!file || /-c\.png$/.test(file) || failed.has(file) || queue.some(q => q.file === file)) return;
  queue.push({ file, replace }); status.queue = queue.length; run();
}
async function run() {
  if (running || !queue.length) return;
  running = true;
  try {
    if (!(await ping())) { queue.length = 0; status.queue = 0; return; }
    while (queue.length) {
      const { file, replace } = queue.shift(); status.queue = queue.length;
      const src = path.join(photosDir, path.basename(file));
      if (!fs.existsSync(src)) continue;
      try {
        const png = await removeBg(fs.readFileSync(src));
        const out = file.replace(/\.[a-z0-9]+$/i, '') + '-c.png';
        fs.writeFileSync(path.join(photosDir, out), png);
        if (replace(out)) fs.rmSync(src, { force: true }); else fs.rmSync(path.join(photosDir, out), { force: true });
        status.done++; status.error = null; onDone();
      } catch (e) { failed.add(file); status.error = String(e.message || e); console.log('[freistellen]', file, status.error); }
    }
  } finally { running = false; }
}
function start(dir, cb) { photosDir = dir; onDone = cb || onDone; ping(); setInterval(ping, 5 * 60 * 1000); }
module.exports = { start, add, status, ping };
