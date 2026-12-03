// ShopGrid – Server (ohne externe Abhängigkeiten, Node 22+)
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { parseSpoken } = require('./lib/parse');
const { SEED, CATEGORIES } = require('./lib/seed');
const ICONS = require('./lib/icons');
const updater = require('./lib/updater');
const BUILD = updater.current().slice(0, 7) || 'lokal';

const PORT = Number(process.env.PORT || 8090);
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PHOTOS = path.join(DATA, 'photos');
const PUBLIC = path.join(__dirname, 'public');
fs.mkdirSync(PHOTOS, { recursive: true });

// ---------- Datenbank ----------
const db = new DatabaseSync(path.join(DATA, 'shopgrid.db'));
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT NOT NULL DEFAULT '#e4572e', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  category TEXT NOT NULL DEFAULT 'Sonstiges', icon TEXT NOT NULL DEFAULT '🛒',
  photo TEXT, pack_size TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS list (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  spec TEXT, added_by INTEGER REFERENCES users(id), added_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS recent (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  bought_by INTEGER, bought_at TEXT DEFAULT CURRENT_TIMESTAMP);
-- Für Stufe 2/3 (Rezepte, auch für die spätere Fitness-App) schon angelegt:
CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, servings INTEGER DEFAULT 4,
  source_url TEXT, photo TEXT, steps_json TEXT, mc_steps_json TEXT,
  kcal REAL, protein REAL, carbs REAL, fat REAL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id INTEGER PRIMARY KEY, recipe_id INTEGER REFERENCES recipes(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id), text TEXT, amount REAL, unit TEXT);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`);
db.exec('PRAGMA foreign_keys = ON');

if (!db.prepare("SELECT value FROM meta WHERE key='seeded'").get()) {
  const ins = db.prepare('INSERT OR IGNORE INTO items (name, category, icon) VALUES (?, ?, ?)');
  for (const [cat, list] of Object.entries(SEED)) for (const [name] of list) ins.run(name, cat, ICONS.guess(name).icon);
  db.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
}

// Umstellung auf schematische Icons (v0.2): Emoji-Icons ersetzen
if (!db.prepare("SELECT value FROM meta WHERE key='icons_v2'").get()) {
  for (const it of db.prepare("SELECT id, name FROM items WHERE icon NOT LIKE 'fa:%'").all())
    db.prepare('UPDATE items SET icon = ? WHERE id = ?').run(ICONS.guess(it.name).icon, it.id);
  db.prepare("INSERT INTO meta (key, value) VALUES ('icons_v2', '1')").run();
}

// v3: eigene Obst-/Gemüse-Icons statt Apfel/Karotte für alles
if (!db.prepare("SELECT value FROM meta WHERE key='icons_v3'").get()) {
  for (const it of db.prepare("SELECT id, name FROM items WHERE icon IN ('fa:apple-whole','fa:carrot','fa:tree')").all()) {
    const g = ICONS.guess(it.name).icon;
    if (g.startsWith('fa:sg-')) db.prepare('UPDATE items SET icon = ? WHERE id = ?').run(g, it.id);
  }
  db.prepare("INSERT INTO meta (key, value) VALUES ('icons_v3', '1')").run();
}

let version = Date.now();
const clients = new Set();
function changed(by) {
  version = Date.now();
  const msg = `data: ${JSON.stringify({ version, by: by || null })}\n\n`;
  for (const res of clients) res.write(msg);
}

// ---------- Hilfen ----------
const send = (res, code, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
};
const readBody = (req, limit = 15e6) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('zu groß')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
const readJson = async req => { const b = await readBody(req, 1e6); return b.length ? JSON.parse(b.toString('utf8')) : {}; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function state() {
  return {
    version,
    build: BUILD,
    categories: CATEGORIES,
    icons: ICONS.ALL,
    users: db.prepare('SELECT id, name, color FROM users ORDER BY id').all(),
    items: db.prepare('SELECT id, name, category, icon, photo, pack_size FROM items ORDER BY name COLLATE NOCASE').all(),
    list: db.prepare('SELECT item_id, spec, added_by, added_at FROM list ORDER BY added_at').all(),
    recent: db.prepare('SELECT item_id, bought_by, bought_at FROM recent ORDER BY bought_at DESC LIMIT 24').all(),
  };
}

// Bundesdeutsch -> österreichisch (Alexa schreibt oft "Tomaten" statt "Paradeiser")
const SYN = { tomate: 'Paradeiser', tomaten: 'Paradeiser', kartoffel: 'Erdäpfel', kartoffeln: 'Erdäpfel', sahne: 'Schlagobers',
  schlagsahne: 'Schlagobers', quark: 'Topfen', blumenkohl: 'Karfiol', hackfleisch: 'Faschiertes', aprikose: 'Marillen',
  aprikosen: 'Marillen', 'brötchen': 'Semmeln', semmel: 'Semmeln', hefe: 'Germ', 'würstchen': 'Würstel', 'saure sahne': 'Sauerrahm',
  'hähnchenbrust': 'Hühnerbrust', klopapier: 'Klopapier', toilettenpapier: 'Klopapier', 'pommes frites': 'Pommes' };
function findOrCreateItem(name) {
  name = cap(String(name).trim()).slice(0, 80);
  if (!name) return null;
  if (SYN[name.toLowerCase()]) name = SYN[name.toLowerCase()];
  let it = db.prepare('SELECT * FROM items WHERE name = ?').get(name);
  if (!it) {
    // einfache Singular/Plural-Toleranz: "Eier" ~ "Ei", "Tomaten" ~ "Tomate"
    for (const v of [name + 'n', name + 'e', name + 'er', name + 's', name.replace(/(er|en|n|e|s)$/i, '')]) {
      it = db.prepare('SELECT * FROM items WHERE name = ?').get(v);
      if (it) break;
    }
  }
  if (!it) {
    const g = ICONS.guess(name);
    db.prepare('INSERT INTO items (name, category, icon) VALUES (?, ?, ?)').run(name, g.category || 'Sonstiges', g.icon);
    it = db.prepare('SELECT * FROM items WHERE name = ?').get(name);
  }
  return it;
}

function addToList(itemId, spec, userId) {
  const existing = db.prepare('SELECT * FROM list WHERE item_id = ?').get(itemId);
  if (existing) {
    if (spec && spec !== existing.spec) {
      const merged = existing.spec ? `${existing.spec} + ${spec}` : spec;
      db.prepare('UPDATE list SET spec = ? WHERE item_id = ?').run(merged, itemId);
    }
  } else {
    db.prepare('INSERT INTO list (item_id, spec, added_by) VALUES (?, ?, ?)').run(itemId, spec || null, userId || null);
  }
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  let mm;

  if (p === '/api/state' && m === 'GET') return send(res, 200, state());

  if (p === '/api/events' && m === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`data: ${JSON.stringify({ version })}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }

  if (p === '/api/users' && m === 'POST') {
    const { name, color } = await readJson(req);
    if (!name || !String(name).trim()) return send(res, 400, { error: 'Name fehlt' });
    db.prepare('INSERT OR IGNORE INTO users (name, color) VALUES (?, ?)').run(String(name).trim().slice(0, 30), color || '#e4572e');
    const u = db.prepare('SELECT id, name, color FROM users WHERE name = ?').get(String(name).trim());
    changed(); return send(res, 200, u);
  }
  if ((mm = p.match(/^\/api\/users\/(\d+)$/)) && m === 'PATCH') {
    const b = await readJson(req);
    if (b.name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(b.name).trim().slice(0, 30), +mm[1]);
    if (b.color) db.prepare('UPDATE users SET color = ? WHERE id = ?').run(b.color, +mm[1]);
    changed(); return send(res, 200, { ok: true });
  }

  // Freitext / Sprache: "Käse und Eier, 2 Packungen Nudeln"
  if (p === '/api/add' && m === 'POST') {
    const { text, user_id } = await readJson(req);
    const known = db.prepare('SELECT name FROM items').all().map(r => r.name);
    const parts = parseSpoken(String(text || ''), known);
    const added = [];
    for (const part of parts) {
      const it = findOrCreateItem(part.name);
      if (!it) continue;
      addToList(it.id, part.spec, user_id);
      added.push({ item_id: it.id, name: it.name, spec: part.spec || null });
    }
    if (added.length) changed(user_id);
    return send(res, 200, { added });
  }

  if (p === '/api/items' && m === 'POST') {
    const b = await readJson(req);
    const it = findOrCreateItem(b.name);
    if (!it) return send(res, 400, { error: 'Name fehlt' });
    if (b.category || b.icon) db.prepare('UPDATE items SET category = COALESCE(?, category), icon = COALESCE(?, icon) WHERE id = ?').run(b.category || null, b.icon || null, it.id);
    changed(); return send(res, 200, db.prepare('SELECT * FROM items WHERE id = ?').get(it.id));
  }
  if ((mm = p.match(/^\/api\/items\/(\d+)$/))) {
    const id = +mm[1];
    if (m === 'PATCH') {
      const b = await readJson(req);
      for (const f of ['name', 'category', 'icon', 'pack_size']) {
        if (b[f] !== undefined) {
          try { db.prepare(`UPDATE items SET ${f} = ? WHERE id = ?`).run(b[f] === '' && f === 'pack_size' ? null : String(b[f]).slice(0, 80), id); }
          catch { return send(res, 409, { error: 'Diesen Namen gibt es schon' }); }
        }
      }
      changed(); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') {
      const it = db.prepare('SELECT photo FROM items WHERE id = ?').get(id);
      if (it && it.photo) fs.rmSync(path.join(PHOTOS, it.photo), { force: true });
      db.prepare('DELETE FROM items WHERE id = ?').run(id);
      changed(); return send(res, 200, { ok: true });
    }
  }
  if ((mm = p.match(/^\/api\/items\/(\d+)\/photo$/))) {
    const id = +mm[1];
    const it = db.prepare('SELECT photo FROM items WHERE id = ?').get(id);
    if (!it) return send(res, 404, { error: 'Produkt nicht gefunden' });
    const dropOld = () => { if (it.photo) fs.rmSync(path.join(PHOTOS, it.photo), { force: true }); };
    if (m === 'POST') {
      const buf = await readBody(req);
      const ext = (req.headers['content-type'] || '').includes('png') ? 'png' : (req.headers['content-type'] || '').includes('webp') ? 'webp' : 'jpg';
      const file = `${id}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(PHOTOS, file), buf);
      dropOld(); db.prepare('UPDATE items SET photo = ? WHERE id = ?').run(file, id);
      changed(); return send(res, 200, { photo: file });
    }
    if (m === 'PUT') { // Bild-Adresse aus dem Internet (Drag & Drop im Browser): die NAS lädt es selbst
      const { url: src } = await readJson(req);
      if (!/^https?:\/\//i.test(String(src || ''))) return send(res, 400, { error: 'Keine gültige Bildadresse' });
      let r;
      try { r = await fetch(src, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 ShopGrid' } }); }
      catch { return send(res, 502, { error: 'Bild konnte nicht geladen werden' }); }
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) return send(res, 415, { error: 'Unter dieser Adresse liegt kein Bild' });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 8e6) return send(res, 413, { error: 'Bild ist zu groß' });
      const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('svg') ? 'svg' : type.includes('gif') ? 'gif' : 'jpg';
      const file = `${id}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(PHOTOS, file), buf);
      dropOld(); db.prepare('UPDATE items SET photo = ? WHERE id = ?').run(file, id);
      changed(); return send(res, 200, { photo: file });
    }
    if (m === 'DELETE') {
      dropOld(); db.prepare('UPDATE items SET photo = NULL WHERE id = ?').run(id);
      changed(); return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/list' && m === 'POST') {
    const { item_id, spec, user_id } = await readJson(req);
    if (!db.prepare('SELECT id FROM items WHERE id = ?').get(+item_id)) return send(res, 404, { error: 'Produkt nicht gefunden' });
    addToList(+item_id, spec, user_id);
    changed(user_id); return send(res, 200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/list\/(\d+)$/))) {
    const id = +mm[1];
    if (m === 'PATCH') {
      const { spec } = await readJson(req);
      db.prepare('UPDATE list SET spec = ? WHERE item_id = ?').run(spec ? String(spec).slice(0, 80) : null, id);
      changed(); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') { // abhaken = gekauft
      const uid = +(url.searchParams.get('user') || 0) || null;
      const row = db.prepare('SELECT * FROM list WHERE item_id = ?').get(id);
      if (row) {
        db.prepare('DELETE FROM list WHERE item_id = ?').run(id);
        db.prepare('INSERT INTO recent (item_id, bought_by, bought_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(item_id) DO UPDATE SET bought_by = excluded.bought_by, bought_at = CURRENT_TIMESTAMP').run(id, uid);
      }
      changed(uid); return send(res, 200, { ok: true, undo: row || null });
    }
  }

  if (p === '/api/health') return send(res, 200, { ok: true, version });
  return send(res, 404, { error: 'Unbekannt' });
}

// ---------- Statische Dateien ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveFile(res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname.startsWith('/photos/')) {
      const f = path.join(PHOTOS, path.basename(url.pathname));
      return serveFile(res, f, 'public, max-age=31536000, immutable');
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';
    const f = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
    if (!f.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    serveFile(res, f, rel === '/sw.js' || rel === '/index.html' ? 'no-cache' : 'no-cache');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: String(e.message || e) });
  }
});
server.listen(PORT, () => console.log(`ShopGrid (${BUILD}) läuft auf Port ${PORT}`));
updater.start();
