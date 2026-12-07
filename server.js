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
const RECIPES = require('./lib/recipes');
const BUILD = updater.current().slice(0, 7) || 'lokal';

const PORT = Number(process.env.PORT || 8090);
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PHOTOS = path.join(DATA, 'photos');
const PUBLIC = path.join(__dirname, 'public');
const ICONDIR = path.join(DATA, 'icons'); // eigene Icons (bleiben bei Updates erhalten)
fs.mkdirSync(PHOTOS, { recursive: true });
fs.mkdirSync(ICONDIR, { recursive: true });
const customIcons = () => { try { return fs.readdirSync(ICONDIR).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)); } catch { return []; } };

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
  try { db.exec('ALTER TABLE users ADD COLUMN pin TEXT'); } catch {}
  // Rezepte (v1.0)
  for (const col of ['tags TEXT', 'minutes INTEGER', 'mc INTEGER DEFAULT 0', 'updated_at TEXT', 'photo_auto TEXT'])
    try { db.exec('ALTER TABLE recipes ADD COLUMN ' + col); } catch {}
  for (const col of ['name TEXT', 'note TEXT', 'sort INTEGER DEFAULT 0'])
    try { db.exec('ALTER TABLE recipe_ingredients ADD COLUMN ' + col); } catch {}
  db.exec(`
  CREATE TABLE IF NOT EXISTS recipe_favs (
    recipe_id INTEGER REFERENCES recipes(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (recipe_id, user_id));
  CREATE TABLE IF NOT EXISTS plan (
    id INTEGER PRIMARY KEY, recipe_id INTEGER REFERENCES recipes(id) ON DELETE CASCADE, day TEXT, servings INTEGER,
    created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, cooked_at TEXT);
  -- Zutaten aus Rezepten auf der Einkaufsliste (gelb), getrennt von der normalen Liste
  CREATE TABLE IF NOT EXISTS recipe_list (
    id INTEGER PRIMARY KEY, plan_id INTEGER REFERENCES plan(id) ON DELETE CASCADE, recipe_id INTEGER,
    item_id INTEGER REFERENCES items(id) ON DELETE CASCADE, amount REAL, unit TEXT, added_by INTEGER, added_at TEXT DEFAULT CURRENT_TIMESTAMP);
  -- "Hab ich immer": kommt bei keinem Rezept auf die Liste
  CREATE TABLE IF NOT EXISTS pantry (item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE);
  `);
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

// v1.0: übliche Packungsgrößen für Produkte ohne eigene Angabe, Grundvorrat, dezente Personenfarben
if (!db.prepare("SELECT value FROM meta WHERE key='recipes_v1'").get()) {
  for (const [name, pack] of Object.entries(RECIPES.DEFAULT_PACKS)) db.prepare('UPDATE items SET pack_size = ? WHERE name = ? AND (pack_size IS NULL OR pack_size = \'\')').run(pack, name);
  for (const name of ['Salz', 'Pfeffer']) { const it = db.prepare('SELECT id FROM items WHERE name = ?').get(name); if (it) db.prepare('INSERT OR IGNORE INTO pantry (item_id) VALUES (?)').run(it.id); }
  const MUTED = { '#e4572e': '#8a6e66', '#2c6fbb': '#5e7080', '#3f8f6b': '#62786a', '#7b4fa3': '#76697f', '#e08a1e': '#83765c', '#c2417a': '#7f6470' };
  for (const [a, b] of Object.entries(MUTED)) db.prepare('UPDATE users SET color = ? WHERE lower(color) = ?').run(b, a);
  db.prepare("INSERT INTO meta (key, value) VALUES ('recipes_v1', '1')").run();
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
    icons: [...new Set([...ICONS.LN, ...customIcons()])].sort().map(n => 'ln:' + n).concat(ICONS.ALL.map(n => 'fa:' + n)),
    users: db.prepare('SELECT id, name, color, photo, (pin IS NOT NULL) AS has_pin FROM users ORDER BY id').all().map(u => ({ ...u, has_pin: !!u.has_pin })),
    items: db.prepare('SELECT id, name, category, icon, photo, pack_size FROM items ORDER BY name COLLATE NOCASE').all(),
    list: db.prepare('SELECT item_id, spec, added_by, added_at FROM list ORDER BY added_at').all(),
    recent: db.prepare('SELECT item_id, bought_by, bought_at FROM recent ORDER BY bought_at DESC LIMIT 24').all(),
    shops: db.prepare('SELECT id, name, active, logo FROM shops ORDER BY sort').all(),
    recipes: recipeSummaries(),
    plan: db.prepare("SELECT id, recipe_id, day, servings, created_by, created_at, cooked_at FROM plan WHERE cooked_at IS NULL OR cooked_at > datetime('now', '-120 days') ORDER BY id").all(),
    rlist: db.prepare('SELECT id, plan_id, recipe_id, item_id, amount, unit, added_by, added_at FROM recipe_list ORDER BY id').all(),
    pantry: db.prepare('SELECT item_id FROM pantry').all().map(r => r.item_id),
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

// ---------- Rezepte ----------
const jsonArr = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
// Person auf einem Gerät: optionaler 4-stelliger PIN. Wer ihn kennt, bekommt einen Geräteschlüssel (tok).
// Ändert sich der PIN, werden alte Schlüssel ungültig.
function userSecret() {
  let v = db.prepare("SELECT value FROM meta WHERE key='user_secret'").get()?.value;
  if (!v) { v = crypto.randomBytes(24).toString('hex'); db.prepare("INSERT INTO meta (key, value) VALUES ('user_secret', ?)").run(v); }
  return v;
}
const pinHash = (pin, salt = crypto.randomBytes(8).toString('hex')) => salt + ':' + crypto.createHash('sha256').update(salt + ':' + pin).digest('hex');
const pinOk = (stored, pin) => { if (!stored) return true; const salt = stored.split(':')[0]; const a = Buffer.from(pinHash(String(pin || ''), salt)), b = Buffer.from(stored); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const userTok = u => crypto.createHmac('sha256', userSecret()).update(u.id + ':' + (u.pin || '')).digest('hex').slice(0, 32);
// darf dieses Gerät für Person uid handeln? (nur nötig, wenn die Person einen PIN hat)
function userAllowed(uid, tok) {
  const u = db.prepare('SELECT id, pin FROM users WHERE id = ?').get(+uid);
  if (!u) return false;
  return !u.pin || tok === userTok(u);
}
const pinTries = new Map();

function recipeSummaries() {
  const favs = db.prepare('SELECT recipe_id, user_id FROM recipe_favs').all();
  return db.prepare('SELECT id, title, photo, minutes, tags, mc, servings, source_url, created_by, created_at, updated_at FROM recipes ORDER BY title COLLATE NOCASE').all()
    .map(r => ({ ...r, tags: jsonArr(r.tags), favs: favs.filter(f => f.recipe_id === r.id).map(f => f.user_id) }));
}
function recipeFull(id) {
  const r = db.prepare('SELECT * FROM recipes WHERE id = ?').get(id);
  if (!r) return null;
  return { id: r.id, title: r.title, photo: r.photo, minutes: r.minutes, tags: jsonArr(r.tags), mc: r.mc, servings: r.servings || 4,
    source_url: r.source_url, created_by: r.created_by, steps: jsonArr(r.steps_json), mc_steps: jsonArr(r.mc_steps_json),
    favs: db.prepare('SELECT user_id FROM recipe_favs WHERE recipe_id = ?').all().map(f => f.user_id),
    ingredients: db.prepare('SELECT id, item_id, text, name, note, amount, unit FROM recipe_ingredients WHERE recipe_id = ? ORDER BY sort, id').all(id) };
}
const itemsLite = () => db.prepare('SELECT id, name FROM items').all();
// Rezept speichern (neu oder ändern); Zutaten als Zeilen-Text oder als fertige Liste
async function saveRecipe(id, b, userId) {
  const lines = Array.isArray(b.ingredients) ? b.ingredients : String(b.ingredients_text || '').split(/\r?\n/);
  const ings = lines.map(x => typeof x === 'string' ? RECIPES.parseIngredient(x) : x).filter(i => i && (i.name || i.text));
  const steps = (Array.isArray(b.steps) ? b.steps : String(b.steps || '').split(/\r?\n/)).map(s => String(s).trim()).filter(Boolean).slice(0, 80);
  const mcSteps = (Array.isArray(b.mc_steps) ? b.mc_steps : String(b.mc_steps || '').split(/\r?\n/)).map(s => String(s).trim()).filter(Boolean).slice(0, 80);
  const tags = (Array.isArray(b.tags) ? b.tags : []).map(String).slice(0, 8);
  const vals = [String(b.title || 'Rezept').trim().slice(0, 120), Math.max(1, Math.min(50, +b.servings || 4)), b.source_url || null, JSON.stringify(steps), JSON.stringify(mcSteps),
    JSON.stringify(tags), +b.minutes || null, (b.mc || mcSteps.length) ? 1 : 0];
  if (id) db.prepare('UPDATE recipes SET title = ?, servings = ?, source_url = COALESCE(?, source_url), steps_json = ?, mc_steps_json = ?, tags = ?, minutes = ?, mc = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(...vals, id);
  else id = Number(db.prepare('INSERT INTO recipes (title, servings, source_url, steps_json, mc_steps_json, tags, minutes, mc, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...vals, userId || null).lastInsertRowid);
  db.prepare('DELETE FROM recipe_ingredients WHERE recipe_id = ?').run(id);
  const items = itemsLite();
  ings.forEach((i, n) => {
    const it = i.item_id && items.find(x => x.id === +i.item_id) || RECIPES.matchItem(i.name, items, i.unit);
    db.prepare('INSERT INTO recipe_ingredients (recipe_id, item_id, text, name, note, amount, unit, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, it ? it.id : null, String(i.text || i.name).slice(0, 160), String(i.name || i.text).slice(0, 80), i.note || null, i.amount ?? null, i.unit || null, n);
  });
  if (Array.isArray(b.favs)) {
    db.prepare('DELETE FROM recipe_favs WHERE recipe_id = ?').run(id);
    for (const u of b.favs) if (db.prepare('SELECT id FROM users WHERE id = ?').get(+u)) db.prepare('INSERT OR IGNORE INTO recipe_favs (recipe_id, user_id) VALUES (?, ?)').run(id, +u);
  }
  if (b.photo_url && /^https?:\/\//i.test(b.photo_url)) await recipePhotoFromUrl(id, b.photo_url);
  if (!db.prepare('SELECT photo FROM recipes WHERE id = ?').get(id)?.photo) setTimeout(autoPhotos, 1000); // ohne Bild → passendes Foto suchen
  return id;
}
async function recipePhotoFromUrl(id, url) {
  try {
    const wm = /(^|\.)wikimedia\.org\//.test(new URL(url).host + '/');
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': wm ? RECIPES.WM_UA['User-Agent'] : 'Mozilla/5.0 ShopGrid' } });
    if (!r.ok) photoLog(`Download ${r.status}: ${url.slice(0, 120)}`);
    const type = r.headers.get('content-type') || '';
    if (r.ok && type.startsWith('image/')) {
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 8e6) { const old = db.prepare('SELECT photo FROM recipes WHERE id = ?').get(id)?.photo; const f = saveImage(buf, type, 'r' + id); db.prepare('UPDATE recipes SET photo = ? WHERE id = ?').run(f, id); rmImage(old); return true; }
    }
  } catch {}
  return false;
}
// Rezepte ohne Bild: automatisch ein passendes freies Foto suchen (einmal pro Tag je Rezept, nicht wenn das Bild bewusst gelöscht wurde)
let autoPhotoBusy = false;
const photoLogs = [];
const photoLog = m => { console.log('[rezepte] ' + m); photoLogs.push(new Date().toISOString().slice(0, 19) + ' ' + m); if (photoLogs.length > 80) photoLogs.shift(); };
async function autoPhotos() {
  if (autoPhotoBusy) return; autoPhotoBusy = true;
  try {
    const todo = db.prepare("SELECT id, title FROM recipes WHERE photo IS NULL AND COALESCE(photo_auto, '') <> 'aus' AND (photo_auto IS NULL OR photo_auto < datetime('now', '-1 day'))").all();
    let any = false;
    for (const r of todo) {
      db.prepare("UPDATE recipes SET photo_auto = datetime('now') WHERE id = ?").run(r.id);
      let url = null;
      try { url = await RECIPES.findPhoto(r.title, photoLog); }
      catch (e) {
        photoLog('Fehler: ' + e.message);
        if (e.rate) { db.prepare('UPDATE recipes SET photo_auto = NULL WHERE id = ?').run(r.id); setTimeout(autoPhotos, 10 * 60 * 1000); break; }
      }
      await new Promise(res => setTimeout(res, 1500));
      if (url && await recipePhotoFromUrl(r.id, url)) { db.prepare("UPDATE recipes SET photo_auto = 'gefunden' WHERE id = ?").run(r.id); any = true; changed(); }
      else photoLog(`kein passendes Bild für „${r.title}“`);
    }
    if (any) changed();
  } finally { autoPhotoBusy = false; }
}
// v2 der Fotosuche: automatisch gefundene Bilder der ersten Suche nochmal sauber suchen (eigene Fotos bleiben)
if (!db.prepare("SELECT value FROM meta WHERE key='autophoto_v2'").get()) {
  for (const r of db.prepare("SELECT id, photo FROM recipes WHERE photo_auto = 'gefunden'").all()) { rmImage(r.photo); db.prepare('UPDATE recipes SET photo = NULL, photo_auto = NULL WHERE id = ?').run(r.id); }
  db.prepare("INSERT INTO meta (key, value) VALUES ('autophoto_v2', '1')").run();
}
setTimeout(autoPhotos, 20000); setInterval(autoPhotos, 6 * 3600 * 1000);
// Zutaten eines Rezepts auf die Liste (gelb); "hab ich immer" und Wasser bleiben weg
function addRecipeToList(planId, recipeId, servings, userId) {
  const r = recipeFull(recipeId); if (!r) return [];
  const k = (servings || r.servings) / (r.servings || 4);
  const pantry = new Set(db.prepare('SELECT item_id FROM pantry').all().map(x => x.item_id));
  const ids = [];
  for (const i of r.ingredients) {
    if (RECIPES.ALWAYS.test(String(i.name || '').trim())) continue;
    let itemId = i.item_id;
    if (!itemId) {
      const it = findOrCreateItem(RECIPES.cleanName(i.name)); if (!it) continue;
      itemId = it.id; db.prepare('UPDATE recipe_ingredients SET item_id = ? WHERE id = ?').run(itemId, i.id);
    }
    if (pantry.has(itemId)) continue;
    db.prepare('INSERT INTO recipe_list (plan_id, recipe_id, item_id, amount, unit, added_by) VALUES (?, ?, ?, ?, ?, ?)')
      .run(planId, recipeId, itemId, i.amount != null ? Math.round(i.amount * k * 1000) / 1000 : null, i.unit || null, userId || null);
    ids.push(itemId);
  }
  return ids;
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
  if ((mm = p.match(/^\/api\/users\/(\d+)\/(unlock|pin)$/)) && m === 'POST') {
    const u = db.prepare('SELECT id, pin FROM users WHERE id = ?').get(+mm[1]);
    if (!u) return send(res, 404, { error: 'Person nicht gefunden' });
    const b = await readJson(req);
    const t = pinTries.get(u.id) || { n: 0, until: 0 };
    if (u.pin && t.until > Date.now()) return send(res, 429, { error: 'Zu viele Versuche – bitte kurz warten' });
    const given = mm[2] === 'unlock' ? b.pin : b.old;
    if (u.pin && !pinOk(u.pin, given)) {
      t.n++; if (t.n >= 5) { t.until = Date.now() + 60000; t.n = 0; } pinTries.set(u.id, t);
      return send(res, 403, { error: 'PIN stimmt nicht' });
    }
    pinTries.delete(u.id);
    if (mm[2] === 'pin') {
      const pin = String(b.pin || '');
      if (pin && !/^\d{4}$/.test(pin)) return send(res, 400, { error: 'PIN muss 4 Ziffern haben' });
      db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(pin ? pinHash(pin) : null, u.id);
      changed();
    }
    return send(res, 200, { tok: userTok(db.prepare('SELECT id, pin FROM users WHERE id = ?').get(u.id)) });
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
      db.prepare('UPDATE recipe_ingredients SET item_id = NULL WHERE item_id = ?').run(id);
      db.prepare('DELETE FROM items WHERE id = ?').run(id);
      changed(); return send(res, 200, { ok: true });
    }
  }
  // Eigenes Icon ablegen: PUT /api/icons/<name> mit dem SVG-Text; danach beim Produkt icon = "ln:<name>"
  if ((mm = p.match(/^\/api\/icons\/([a-z0-9-]{1,40})$/))) {
    const file = path.join(ICONDIR, mm[1] + '.svg');
    if (m === 'PUT' || m === 'POST') {
      let svg; try { svg = (await readBody(req, 2e5)).toString('utf8').trim(); } catch (e) { return send(res, 413, { error: e.message }); }
      if (!/^<svg[\s>]/i.test(svg) || /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(svg)) return send(res, 400, { error: 'Kein gültiges SVG' });
      fs.writeFileSync(file, svg + '\n'); changed(); return send(res, 200, { icon: 'ln:' + mm[1] });
    }
    if (m === 'DELETE') { fs.rmSync(file, { force: true }); changed(); return send(res, 200, { ok: true }); }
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

  // ---------- Rezepte ----------
  if (p === '/api/recipes/import' && m === 'POST') {
    const { url: link } = await readJson(req);
    try { const d = await RECIPES.importUrl(String(link || '').trim()); const items = itemsLite();
      d.ingredients = d.ingredients.map(i => { const it = RECIPES.matchItem(i.name, items, i.unit); return { ...i, item_id: it ? it.id : null, item: it ? it.name : null }; });
      return send(res, 200, d); }
    catch (e) { return send(res, e.code || 500, { error: e.message }); }
  }
  if (p === '/api/recipes' && m === 'POST') {
    const b = await readJson(req);
    if (!String(b.title || '').trim()) return send(res, 400, { error: 'Titel fehlt' });
    // Favorit nur für sich selbst setzen
    b.favs = Array.isArray(b.favs) && userAllowed(b.user_id, b.tok) ? b.favs.filter(u => +u === +b.user_id) : [];
    const id = await saveRecipe(null, b, b.user_id);
    changed(b.user_id); return send(res, 200, recipeFull(id));
  }
  if ((mm = p.match(/^\/api\/recipes\/(\d+)$/))) {
    const id = +mm[1];
    if (!db.prepare('SELECT id FROM recipes WHERE id = ?').get(id)) return send(res, 404, { error: 'Rezept nicht gefunden' });
    if (m === 'GET') return send(res, 200, recipeFull(id));
    if (m === 'PUT') { const b = await readJson(req); delete b.favs; await saveRecipe(id, b, b.user_id); changed(b.user_id); return send(res, 200, recipeFull(id)); }
    if (m === 'DELETE') {
      rmImage(db.prepare('SELECT photo FROM recipes WHERE id = ?').get(id)?.photo);
      db.prepare('DELETE FROM recipe_list WHERE recipe_id = ?').run(id);
      db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
      changed(); return send(res, 200, { ok: true });
    }
  }
  if ((mm = p.match(/^\/api\/recipes\/(\d+)\/photo$/))) {
    const id = +mm[1], r = db.prepare('SELECT photo FROM recipes WHERE id = ?').get(id);
    if (!r) return send(res, 404, { error: 'Rezept nicht gefunden' });
    if (m === 'DELETE') { rmImage(r.photo); db.prepare("UPDATE recipes SET photo = NULL, photo_auto = 'aus' WHERE id = ?").run(id); }
    else { let file; try { file = await imageFromRequest(req, 'r' + id); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
      rmImage(r.photo); db.prepare('UPDATE recipes SET photo = ? WHERE id = ?').run(file, id); }
    changed(); return send(res, 200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/recipes\/(\d+)\/fav$/)) && m === 'PUT') {
    const { user_id, on, tok } = await readJson(req);
    if (!db.prepare('SELECT id FROM users WHERE id = ?').get(+user_id)) return send(res, 400, { error: 'Person fehlt' });
    if (!userAllowed(user_id, tok)) return send(res, 403, { error: 'Bitte zuerst mit deinem PIN anmelden', pin: true });
    if (on) db.prepare('INSERT OR IGNORE INTO recipe_favs (recipe_id, user_id) VALUES (?, ?)').run(+mm[1], +user_id);
    else db.prepare('DELETE FROM recipe_favs WHERE recipe_id = ? AND user_id = ?').run(+mm[1], +user_id);
    changed(+user_id); return send(res, 200, { ok: true });
  }
  // Plan: Rezept vormerken (mit/ohne Datum), Zutaten auf die Liste, gekocht
  if (p === '/api/plan' && m === 'POST') {
    const b = await readJson(req);
    if (!db.prepare('SELECT id FROM recipes WHERE id = ?').get(+b.recipe_id)) return send(res, 404, { error: 'Rezept nicht gefunden' });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : null;
    const pid = Number(db.prepare('INSERT INTO plan (recipe_id, day, servings, created_by, cooked_at) VALUES (?, ?, ?, ?, ?)')
      .run(+b.recipe_id, day, +b.servings || null, b.user_id || null, b.cooked ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null).lastInsertRowid);
    let ids = [];
    if (b.list) { ids = addRecipeToList(pid, +b.recipe_id, +b.servings, b.user_id); autoPrices(ids); }
    changed(b.user_id); return send(res, 200, { id: pid, items: ids.length });
  }
  if ((mm = p.match(/^\/api\/plan\/(\d+)$/))) {
    const id = +mm[1];
    if (m === 'PATCH') {
      const b = await readJson(req);
      if (b.day !== undefined) db.prepare('UPDATE plan SET day = ? WHERE id = ?').run(/^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : null, id);
      if (b.cooked) { db.prepare("UPDATE plan SET cooked_at = datetime('now') WHERE id = ?").run(id); db.prepare('DELETE FROM recipe_list WHERE plan_id = ?').run(id); }
      changed(); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') { db.prepare('DELETE FROM recipe_list WHERE plan_id = ?').run(id); db.prepare('DELETE FROM plan WHERE id = ?').run(id); changed(); return send(res, 200, { ok: true }); }
  }
  // gelbe Einträge abhaken (alle Rezepte dieses Produkts) bzw. einzeln entfernen
  if ((mm = p.match(/^\/api\/rlist\/item\/(\d+)$/)) && m === 'DELETE') {
    const id = +mm[1], uid = +(url.searchParams.get('user') || 0) || null;
    const rows = db.prepare('SELECT * FROM recipe_list WHERE item_id = ?').all(id);
    db.prepare('DELETE FROM recipe_list WHERE item_id = ?').run(id);
    if (rows.length) db.prepare('INSERT INTO recent (item_id, bought_by, bought_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(item_id) DO UPDATE SET bought_by = excluded.bought_by, bought_at = CURRENT_TIMESTAMP').run(id, uid);
    changed(uid); return send(res, 200, { ok: true, rows });
  }
  if ((mm = p.match(/^\/api\/rlist\/(\d+)$/)) && m === 'DELETE') { db.prepare('DELETE FROM recipe_list WHERE id = ?').run(+mm[1]); changed(); return send(res, 200, { ok: true }); }
  if (p === '/api/rlist/restore' && m === 'POST') {
    const { rows } = await readJson(req);
    for (const r of Array.isArray(rows) ? rows.slice(0, 200) : []) {
      if (!db.prepare('SELECT id FROM items WHERE id = ?').get(+r.item_id)) continue;
      const planOk = r.plan_id && db.prepare('SELECT id FROM plan WHERE id = ?').get(+r.plan_id);
      db.prepare('INSERT INTO recipe_list (plan_id, recipe_id, item_id, amount, unit, added_by) VALUES (?, ?, ?, ?, ?, ?)').run(planOk ? +r.plan_id : null, r.recipe_id || null, +r.item_id, r.amount ?? null, r.unit || null, r.added_by || null);
    }
    changed(); return send(res, 200, { ok: true });
  }
  if (p === '/api/pantry' && m === 'PUT') {
    const b = await readJson(req);
    let id = +b.item_id || null;
    if (!id && b.name) { const it = findOrCreateItem(RECIPES.cleanName(b.name)); id = it && it.id; }
    if (!id || !db.prepare('SELECT id FROM items WHERE id = ?').get(id)) return send(res, 400, { error: 'Produkt fehlt' });
    if (b.on) { db.prepare('INSERT OR IGNORE INTO pantry (item_id) VALUES (?)').run(id); db.prepare('DELETE FROM recipe_list WHERE item_id = ?').run(id); }
    else db.prepare('DELETE FROM pantry WHERE item_id = ?').run(id);
    changed(); return send(res, 200, { ok: true, item_id: id });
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

  if (p === '/api/recipes/autophoto' && m === 'GET') return send(res, 200, photoLogs);
  if (p === '/api/recipes/autophoto' && m === 'POST') { db.prepare("UPDATE recipes SET photo_auto = NULL WHERE photo IS NULL AND COALESCE(photo_auto, '') <> 'aus'").run(); autoPhotos(); return send(res, 200, { ok: true }); }
  if (p === '/api/update' && m === 'GET') return send(res, 200, updater.status());
  if (p === '/api/update' && m === 'PUT') {
    const { token } = await readJson(req);
    try { updater.setToken(token); } catch (e) { return send(res, 400, { error: e.message }); }
    await Promise.race([updater.checkNow().catch(e => console.log('[update]', e.message)), new Promise(r => setTimeout(r, 8000))]);
    return send(res, 200, updater.status());
  }
  if (p === '/api/health') { res.setHeader('Access-Control-Allow-Origin', '*'); return send(res, 200, { ok: true, version, build: BUILD, update: updater.status() }); }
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
    if (url.pathname.startsWith('/icons/ln/')) { // eigene Icons aus data/icons haben Vorrang
      const own = path.join(ICONDIR, path.basename(decodeURIComponent(url.pathname)));
      if (fs.existsSync(own)) return serveFile(res, own, 'no-cache');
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
