// ShopGrid – Server (ohne externe Abhängigkeiten, Node 22+)
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { parseSpoken } = require('./lib/parse');
const { SEED, CATEGORIES } = require('./lib/seed');
const CUTOUT = require('./lib/cutout');
const ICONS = require('./lib/icons');
const updater = require('./lib/updater');
const PRICES = require('./lib/prices');
const ALEXA = require('./lib/alexa');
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
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, logo TEXT, sort INTEGER DEFAULT 0);
-- Preis, Produktname und Packungsfoto je Produkt und Supermarkt
CREATE TABLE IF NOT EXISTS prices (
  item_id INTEGER REFERENCES items(id) ON DELETE CASCADE, shop TEXT REFERENCES shops(id),
  price REAL, product TEXT, photo TEXT, promo_price REAL, promo_until TEXT, source TEXT DEFAULT 'manuell',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (item_id, shop));
`);
{
  const ins = db.prepare('INSERT OR IGNORE INTO shops (id, name, active, sort) VALUES (?, ?, ?, ?)');
  [['hofer', 'Hofer', 1], ['lidl', 'Lidl', 1], ['spar', 'Spar', 1], ['penny', 'Penny', 1], ['billa', 'Billa', 1], ['billa-plus', 'Billa Plus', 1]].forEach(([id, n, a], i) => ins.run(id, n, a, i));
  if (!db.prepare("SELECT value FROM meta WHERE key='shops_v2'").get()) {
    db.prepare("UPDATE shops SET active = 1 WHERE id = 'billa'").run();
    db.prepare("INSERT INTO meta (key, value) VALUES ('shops_v2', '1')").run();
  }
  try { db.exec('ALTER TABLE prices ADD COLUMN url TEXT'); } catch {}
  try { db.exec('ALTER TABLE prices ADD COLUMN photo_src TEXT'); } catch {}
  try { db.exec('ALTER TABLE users ADD COLUMN photo TEXT'); } catch {}
}
db.exec('PRAGMA foreign_keys = ON');

if (!db.prepare("SELECT value FROM meta WHERE key='seeded'").get()) {
  const ins = db.prepare('INSERT OR IGNORE INTO items (name, category, icon) VALUES (?, ?, ?)');
  for (const [cat, list] of Object.entries(SEED)) for (const [name] of list) ins.run(name, cat, ICONS.guess(name).icon);
  db.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
}

// Neue Produkte aus dem Startsortiment nachtragen (z. B. Baby), vorhandene bleiben unverändert
if (!db.prepare("SELECT value FROM meta WHERE key='seed_v2'").get()) {
  const ins = db.prepare('INSERT OR IGNORE INTO items (name, category, icon) VALUES (?, ?, ?)');
  for (const [name] of SEED['Baby'] || []) ins.run(name, 'Baby', ICONS.guess(name).icon);
  db.prepare("INSERT INTO meta (key, value) VALUES ('seed_v2', '1')").run();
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

// Strich-Icons (Bring-Stil): vorhandene Produkte umstellen – auch später hinzugekommene Icons
{
  const done = db.prepare("SELECT value FROM meta WHERE key='icons_ln'").get()?.value || '';
  const sig = ICONS.LN.join(',');
  if (done !== sig) {
    for (const it of db.prepare("SELECT id, name, icon FROM items").all()) {
      const ln = ICONS.lnFor(it.name);
      if (ln && it.icon !== ln && !String(it.icon).startsWith('ln:')) db.prepare('UPDATE items SET icon = ? WHERE id = ?').run(ln, it.id);
    }
    db.prepare("INSERT INTO meta (key, value) VALUES ('icons_ln', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(sig);
  }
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

function catOrder() {
  let saved = [];
  try { saved = JSON.parse(db.prepare("SELECT value FROM meta WHERE key='cat_order'").get()?.value || '[]'); } catch {}
  const all = [...new Set([...CATEGORIES, ...db.prepare('SELECT DISTINCT category FROM items').all().map(r => r.category).filter(Boolean)])];
  return [...saved.filter(c => all.includes(c)), ...all.filter(c => !saved.includes(c))];
}
function state() {
  return {
    version,
    build: BUILD,
    categories: catOrder(),
    cutout: { state: CUTOUT.status.state, queue: CUTOUT.status.queue, done: CUTOUT.status.done },
    icons: [...ICONS.LN.map(n => 'ln:' + n), ...ICONS.ALL.map(n => 'fa:' + n)],
    users: db.prepare('SELECT id, name, color, photo FROM users ORDER BY id').all(),
    items: db.prepare('SELECT id, name, category, icon, photo, pack_size FROM items ORDER BY name COLLATE NOCASE').all(),
    list: db.prepare('SELECT item_id, spec, added_by, added_at FROM list ORDER BY added_at').all(),
    recent: db.prepare('SELECT item_id, bought_by, bought_at FROM recent ORDER BY bought_at DESC LIMIT 24').all(),
    shops: db.prepare('SELECT id, name, active, logo FROM shops ORDER BY sort').all(),
    prices: db.prepare('SELECT item_id, shop, price, product, photo, promo_price, promo_until, source, url FROM prices').all(),
    alexa: (({ state, message, login_url, last_sync, last_items, error }) => ({ state, message, login_url, last_sync, last_items, error }))(ALEXA.status()),
    price_status: (({ loaded_at, date, counts, error, loading }) => ({ loaded_at, date, counts, error, loading }))(PRICES.status()),
  };
}

// Bundesdeutsch -> österreichisch (Alexa schreibt oft "Tomaten" statt "Paradeiser")
const SYN = { tomate: 'Paradeiser', tomaten: 'Paradeiser', kartoffel: 'Erdäpfel', kartoffeln: 'Erdäpfel', sahne: 'Schlagobers',
  schlagsahne: 'Schlagobers', quark: 'Topfen', blumenkohl: 'Karfiol', hackfleisch: 'Faschiertes', aprikose: 'Marillen',
  aprikosen: 'Marillen', 'brötchen': 'Semmeln', semmel: 'Semmeln', hefe: 'Germ', 'würstchen': 'Würstel', 'saure sahne': 'Sauerrahm',
  'hähnchenbrust': 'Hühnerbrust', rot: 'Brot', brod: 'Brot', 'kabanossi': 'Cabanossi', klopapier: 'Klopapier', toilettenpapier: 'Klopapier', 'pommes frites': 'Pommes' };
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

// ---------- Bilder ----------
const extOf = t => (t = String(t || '')).includes('png') ? 'png' : t.includes('webp') ? 'webp' : t.includes('svg') ? 'svg' : t.includes('gif') ? 'gif' : 'jpg';
function saveImage(buf, type, prefix) {
  const file = `${prefix}-${crypto.randomBytes(4).toString('hex')}.${extOf(type)}`;
  fs.writeFileSync(path.join(PHOTOS, file), buf);
  return file;
}
const rmImage = f => { if (f) fs.rmSync(path.join(PHOTOS, path.basename(f)), { force: true }); };
// Bild aus dem Request holen: Datei-Upload (POST) oder Bildadresse aus dem Internet (PUT {url})
async function imageFromRequest(req, prefix) {
  if (req.method === 'POST') return saveImage(await readBody(req), req.headers['content-type'], prefix);
  const { url: src } = await readJson(req);
  if (!/^https?:\/\//i.test(String(src || ''))) throw Object.assign(new Error('Keine gültige Bildadresse'), { code: 400 });
  let r;
  try { r = await fetch(src, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 ShopGrid' } }); }
  catch { throw Object.assign(new Error('Bild konnte nicht geladen werden'), { code: 502 }); }
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) throw Object.assign(new Error('Unter dieser Adresse liegt kein Bild'), { code: 415 });
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 8e6) throw Object.assign(new Error('Bild ist zu groß'), { code: 413 });
  return saveImage(buf, type, prefix);
}

// Automatische Preise für alles auf der Liste (eigene Eingaben haben Vorrang)
function autoPrices(itemIds) {
  if (!PRICES.hasData()) return;
  const ids = itemIds || db.prepare('SELECT item_id FROM list').all().map(r => r.item_id);
  const shops = db.prepare('SELECT id FROM shops WHERE active = 1').all().map(r => r.id);
  for (const id of ids) {
    const it = db.prepare('SELECT name FROM items WHERE id = ?').get(id); if (!it) continue;
    for (const shop of shops) {
      const row = db.prepare('SELECT source, price FROM prices WHERE item_id = ? AND shop = ?').get(id, shop);
      if (row && row.source === 'manuell' && row.price != null) continue;
      const m = PRICES.match(it.name, shop);
      db.prepare('INSERT OR IGNORE INTO prices (item_id, shop) VALUES (?, ?)').run(id, shop);
      db.prepare("UPDATE prices SET price = ?, product = ?, url = ?, source = 'auto', updated_at = CURRENT_TIMESTAMP WHERE item_id = ? AND shop = ?")
        .run(m ? m.price : null, m ? m.product : null, m ? m.url : null, id, shop);
      if (m && m.url) photoQueue.push({ id, shop, url: m.url });
    }
  }
  runPhotoQueue();
}

// Packungsfotos: die NAS holt das Produktbild von der Seite des Supermarkts (nur für Produkte auf der Liste)
const photoQueue = [];
let photoBusy = false;
async function runPhotoQueue() {
  if (photoBusy) return;
  photoBusy = true;
  let any = false;
  while (photoQueue.length) {
    const { id, shop, url } = photoQueue.shift();
    const row = db.prepare('SELECT photo, photo_src, source FROM prices WHERE item_id = ? AND shop = ?').get(id, shop);
    if (!row || row.source !== 'auto' || (row.photo && row.photo_src === url)) continue;
    if (row.photo && !row.photo_src) continue; // selbst gewähltes Foto nicht ersetzen
    try {
      const page = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 ShopGrid' } });
      if (!page.ok) continue;
      const html = await page.text();
      const mm = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (!mm) continue;
      const img = await fetch(mm[1].replace(/&amp;/g, '&'), { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 ShopGrid' } });
      const type = img.headers.get('content-type') || '';
      if (!img.ok || !type.startsWith('image/')) continue;
      const buf = Buffer.from(await img.arrayBuffer());
      if (buf.length > 4e6) continue;
      const file = saveImage(buf, type, `${id}-${shop}`);
      if (row.photo) rmImage(row.photo);
      db.prepare('UPDATE prices SET photo = ?, photo_src = ? WHERE item_id = ? AND shop = ?').run(file, url, id, shop); queueCutout('prices', file);
      any = true;
    } catch {}
    await new Promise(r => setTimeout(r, 800)); // höflich: nicht zu schnell hintereinander
  }
  photoBusy = false;
  if (any) changed();
}

const clientLog = [];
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
  if (p === '/api/categories/order' && m === 'PUT') {
    const b = await readJson(req);
    if (!Array.isArray(b.order)) return send(res, 400, { error: 'Reihenfolge fehlt' });
    db.prepare("INSERT INTO meta (key, value) VALUES ('cat_order', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(b.order.map(String).slice(0, 100)));
    changed(); return send(res, 200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/users\/(\d+)\/photo$/))) {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(+mm[1]);
    if (!u) return send(res, 404, { error: 'Person nicht gefunden' });
    if (m === 'DELETE') { rmImage(u.photo); db.prepare('UPDATE users SET photo = NULL WHERE id = ?').run(u.id); }
    else {
      let file; try { file = await imageFromRequest(req, `user${u.id}`); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
      rmImage(u.photo); db.prepare('UPDATE users SET photo = ? WHERE id = ?').run(file, u.id);
    }
    changed(); return send(res, 200, { ok: true });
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
    if (added.length) { autoPrices(added.map(a => a.item_id)); changed(user_id); }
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
      if (b.name !== undefined) autoPrices([id]);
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
    if (m === 'POST' || m === 'PUT') {
      let file; try { file = await imageFromRequest(req, String(id)); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
      rmImage(it.photo); db.prepare('UPDATE items SET photo = ? WHERE id = ?').run(file, id);
      queueCutout('items', file);
      changed(); return send(res, 200, { photo: file });
    }
    if (m === 'DELETE') {
      rmImage(it.photo); db.prepare('UPDATE items SET photo = NULL WHERE id = ?').run(id);
      changed(); return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/list' && m === 'POST') {
    const { item_id, spec, user_id } = await readJson(req);
    if (!db.prepare('SELECT id FROM items WHERE id = ?').get(+item_id)) return send(res, 404, { error: 'Produkt nicht gefunden' });
    addToList(+item_id, spec, user_id);
    autoPrices([+item_id]); changed(user_id); return send(res, 200, { ok: true });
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

  // Supermärkte
  if ((mm = p.match(/^\/api\/shops\/([a-z0-9-]+)$/)) && m === 'PATCH') {
    const b = await readJson(req);
    if (b.active !== undefined) { db.prepare('UPDATE shops SET active = ? WHERE id = ?').run(b.active ? 1 : 0, mm[1]); if (b.active) autoPrices(); }
    if (b.name) db.prepare('UPDATE shops SET name = ? WHERE id = ?').run(String(b.name).slice(0, 30), mm[1]);
    changed(); return send(res, 200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/shops\/([a-z0-9-]+)\/logo$/))) {
    const sh = db.prepare('SELECT logo FROM shops WHERE id = ?').get(mm[1]);
    if (!sh) return send(res, 404, { error: 'Supermarkt nicht gefunden' });
    if (m === 'DELETE') { rmImage(sh.logo); db.prepare('UPDATE shops SET logo = NULL WHERE id = ?').run(mm[1]); changed(); return send(res, 200, { ok: true }); }
    let file; try { file = await imageFromRequest(req, 'logo-' + mm[1]); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
    rmImage(sh.logo); db.prepare('UPDATE shops SET logo = ? WHERE id = ?').run(file, mm[1]);
    changed(); return send(res, 200, { logo: file });
  }
  // Preis je Produkt und Supermarkt
  if ((mm = p.match(/^\/api\/prices\/(\d+)\/([a-z0-9-]+)(\/photo)?$/))) {
    const id = +mm[1], shop = mm[2];
    if (!db.prepare('SELECT id FROM items WHERE id = ?').get(id) || !db.prepare('SELECT id FROM shops WHERE id = ?').get(shop)) return send(res, 404, { error: 'Nicht gefunden' });
    db.prepare('INSERT OR IGNORE INTO prices (item_id, shop) VALUES (?, ?)').run(id, shop);
    const row = db.prepare('SELECT * FROM prices WHERE item_id = ? AND shop = ?').get(id, shop);
    if (mm[3]) {
      if (m === 'DELETE') { rmImage(row.photo); db.prepare('UPDATE prices SET photo = NULL WHERE item_id = ? AND shop = ?').run(id, shop); }
      else {
        let file; try { file = await imageFromRequest(req, `${id}-${shop}`); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
        rmImage(row.photo); db.prepare('UPDATE prices SET photo = ?, photo_src = NULL WHERE item_id = ? AND shop = ?').run(file, id, shop);
        queueCutout('prices', file);
      }
      changed(); return send(res, 200, { ok: true });
    }
    if (m === 'PUT') {
      const b = await readJson(req);
      const price = b.price === '' || b.price === null || b.price === undefined ? null : Number(String(b.price).replace(',', '.'));
      if (price !== null && !(price >= 0 && price < 10000)) return send(res, 400, { error: 'Ungültiger Preis' });
      db.prepare("UPDATE prices SET price = ?, product = ?, source = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ? AND shop = ?")
        .run(price, b.product ? String(b.product).slice(0, 80) : null, price == null ? 'auto' : 'manuell', id, shop);
      if (price == null) autoPrices([id]);
      changed(); return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/alexa/reconnect' && m === 'POST') { ALEXA.connect(); setTimeout(changed, 3000); return send(res, 200, { ok: true }); }
  if (p === '/api/alexa/logout' && m === 'POST') { ALEXA.logout(); setTimeout(changed, 3000); return send(res, 200, { ok: true }); }

  // Diagnose: Geräte melden Fehler/Zustand, damit sich Probleme am Handy finden lassen
  if (p === '/api/clientlog' && m === 'POST') {
    const b = await readJson(req).catch(() => ({}));
    clientLog.push({ t: new Date().toISOString(), ip: req.socket.remoteAddress, ua: String(req.headers['user-agent'] || '').slice(0, 160), host: req.headers.host, ...b });
    if (clientLog.length > 200) clientLog.splice(0, clientLog.length - 200);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/nasstatus' && m === 'POST') {
    const chunks = []; for await (const c of req) chunks.push(c);
    nasStatus = new Date().toISOString() + '\n' + Buffer.concat(chunks).toString('utf8').slice(0, 20000);
    try { fs.writeFileSync(path.join(DATA, 'nasstatus.txt'), nasStatus); } catch {}
    return send(res, 200, { ok: true });
  }
  if (p === '/api/nasstatus' && m === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    let t = nasStatus; if (!t) try { t = fs.readFileSync(path.join(DATA, 'nasstatus.txt'), 'utf8'); } catch { t = 'Noch keine Meldung von der NAS.'; }
    return res.end(t);
  }
  if (p === '/api/clientlog' && m === 'GET') return send(res, 200, clientLog.slice(-60));

  if (p === '/api/health') { res.setHeader('Access-Control-Allow-Origin', '*'); return send(res, 200, { ok: true, version }); }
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

let nasStatus = '';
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
PRICES.start(() => { autoPrices(); changed(); });

// KI-Freistellen: neue Fotos sofort, vorhandene Fotos beim Start nachholen
function queueCutout(table, file) {
  CUTOUT.add(file, out => db.prepare(`UPDATE ${table === 'items' ? 'items' : 'prices'} SET photo = ? WHERE photo = ?`).run(out, file).changes > 0);
}
CUTOUT.start(PHOTOS, () => changed());
setTimeout(async () => {
  if (!(await CUTOUT.ping())) return;
  for (const r of db.prepare('SELECT photo FROM items WHERE photo IS NOT NULL').all()) queueCutout('items', r.photo);
  for (const r of db.prepare('SELECT photo FROM prices WHERE photo IS NOT NULL').all()) queueCutout('prices', r.photo);
}, 30000);
// Alexa: gesagte Einträge wie getippte behandeln ("Käse und Eier" -> zwei Produkte)
let alexaState = '';
ALEXA.start(DATA, texts => {
  const known = db.prepare('SELECT name FROM items').all().map(r => r.name);
  const ids = [];
  for (const text of texts) for (const part of parseSpoken(String(text), known)) {
    const it = findOrCreateItem(part.name); if (!it) continue;
    addToList(it.id, part.spec, null); ids.push(it.id);
  }
  if (ids.length) { autoPrices(ids); changed(); }
});
setInterval(() => { const s = ALEXA.status().state; if (s !== alexaState) { alexaState = s; changed(); } }, 3000);
