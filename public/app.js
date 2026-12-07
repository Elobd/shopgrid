// ShopGrid – App
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const THEMES = { Grün: '#6bb5a9', Mint: '#69b0a2', Tanne: '#2f7a64', Ozean: '#2c6fbb', Koralle: '#e4572e', Pflaume: '#7b4fa3', Graphit: '#4a5258' };
const USER_COLORS = ['#8a6e66', '#5e7080', '#62786a', '#76697f', '#83765c', '#7f6470']; // dezente Farben für Personen ohne Foto

// Gespeicherten Zustand prüfen: alte/kaputte Daten aus früheren Versionen dürfen die App nie blockieren
function normState(x) {
  const base = { items: [], list: [], recent: [], users: [], categories: [], shops: [], prices: [], icons: [], recipes: [], plan: [], rlist: [], pantry: [], version: 0 };
  if (!x || typeof x !== 'object') return base;
  for (const k of Object.keys(base)) if (Array.isArray(base[k]) && !Array.isArray(x[k])) x[k] = [];
  return Object.assign(base, x);
}
let S = normState(store.get('sg_state', null));
let prefs = Object.assign({ view: 'icon', layout: 'grid', theme: 'Grün', mode: 'system', tile: 'm', collapsed: {}, priceOn: true }, store.get('sg_prefs', {}));
if (!THEMES[prefs.theme]) prefs.theme = 'Grün';
let me = store.get('sg_user', null);
let outbox = (Array.isArray(store.get('sg_outbox', [])) ? store.get('sg_outbox', []) : []).filter(o => o && typeof o.method === 'string' && typeof o.url === 'string');
let tab = 'list', query = '', loadedBuild = null, pricePanel = false, pshopMenu = false;

// ---------- Diagnose (meldet Fehler an die NAS) ----------
const dlog = (kind, data) => { try { navigator.sendBeacon ? navigator.sendBeacon('/api/clientlog', new Blob([JSON.stringify({ kind, ...data })], { type: 'application/json' }))
  : fetch('/api/clientlog', { method: 'POST', body: JSON.stringify({ kind, ...data }) }); } catch {} };
window.addEventListener('error', e => dlog('error', { msg: String(e.message), src: `${e.filename}:${e.lineno}:${e.colno}` }));
window.addEventListener('unhandledrejection', e => dlog('promise', { msg: String(e.reason && (e.reason.stack || e.reason.message) || e.reason).slice(0, 400) }));
let tapLogs = 0;
document.addEventListener('pointerdown', e => {
  if (tapLogs++ > 8) return;
  const el = e.target, top = document.elementFromPoint(e.clientX, e.clientY);
  dlog('tap', { target: `${el.tagName}.${el.className}`.slice(0, 80), top: top ? `${top.tagName}#${top.id}.${String(top.className).slice(0, 40)}` : null, sheet: !document.getElementById('sheetWrap').hidden });
}, true);
setTimeout(() => {
  const c = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  dlog('load', { w: innerWidth, h: innerHeight, standalone: matchMedia('(display-mode: standalone)').matches, me: me && me.id,
    items: S.items.length, build: S.build, center: c ? `${c.tagName}#${c.id}.${String(c.className).slice(0, 40)}` : null,
    sheet: !document.getElementById('sheetWrap').hidden, mainLen: document.getElementById('main').innerHTML.length, outbox: outbox.length,
    origin: location.origin, secure: isSecureContext, swCtl: !!(navigator.serviceWorker && navigator.serviceWorker.controller), bip: !!installEvt });
}, 4000);

// ---------- Netzwerk ----------
async function req(method, url, body, raw) {
  const opt = { method, headers: {} };
  if (raw) { opt.body = raw; opt.headers['Content-Type'] = raw.type || 'image/jpeg'; }
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  opt.signal = AbortSignal.timeout(raw ? 60000 : 12000); // nie ewig hängen, wenn die Verbindung wackelt
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
  return j;
}
// Schreibaktionen: sofort lokal, sonst in Warteschlange (offline im Supermarkt)
async function send(method, url, body) {
  try { const j = await req(method, url, body); setOffline(false); return j; }
  catch (e) {
    if (e.status) { toast(e.message); throw e; }
    outbox.push({ method, url, body }); store.set('sg_outbox', outbox); setOffline(true);
  }
}
async function flush() {
  while (outbox.length) {
    const op = outbox[0];
    try { await req(op.method, op.url, op.body); } catch (e) { if (!e.status) return setOffline(true); }
    outbox.shift(); store.set('sg_outbox', outbox);
  }
  setOffline(false);
}
async function refresh() {
  try {
    await flush();
    const fresh = await req('GET', '/api/state');
    if (loadedBuild && fresh.build && fresh.build !== loadedBuild) newVersion(); // neue Version: sanft neu laden, nie mitten im Tippen
    loadedBuild = loadedBuild || fresh.build;
    S = normState(fresh); store.set('sg_state', S); setOffline(false);
    if (me && !S.users.find(u => u.id === me.id)) me = null;
    render();
    if (!me) userSheet(true);
  } catch (e) { setOffline(true); dlog('refresh', { msg: String(e && (e.stack || e.message) || e).slice(0, 300) }); }
}
let reloadPending = false, lastTouch = Date.now();
['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, () => (lastTouch = Date.now()), true));
function newVersion() {
  if (reloadPending) return;
  reloadPending = true;
  const tryReload = () => {
    if (!$('#sheetWrap').hidden || document.querySelector('.rv') || Date.now() - lastTouch < 20000 || document.activeElement?.id === 'q') return setTimeout(tryReload, 5000);
    location.reload();
  };
  // sofort, wenn die App gerade im Hintergrund ist; sonst erst nach 20 Sekunden ohne Bedienung
  if (document.hidden) location.reload(); else setTimeout(tryReload, 5000);
}
document.addEventListener('visibilitychange', () => { if (reloadPending && document.hidden) location.reload(); });
function setOffline(v) { $('#offline').hidden = !v; }
function live() {
  let es;
  const open = () => {
    es = new EventSource('/api/events');
    es.onmessage = ev => { const d = JSON.parse(ev.data); if (d.version !== S.version) refresh(); };
    es.onerror = () => { setOffline(true); es.close(); setTimeout(open, 4000); };
    es.onopen = () => refresh();
  };
  open();
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

// ---------- Hilfen ----------
const itemById = id => S.items.find(i => i.id === id);
const onList = id => S.list.find(l => l.item_id === id);
const userById = id => S.users.find(u => u.id === id);
const initial = n => (n || '?').trim().charAt(0).toUpperCase();

// ---------- Supermärkte & Preise ----------
const activeShops = () => (S.shops || []).filter(s => s.active);
const shopById = id => (S.shops || []).find(s => s.id === id);
const priceRow = (itemId, shop) => (S.prices || []).find(p => p.item_id === itemId && p.shop === shop);
const eur = v => '€ ' + v.toFixed(2).replace('.', ',');
const logoUrl = sh => `/photos/${encodeURIComponent(sh.logo)}`;
// "2 Packungen", "3 Stk." → 2 bzw. 3 Stück; Gewichtsangaben zählen vorerst als 1 Packung
function qtyOf(spec) {
  const m = String(spec || '').match(/^\s*(\d+)\s*(x|stk\.?|stück|pkg\.?|packung(en)?|pck\.?|flaschen?|dosen?|gläser|glas|becher)?\s*$/i);
  return m ? Math.max(1, +m[1]) : 1;
}
function shopTotals() {
  const rows = activeShops().map(sh => {
    let sum = 0, n = 0;
    for (const e of S.list) {
      const p = priceRow(e.item_id, sh.id);
      if (p && p.price != null) { sum += p.price * qtyOf(e.spec); n++; }
    }
    for (const g of rlistGroups()) { // gelbe Rezept-Zutaten: Anzahl Packungen
      const p = priceRow(g.it.id, sh.id);
      if (p && p.price != null) { sum += p.price * (g.packs || 1); n++; }
    }
    return { shop: sh, sum, n };
  });
  const maxN = Math.max(0, ...rows.map(r => r.n));
  const best = maxN ? rows.filter(r => r.n === maxN).sort((a, b) => a.sum - b.sum)[0] : null;
  return { rows, best: best && best.shop.id, maxN };
}
function selectedShop() {
  if (prefs.shop && shopById(prefs.shop)?.active) return shopById(prefs.shop);
  const b = shopTotals().best; return b ? shopById(b) : null;
}
function renderShopBadge() {
  const sh = selectedShop(), el = $('#shopBadge');
  if (!el) return;
  el.hidden = !sh;
  if (sh) el.innerHTML = sh.logo ? `<img src="${logoUrl(sh)}" alt="${esc(sh.name)}">` : `<b>${esc(sh.name)}</b>`;
}
function applyPrefs() {
  const root = document.documentElement;
  root.style.setProperty('--accent', THEMES[prefs.theme] || THEMES['Grün']);
  const dark = prefs.mode === 'dark' || (prefs.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.tile = prefs.tile;
  $('meta[name=theme-color]').content = '#24353d';
  const m = me && userById(me.id);
  $('#meBtn').textContent = m ? initial(m.name) : '?';
  $('#meBtn').style.cssText = `background-color:${m ? m.color : '#555'};${userPic(m)}`;
  renderShopBadge();
}
function savePrefs() { store.set('sg_prefs', prefs); applyPrefs(); }

let toastTimer;
function toast(text, action, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 4000);
}

// ---------- Kacheln ----------
function iconHTML(icon) {
  if (String(icon).startsWith('ln:')) return `<span class="fi ln" style="--i:url('/icons/ln/${encodeURIComponent(icon.slice(3))}.svg')"></span>`;
  if (String(icon).startsWith('fa:')) return `<span class="fi" style="--i:url('/icons/fa/${encodeURIComponent(icon.slice(3))}.svg')"></span>`;
  return `<span class="emo">${esc(icon)}</span>`;
}
// Foto: zuerst die Packung des gewählten Supermarkts, sonst das allgemeine Foto
// Fotos eines Produkts in der Raster-Reihenfolge (Hofer, Lidl, Spar, Penny, Billa, Billa Plus)
function photosOf(it) {
  return GAL_SHOPS.map(g => priceRow(it.id, g[0])).filter(p => p && p.photo).map(p => p.photo);
}
function picOf(it) {
  if (prefs.pshop) { const pr = priceRow(it.id, prefs.pshop); return pr && pr.photo ? pr.photo : null; }
  return photosOf(it)[0] || it.photo;
}
const photoUrl = it => `/photos/${encodeURIComponent(picOf(it))}`;
function priceTag(item, entry) {
  const sh = selectedShop(), pr = sh && priceRow(item.id, sh.id);
  return pr && pr.price != null ? eur(pr.price * qtyOf(entry && entry.spec)) : '';
}
// Supermarkt, in dem das Produkt gerade am günstigsten ist
function cheapestShop(itemId) {
  let best = null;
  for (const sh of activeShops()) { const p = priceRow(itemId, sh.id); if (p && p.price != null && (!best || p.price < best.p)) best = { sh, p: p.price }; }
  return best && best.sh;
}
function cheapHTML(itemId) {
  const sh = cheapestShop(itemId); if (!sh) return '';
  return `<span class="cheap" title="Am günstigsten bei ${esc(sh.name)}">${sh.logo ? `<img src="${logoUrl(sh)}" alt="">` : esc(sh.name.slice(0, 2))}</span>`;
}
// Lange Namen an der Wortfuge trennen (Roggen-mischbrot statt Roggenmischbro-t)
const PARTS = ['brot','brötchen','gebäck','milch','käse','wurst','fleisch','fisch','saft','tee','kaffee','mehl','zucker','salz','öl','essig','sauce','soße','creme','butter','joghurt','topfen','obers','sahne','eis','nudeln','reis','tomaten','paradeiser','gemüse','obst','salat','beeren','äpfel','apfel','birnen','kartoffeln','erdäpfel','zwiebeln','pulver','streifen','schnitzel','schinken','speck','würstel','würste','chips','riegel','schokolade','kekse','kuchen','torte','müsli','flocken','mischung','mus','mark','paste','pesto','tücher','papier','folie','beutel','tabs','mittel','spray','gel','shampoo','seife','creme','windeln','nahrung','brei','wasser','limo','bier','wein','sirup','mischbrot','semmel','semmeln','kipferl','weckerl','stange','sticks','scheiben','würfel','filet','faschiertes','hendl','huhn','pute','rind','schwein','lachs','thunfisch','bohnen','erbsen','linsen','mais','gurken','karotten','paprika','zucchini','pilze','champignons','kräuter','gewürz','pfeffer','senf','ketchup','mayonnaise','dressing','marmelade','honig','aufstrich','drink','getränk','schnitten','blätter','teig','hefe','germ'];
const PARTSET = new Set(PARTS);
function hyph(name) {
  return String(name).split(' ').map(w => {
    if (w.length < 10) return esc(w);
    const lw = w.toLowerCase(); let best = -1;
    for (let i = 3; i <= lw.length - 3; i++) {
      const rest = lw.slice(i);
      if (PARTSET.has(rest) || (S.items || []).some(x => x.name.toLowerCase() === rest)) { if (best < 0 || Math.abs(i - lw.length / 2) < Math.abs(best - lw.length / 2)) best = i; }
    }
    return best > 0 ? esc(w.slice(0, best)) + '&shy;' + esc(w.slice(best)) : esc(w);
  }).join(' ');
}
function collageHTML(item) {
  const ph = photosOf(item); if (!ph.length && item.photo) ph.push(item.photo);
  const n = Math.min(ph.length, 4);
  return `<div class="pic collage n${n}">${ph.slice(0, 4).map(f => `<span style="background-image:url('/photos/${encodeURIComponent(f)}')"></span>`).join('')}</div>`;
}
function tileHTML(item, { on, ghost, entry } = {}) {
  const showPic = prefs.view === 'photo' && prefs.pshop && picOf(item);
  const who = entry && entry.added_by && userById(entry.added_by);
  return `<button class="tile${on ? ' on' : ''}${ghost ? ' ghost' : ''}${showPic ? ' has-pic' : ''}" data-id="${item.id}">
    ${showPic ? `<div class="pic" style="background-image:url('${photoUrl(item)}')"></div>` : `<div class="ico">${iconHTML(item.icon)}</div>`}
    <div class="nm">${hyph(item.name)}</div>
    ${entry && entry.spec ? `<div class="sp">${esc(entry.spec)}</div>` : ''}
    ${hasPhotos(item) ? `<span class="pic-hint" data-gallery="${item.id}" title="Fotos ansehen">${SVG_CAM}</span>` : ''}
    ${on ? cheapHTML(item.id) : ''}
  </button>`;
}
function rowHTML(item, entry) {
  const showPic = prefs.view === 'photo' && picOf(item);
  const pt = priceTag(item, entry);
  const who = entry && entry.added_by && userById(entry.added_by);
  const pic = picOf(item);
  return `<button class="rowitem" data-id="${item.id}">
    <span class="ri">${iconHTML(item.icon)}</span>
    ${hasPhotos(item) ? `<span class="rphoto" ${pic && prefs.pshop ? `data-zoom="${photoUrl(item)}"` : `data-gallery="${item.id}"`} title="Foto ansehen">${SVG_CAM}</span>` : ''}
    <span class="rn">${esc(item.name)}${entry && entry.spec ? `<small>${esc(entry.spec)}</small>` : ''}</span>
    ${pt ? `<span class="rp">${pt}</span>` : ''}${cheapHTML(item.id)}
  </button>`;
}
const SVG_CAM = '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
function hasPhotos(it) { return !!it.photo || (S.prices || []).some(p => p.item_id === it.id && p.photo); }
// Supermärkte im Foto-Raster: feste Reihenfolge und Farben wie die Logos
const GAL_SHOPS = [
  ['hofer', 'Hofer', '#1b3f8f', '#fff', '#f6b400'],
  ['lidl', 'Lidl', '#ffe500', '#0050aa', '#e60a14'],
  ['spar', 'Spar', '#e2001a', '#fff', '#00843d'],
  ['penny', 'Penny', '#cd1414', '#fff', '#cd1414'],
  ['billa', 'Billa', '#e30613', '#ffe500', '#e30613'],
  ['billa-plus', 'Billa Plus', '#ffe500', '#00843d', 'transparent'],
];
function shopTag(id, cls = '') {
  const g = GAL_SHOPS.find(x => x[0] === id); if (!g) return '';
  return `<span class="shop-tag ${cls}" style="background:${g[2]};color:${g[3]};box-shadow:inset 0 0 0 2px ${g[4]}">${g[1]}</span>`;
}
function galleryHTML(it) {
  return `<div class="gallery">${GAL_SHOPS.map(([id, name, bg, fg, bd]) => {
    const pr = priceRow(it.id, id), ph = pr && pr.photo, url = ph ? `/photos/${encodeURIComponent(ph)}` : '';
    return `<div class="gal-cell">
      <button type="button" class="gal-pic price-pic${ph ? ' has' : ''}" data-item="${it.id}" data-shop="${id}" ${ph ? `data-zoom="${url}" style="background-image:url('${url}')"` : ''} title="${ph ? 'Antippen: groß ansehen · lange drücken: ändern' : 'Antippen: Foto aufnehmen · am PC: Bild hierher ziehen'}">${ph ? '' : `${SVG_CAM}<small>kein Foto</small>`}</button>
      <span class="shop-tag" style="background:${bg};color:${fg};box-shadow:inset 0 0 0 2px ${bd}">${name}</span>
    </div>`; }).join('')}</div>`;
}
function gallerySheet(id) {
  const it = itemById(id); if (!it) return;
  openSheet(`<h2>${esc(it.name)}</h2><p class="meta">Fotos je Supermarkt · antippen = groß ansehen · leeres Feld = Foto aufnehmen</p>
    ${galleryHTML(it)}<button class="btn block" style="margin-top:14px" data-editit>Produkt bearbeiten</button>`);
  sheetItem = id;
  $('#sheet [data-editit]').onclick = () => itemSheet(id);
}
// Ja/Nein-Abfrage im App-Stil
function askYesNo(text) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ask-ov';
    ov.innerHTML = `<div class="ask"><p>${esc(text)}</p><div class="ask-btns"><button class="btn" data-no>Nein</button><button class="btn danger-solid" data-yes>Ja, löschen</button></div></div>`;
    document.body.appendChild(ov);
    ov.onclick = e => { const y = e.target.closest('[data-yes]'), n = e.target.closest('[data-no]') || e.target === ov; if (y || n) { ov.remove(); res(!!y); } };
  });
}
// PIN-Eingabe (4 Ziffern) im App-Stil; liefert die Ziffern oder null
function askPin(text) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ask-ov';
    ov.innerHTML = `<div class="ask"><p>${text}</p><input class="pin-in" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="• • • •"><p class="pin-err" hidden></p>
      <div class="ask-btns"><button class="btn" data-no>Abbrechen</button><button class="btn primary" data-yes>OK</button></div></div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('input'); setTimeout(() => inp.focus(), 50);
    const done = v => { ov.remove(); res(v); };
    const ok = () => { const v = inp.value.replace(/\D/g, ''); if (v.length !== 4) { inp.focus(); return; } done(v); };
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); };
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
    ov.onclick = e => { if (e.target.closest('[data-yes]')) ok(); else if (e.target.closest('[data-no]') || e.target === ov) done(null); };
  });
}
// Dieses Gerät einer Person zuordnen (mit PIN, falls sie einen hat)
async function unlockAs(uid) {
  const u = userById(uid); if (!u) return false;
  let pin = null;
  for (let i = 0; i < 3; i++) {
    if (u.has_pin) { pin = await askPin(`${i ? '<b>PIN stimmt nicht.</b> ' : ''}PIN von <b>${esc(u.name)}</b> eingeben`); if (pin == null) return false; }
    try { const j = await req('POST', `/api/users/${uid}/unlock`, { pin }); me = { id: uid, tok: j.tok }; store.set('sg_user', me); return true; }
    catch (e) { if (e.status !== 403 || !u.has_pin) { toast(e.status ? e.message : 'Keine Verbindung zur NAS'); return false; } }
  }
  return false;
}
async function setPin() {
  const u = me && userById(me.id); if (!u) return;
  let old = null;
  if (u.has_pin) { old = await askPin('Bisherigen PIN eingeben'); if (old == null) return; }
  const pin = await askPin(`Neuen 4-stelligen PIN für <b>${esc(u.name)}</b> wählen${u.has_pin ? '<br><small>(0000 = PIN entfernen)</small>' : ''}`); if (pin == null) return;
  if (pin !== '0000' || !u.has_pin) { const p2 = await askPin('PIN zur Sicherheit nochmal eingeben'); if (p2 == null) return; if (p2 !== pin) return toast('Die beiden PINs waren verschieden'); }
  try { const j = await req('POST', `/api/users/${u.id}/pin`, { old, pin: pin === '0000' && u.has_pin ? '' : pin }); me = { id: u.id, tok: j.tok }; store.set('sg_user', me); await refresh(); toast(pin === '0000' && u.has_pin ? 'PIN entfernt' : 'PIN gespeichert'); }
  catch (e) { toast(e.status ? e.message : 'Keine Verbindung zur NAS'); }
}
function galMenu(btn) {
  const ov = document.createElement('div'); ov.className = 'ask-ov';
  ov.innerHTML = `<div class="ask"><p><b>Foto ${esc(GAL_SHOPS.find(g => g[0] === btn.dataset.shop)?.[1] || '')}</b></p>
    <button class="btn block" data-a="zoom">🔍 Groß ansehen</button>
    <button class="btn primary block" data-a="new">📷 Neues Foto aufnehmen</button>
    <button class="btn danger-solid block" data-a="del">Foto entfernen</button>
    <button class="btn block" data-a="x">Abbrechen</button></div>`;
  document.body.appendChild(ov);
  ov.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a && e.target !== ov) return;
    ov.remove();
    if (a === 'zoom') zoomPhoto(btn);
    if (a === 'new') openCamera(+btn.dataset.item, btn.dataset.shop);
    if (a === 'del' && await askYesNo('Dieses Foto wirklich löschen?')) {
      await send('DELETE', `/api/prices/${btn.dataset.item}/${btn.dataset.shop}/photo`); await refresh(); itemSheet(+btn.dataset.item);
    }
  };
}
const SVG_GRID = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
const SVG_ROWS = '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>';
const SVG_ICON = '<svg viewBox="0 0 24 24"><circle cx="7" cy="7" r="4"/><path d="M17 3l4.5 8h-9z"/><rect x="3" y="14" width="7.5" height="7.5" rx="1.5"/><path d="M17.5 13.5c-2 0-3.5 1.6-3.5 3.6 0 2.4 3.5 4.9 3.5 4.9s3.5-2.5 3.5-4.9c0-2-1.5-3.6-3.5-3.6z"/></svg>';
const SVG_PHOTO = '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg>';
function listTools() {
  return `<div class="tools">
    <div class="seg mini"><button data-sortcats title="Kategorien sortieren"><svg viewBox="0 0 24 24"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/></svg></button></div>

    <div class="seg mini toggle" data-toggle="layout:grid:rows"><button data-pref="layout" data-val="grid" class="${prefs.layout === 'grid' ? 'on' : ''}" title="Kacheln">${SVG_GRID}</button><button data-pref="layout" data-val="rows" class="${prefs.layout === 'rows' ? 'on' : ''}" title="Liste">${SVG_ROWS}</button></div>
    <div class="seg mini toggle" data-toggle="view:icon:photo"><button data-pref="view" data-val="icon" class="${prefs.view === 'icon' ? 'on' : ''}" title="Icons">${SVG_ICON}</button><button data-pref="view" data-val="photo" class="${prefs.view === 'photo' ? 'on' : ''}" title="Fotos">${SVG_PHOTO}</button></div>
  </div>`;
}
function priceBtnHTML() {
  const sh = selectedShop(), t = sh && shopTotals().rows.find(r => r.shop.id === sh.id);
  return `<button class="price-btn${pricePanel ? ' open' : ''}" data-pricepanel>
    <span>Supermarkt · Preisberechnung</span><b>${t && t.n ? `${esc(sh.name)} · ${eur(t.sum)}` : 'Preise berechnen'}</b><i>${pricePanel ? '▴' : '▾'}</i></button>`;
}
function priceStatusHTML() {
  const st = S.price_status || {};
  if (st.loading && !st.loaded_at) return 'Preise werden gerade aus dem Internet geladen …';
  if (!st.loaded_at) return 'Die NAS lädt die aktuellen Preise kurz nach dem Start automatisch.';
  const d = st.date ? new Date(st.date.slice(0, 4) + '-' + st.date.slice(4, 6) + '-' + st.date.slice(6, 8)).toLocaleDateString('de-AT') : '';
  return `Preise automatisch aus dem Internet (heisse-preise.io)${d ? `, Stand ${d}` : ''}. Verglichen wird je Produkt die günstigste passende Packung.${(() => { const names = { hofer: 'Hofer', spar: 'Spar', billa: 'Billa', lidl: 'Lidl', penny: 'Penny' }; const empty = Object.entries(st.counts || {}).filter(([, c]) => !c).map(([k]) => names[k] || k); return empty.length ? `<br><b>Derzeit keine Daten von:</b> ${empty.join(', ')} – dort fehlende Preise kannst du beim Produkt selbst eintragen (lange drücken).` : ''; })()}${st.error ? `<br><b>Nicht erreichbar:</b> ${esc(st.error)}` : ''}`;
}
function pricePanelHTML() {
  const { rows, best, maxN } = shopTotals();
  const sel = selectedShop();
  const n = S.list.length + (typeof rlistGroups === 'function' ? rlistGroups().length : 0);
  return `<div class="price-panel">
    <div class="pp-top"><b>Preise für ${n} ${n === 1 ? 'Produkt' : 'Produkte'} auf der Liste</b>
      <button class="chip${!prefs.shop ? ' on' : ''}" data-pickshop="">Automatisch den günstigsten</button></div>
    <div class="pp-head"><span></span><span>Supermarkt</span><span>Gesamtpreis</span></div>
    ${rows.map(r => `<div class="pp-row${sel && sel.id === r.shop.id ? ' sel' : ''}" data-pickshop="${r.shop.id}">
      <div class="logo-drop" data-shop="${r.shop.id}" title="Logo hierher ziehen oder antippen">${r.shop.logo ? `<img src="${logoUrl(r.shop)}" alt="">` : '<small>Logo hierher ziehen</small>'}</div>
      <div class="pp-name"><b>${esc(r.shop.name)}</b><small>${r.n} von ${n} Produkten gefunden</small></div>
      <div class="pp-sum">${r.n ? eur(r.sum) : '–'}${best === r.shop.id && maxN ? '<span class="badge">günstigster</span>' : ''}</div>
    </div>`).join('')}
    <p class="pp-note">${priceStatusHTML()}</p>
  </div>`;
}
function section(key, title, count, inner, collapsible = true) {
  const col = collapsible && prefs.collapsed[key];
  return `<section class="section${col ? ' collapsed' : ''}" data-key="${esc(key)}">
    <button class="section-head" ${collapsible ? 'data-collapse' : 'disabled'}><h2>${esc(title)}${collapsible ? '<span class="chev">▾</span>' : ''}</h2><span class="count">${count}</span></button>
    ${inner}</section>`;
}

// ---------- Seiten ----------
function render() {
  applyPrefs();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const n = S.list.length + (typeof rlistGroups === 'function' ? rlistGroups().length : 0);
  $('#subtitle').textContent = tab === 'list' ? (n ? `${n} ${n === 1 ? 'Produkt' : 'Produkte'} auf der Liste` : 'Liste ist leer') : 'Einkaufsliste';
  const main = $('#main');
  if (tab !== 'recipes') rxOnRender();
  if (tab === 'list') return renderList(main);
  pricePanel = false;
  if (tab === 'settings') { renderSettings(main); return updFill(); }
  if (tab === 'recipes') { renderRecipes(main); return rxOnRender(); }
  main.innerHTML = `<div class="page">${tab === 'recipes' ? comingCard('🍲', 'Rezepte', 'Eigene Rezepte anlegen, aus dem Internet übernehmen (Teilen → ShopGrid), Zutaten mit einem Tipp auf die Liste – Mengen werden zu Packungen zusammengerechnet. Dazu der Koch-Modus Schritt für Schritt für den Monsieur Cuisine Smart.') : comingCard('🧾', 'Belege & Preisvergleich', 'Kassenbon fotografieren → Produkte werden erkannt und euren Produkten zugeordnet. Danach: Preisvergleich Spar · Hofer · Lidl · Penny (Billa im Ausnahmefall) inklusive Aktionen und Ausgabenübersicht.')}</div>`;
}
function comingCard(icon, title, text) {
  return `<div class="card coming"><div class="big">${icon}</div><div><h3>${title} – kommt als Nächstes</h3><p>${text}</p></div></div>`;
}

function renderList(main) {
  if (!$('#addForm', main)) {
    main.innerHTML = `<div id="stickyTop"><div id="priceBar"></div><div id="listHead" class="section-head list-head"></div></div><div class="search"><form id="addForm" autocomplete="off">
      <input id="q" type="search" enterkeyhint="done" placeholder="Hinzufügen, z. B. Käse und Eier">
      <button type="submit">+</button></form></div><div id="inner"></div>`;
  }
  const q = $('#q', main); if (q.value !== query) q.value = query;
  $('#priceBar', main).hidden = !prefs.priceOn;
  $('#priceBar', main).innerHTML = prefs.priceOn ? priceBtnHTML() + (pricePanel ? pricePanelHTML() : '') : '';
  const catIdx = c => { const i = S.categories.indexOf(c); return i < 0 ? 999 : i; };
  const listItems = S.list.map(e => ({ e, it: itemById(e.item_id) })).filter(x => x.it)
    .sort((a, b) => catIdx(a.it.category) - catIdx(b.it.category)); // Liste in Laden-Reihenfolge
  const lh = $('#listHead', main);
  lh.hidden = !!query.trim();
  lh.innerHTML = `<h2>Einkaufsliste ${listItems.length ? `<span class="count">${listItems.length}</span>` : ''}</h2>
    <button class="pshop-btn" data-pshopmenu title="Supermarkt für die Fotos">${prefs.pshop ? shopTag(prefs.pshop) : '<span class="shop-tag all">Alle Märkte</span>'}<span class="caret">▾</span></button>
    ${listTools()}
    ${pshopMenu ? `<div class="pshop-menu"><button data-pshop="" class="all${!prefs.pshop ? ' on' : ''}">Alle Supermärkte <small>· Icons statt Fotos</small></button>
      <div class="pshop-grid">${GAL_SHOPS.map(g => { const sh = shopById(g[0]); return `<button data-pshop="${g[0]}" class="logo${prefs.pshop === g[0] ? ' on' : ''}" title="${g[1]}">${sh && sh.logo ? `<img src="${logoUrl(sh)}" alt="${g[1]}">` : shopTag(g[0])}</button>`; }).join('')}</div></div>` : ''}`;
  const before = flipBefore(main);
  let html = '';

  if (query.trim()) {
    const ql = query.trim().toLowerCase();
    const hits = S.items.filter(i => i.name.toLowerCase().includes(ql)).sort((a, b) => a.name.toLowerCase().indexOf(ql) - b.name.toLowerCase().indexOf(ql)).slice(0, 30);
    const exact = S.items.some(i => i.name.toLowerCase() === ql);
    html += section('search', 'Suche', hits.length, `<div class="grid">${hits.map(i => tileHTML(i, { on: !!onList(i.id), entry: onList(i.id) })).join('')}
      ${exact ? '' : `<button class="tile new" data-new="1"><div class="ico">＋</div><div class="nm">${esc(query.trim())}</div></button>`}</div>`, false);
  } else {
    html += rlistSectionHTML();
    html += `<section class="section" data-key="list">

      ${!listItems.length ? (S.rlist || []).length ? '' : `<div class="empty">Alles erledigt ✓<br>Tippe unten auf ein Produkt oder sag „Alexa, setze … auf die Einkaufsliste“.</div>`
        : prefs.layout === 'rows' ? `${(S.rlist || []).length ? '<div class="rsec-sub">Einkaufsliste</div>' : ''}<div class="rows">${listItems.map(x => rowHTML(x.it, x.e)).join('')}</div>`
        : `${(S.rlist || []).length ? '<div class="rsec-sub">Einkaufsliste</div>' : ''}<div class="grid">${listItems.map(x => tileHTML(x.it, { on: true, entry: x.e })).join('')}</div>`}</section>`;
    const recent = S.recent.map(r => itemById(r.item_id)).filter(i => i && !onList(i.id)).slice(0, 12);
    if (recent.length) html += section('recent', 'Zuletzt gekauft', recent.length, `<div class="grid">${recent.map(i => tileHTML(i)).join('')}</div>`);
    const anyOpen = S.categories.some(c => !prefs.collapsed['cat:' + c]);
    html += `<div class="cat-tools"><button data-allcats="${anyOpen ? 'zu' : 'auf'}">${anyOpen ? '▴ Alle Kategorien zuklappen' : '▾ Alle Kategorien aufklappen'}</button></div>`;
    for (const cat of S.categories) {
      const items = S.items.filter(i => i.category === cat && !onList(i.id));
      if (!items.length) continue;
      html += section('cat:' + cat, cat, items.length, `<div class="grid">${items.map(i => tileHTML(i)).join('')}</div>`);
    }
    const other = S.items.filter(i => !S.categories.includes(i.category) && !onList(i.id));
    if (other.length) html += section('cat:?', 'Weitere', other.length, `<div class="grid">${other.map(i => tileHTML(i)).join('')}</div>`);
  }
  $('#inner', main).innerHTML = html;
  flipAfter(main, before);
}

// ---------- Animation: Produkt wandert in die Liste bzw. zurück (wie bei Bring) ----------
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
// zuletzt angetippte Kachel: von dort startet der Flug (Produkt steht oft doppelt da – „Zuletzt gekauft“ und Kategorie)
let lastTap = null;
const tapOf = id => lastTap && lastTap.id === id && performance.now() - lastTap.t < 1500 ? lastTap : null;
function flipBefore(main) {
  const m = new Map();
  main.querySelectorAll('#inner .tile[data-id], #inner .rowitem[data-id]').forEach(el => {
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const k = el.closest('section')?.dataset.key; if (!m.has(el.dataset.id)) m.set(el.dataset.id, []); m.get(el.dataset.id).push({ r, key: k });
  });
  return m;
}
function flipAfter(main, before) {
  if (REDUCED.matches || !before.size) return;
  const moves = [];
  const after = new Map();
  main.querySelectorAll('#inner .tile[data-id], #inner .rowitem[data-id]').forEach(el => {
    const id = el.dataset.id; if (!after.has(id)) after.set(id, []); after.get(id).push({ el, key: el.closest('section')?.dataset.key });
  });
  for (const [id, now] of after) {
    const was = before.get(id); if (!was) continue;
    const gone = was.filter(w => !now.some(n => n.key === w.key));   // Platz, den das Produkt verlassen hat
    const fresh = now.filter(n => !was.some(w => w.key === n.key));  // Platz, an dem es neu auftaucht
    if (!gone.length || !fresh.length) continue;
    const tap = tapOf(+id);
    if (lastTap && performance.now() - lastTap.t < 1500 && !tap) continue; // nach einem Tipp nur das angetippte Produkt fliegen lassen
    // Start: die angetippte Stelle, sonst „Zuletzt gekauft“ (Rückgängig) – damit Hin- und Rückweg gleich sind
    const from = gone.length === 1 ? gone[0] : gone.find(g => tap && g.key === tap.key) || gone.find(g => g.key === 'recent') || gone[0];
    // abgehakt: taucht in „Zuletzt gekauft“ UND in der Kategorie auf → zu „Zuletzt gekauft“ fliegen
    const target = fresh.length === 1 ? fresh[0] : fresh.find(f => f.key === 'recent');
    if (!target) continue;
    const b = target.el.getBoundingClientRect();
    const st = target.key === 'list' && $('#stickyTop')?.getBoundingClientRect();
    if (b.width && st && b.top + b.height / 2 < st.bottom) { // Liste weggescrollt → zur fixen Überschrift „Einkaufsliste“ fliegen
      const h = $('#listHead h2').getBoundingClientRect(), w = from.r.width * .35;
      moves.push({ el: null, a: from.r, b: { left: h.left + 24, top: h.top + h.height / 2 - w / 2, width: w, height: w }, src: target.el }); continue;
    }
    if (b.width) { moves.push({ el: target.el, a: from.r, b }); continue; }
    // Bereich zugeklappt → zur Überschrift fliegen und dort verschwinden
    const head = target.el.closest('section')?.querySelector('.section-head');
    const hr = head && head.getBoundingClientRect(); if (!hr || !hr.width) continue;
    const w = from.r.width * .35;
    moves.push({ el: null, a: from.r, b: { left: hr.left + 24, top: hr.top + hr.height / 2 - w / 2, width: w, height: w }, src: target.el });
  }
  if (!moves.length || moves.length > 8) return; // nur bei einzelnen Änderungen, nicht beim Neuladen
  // nur die Kacheln fliegen lassen, die die Liste betreten oder verlassen haben
  for (const { el, a, b, src } of moves) {
    if (!el) { // zugeklappt: Kachel schrumpft zur Überschrift und blendet aus
      const ghost = src.cloneNode(true);
      Object.assign(ghost.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', display: '',
        margin: 0, zIndex: 25, pointerEvents: 'none', borderRadius: '12px', transformOrigin: '0 0', boxShadow: '0 8px 20px rgba(0,0,0,.35)' });
      document.body.appendChild(ghost);
      const k = b.width / a.width;
      ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${k})`, opacity: .2 }],
        { duration: 450, easing: 'cubic-bezier(.25,.8,.25,1)' }).onfinish = () => ghost.remove();
      continue;
    }
    const ghost = el.cloneNode(true);
    Object.assign(ghost.style, { position: 'fixed', left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px',
      margin: 0, zIndex: 25, pointerEvents: 'none', borderRadius: '12px', boxShadow: '0 8px 20px rgba(0,0,0,.35)' });
    document.body.appendChild(ghost);
    el.style.visibility = 'hidden';
    const dx = a.left - b.left, dy = a.top - b.top;
    const anim = ghost.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(1)` },
      { transform: `translate(${dx * .5}px, ${dy * .5}px) scale(1.08)`, offset: .5 },
      { transform: 'translate(0, 0) scale(1)' }
    ], { duration: 420, easing: 'cubic-bezier(.25,.8,.25,1)' });
    const done = () => { ghost.remove(); el.style.visibility = ''; };
    anim.onfinish = done; anim.oncancel = done;
  }
}

function userPic(u) { return u && u.photo ? `background-image:url('/photos/${encodeURIComponent(u.photo)}');background-size:cover;background-position:center;color:transparent;` : ''; }
function renderSettings(main) {
  const users = S.users.map(u => `<div class="row prof-row"><div class="user-chip"><span class="dot big user-pic" data-user="${u.id}" title="Foto antippen oder hierher ziehen" style="background-color:${u.color};${userPic(u)}">${esc(initial(u.name))}<i class="cam">${SVG_CAM}</i></span>
      <span>${esc(u.name)}${me && me.id === u.id ? ' <small style="color:var(--muted)">(du)</small>' : ''}<small class="prof-sub">${u.photo ? 'eigenes Foto' : 'kein Foto'}</small></span></div>
    <span class="prof-btns"><button class="btn user-pic" data-user="${u.id}">${u.photo ? 'Foto ändern' : 'Foto wählen'}</button>${me && me.id === u.id ? `<button class="btn" data-setpin>${u.has_pin ? 'PIN ändern' : 'PIN festlegen'}</button>` : `<button class="btn" data-switch="${u.id}">${u.has_pin ? '🔒 ' : ''}Wechseln</button>`}</span></div>`).join('');
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-pref="${key}" data-val="${v}" class="${prefs[key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  main.innerHTML = `<div class="page">
    <div class="card"><h3>Farbschema</h3><div class="swatches">${Object.entries(THEMES).map(([n, c]) => `<button class="swatch${prefs.theme === n ? ' on' : ''}" style="background:${c}" data-theme="${n}" title="${n}"></button>`).join('')}</div></div>
    <div class="card"><h3>Darstellung</h3>
      <div class="row"><span>Hell / Dunkel</span>${seg('mode', [['system', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']])}</div>
      <div class="row"><span>Kachelgröße</span>${seg('tile', [['s', 'S'], ['m', 'M'], ['l', 'L']])}</div>
      <div class="row"><span>Produkte zeigen als</span>${seg('view', [['icon', 'Icons'], ['photo', 'Fotos']])}</div>
    </div>
    <div class="card"><h3>Profile</h3><p class="meta">Euer Foto erscheint statt dem Buchstaben, z. B. bei den Herzen der Rezepte. Am PC: Bild auf den Kreis ziehen.<br>Mit einem <b>PIN</b> kann nur die Person selbst ihre Lieblingsrezepte ändern – zum Wechseln auf ein anderes Profil braucht man dann deren PIN.</p>${users || '<p>Noch niemand angelegt.</p>'}
      <div class="row"><span>Meine Farbe (ohne Foto)</span><div class="swatches">${USER_COLORS.map(c => `<button class="swatch${me && userById(me.id)?.color === c ? ' on' : ''}" style="background:${c};width:28px;height:28px" data-ucolor="${c}"></button>`).join('')}</div></div>
      <button class="btn block" data-adduser style="margin-top:8px">+ Person hinzufügen</button></div>
    <div class="card"><h3>Supermärkte</h3>
      <div class="row price-toggle"><div class="user-chip"><span class="euro-ico">€</span>Preisberechnung</div>
        <label class="switch gold"><input type="checkbox" data-priceon${prefs.priceOn ? ' checked' : ''}><span></span></label></div>
      ${!prefs.priceOn ? '' : `<p class="meta">Welche Supermärkte im Preisvergleich vorkommen. Logos: Bild auf das Feld ziehen oder antippen.</p>
      ${(S.shops || []).map(sh => `<div class="row"><div class="user-chip"><span class="logo-drop small" data-shop="${sh.id}">${sh.logo ? `<img src="${logoUrl(sh)}" alt="">` : '<small>Logo</small>'}</span>${esc(sh.name)}</div>
        <label class="switch"><input type="checkbox" data-shopactive="${sh.id}"${sh.active ? ' checked' : ''}><span></span></label></div>`).join('')}`}</div>
    ${pantryCardHTML()}
    ${installCardHTML()}
    ${alexaCardHTML()}
    <div class="card" id="updCard"><h3>Updates</h3><p id="updState" class="muted">Wird geprüft …</p>
      <div id="updForm" hidden><p><small>Euer GitHub-Projekt ist privat. Damit die NAS trotzdem neue Versionen holen kann, braucht sie einmalig einen <b>Lese-Schlüssel</b>: <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a> öffnen → Name „ShopGrid NAS“ → Ablauf „No expiration“ (oder 1 Jahr) → Repository access: „Only select repositories“ → <b>Elobd/shopgrid</b> → Permissions → Repository permissions → <b>Contents: Read-only</b> → „Generate token“ → Schlüssel kopieren und hier einfügen.</small></p>
      <div class="row"><input id="updToken" type="password" autocomplete="off" placeholder="github_pat_…" style="flex:1"><button class="btn primary" id="updSave">Speichern</button></div></div></div>
    <div class="card"><h3>Über ShopGrid</h3><p>Version 1.0 (${esc(S.build || '')}) · aktualisiert sich automatisch · läuft auf eurer NAS · ${S.items.length} Produkte im Sortiment<br><small>Icons: Font Awesome Free (CC BY 4.0)</small></p></div>
  </div>`;
}

const foldOpen = {};
document.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.fold) foldOpen[d.dataset.fold] = d.open; }, true);
function alexaCardHTML() {
  const a = S.alexa || { state: 'aus' };
  const when = a.last_sync ? new Date(a.last_sync).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const dot = { verbunden: '#3f8f6b', anmelden: '#c9a227', verbinde: '#c9a227', fehler: '#c0392b' }[a.state] || '#999';
  return `<details class="card fold" data-fold="alexa"${a.state === 'anmelden' || foldOpen.alexa ? ' open' : ''}><summary><h3>Alexa</h3><span class="fold-st"><span class="dot-s" style="background:${dot}"></span>${esc({ verbunden: 'verbunden', anmelden: 'Anmeldung nötig', verbinde: 'verbindet …', fehler: 'Fehler' }[a.state] || 'aus')}</span><span class="fold-chev">▾</span></summary>
    <div class="row"><span><span class="dot-s" style="background:${dot}"></span>${esc(a.message || 'Wird beim nächsten Update eingerichtet.')}</span></div>
    ${a.state === 'anmelden' && a.login_url ? `<p class="meta">Einmalig mit eurem Amazon-Konto anmelden (das, auf dem euer Echo läuft). Die Anmeldeseite kommt direkt von Amazon, die NAS merkt sich nur die Anmeldung.</p>
      <a class="btn primary block" href="${esc(a.login_url)}" target="_blank" rel="noopener">Bei Amazon anmelden</a>
      <p class="meta" style="margin-top:6px">Klappt der Link nicht? Dann muss der Container einmal neu erstellt werden (Container Manager → shopgrid → Stoppen → Bereinigen → Erstellen).</p>` : ''}
    ${a.state === 'verbunden' ? `<p class="meta">Sag einfach „Alexa, setze Käse und Eier auf die Einkaufsliste“ – nach spätestens 20 Sekunden ist es hier.${when ? ` Zuletzt geprüft: ${when}.` : ''}${a.last_items && a.last_items.length ? `<br>Zuletzt übernommen: ${esc(a.last_items.join(', '))}` : ''}</p>` : ''}
    ${a.error ? `<p class="meta"><b>Fehler:</b> ${esc(a.error)}</p>` : ''}
    <div class="actions"><button class="btn" data-alexa="reconnect">Neu verbinden</button>${a.state === 'verbunden' || a.state === 'fehler' ? '<button class="btn" data-alexa="logout">Abmelden</button>' : '<span></span>'}</div>
  </details>`;
}

// ---------- Detail-Sheet ----------
// ---------- Zurück-Geste / Zurück-Taste schließt zuerst offene Fenster ----------
const LAYERS = '.cam, .zoom-ov, .ask-ov, .rv';
// Android-Zurück: mit CloseWatcher (kein Seitenwechsel, keine Wisch-Animation der ganzen App),
// sonst Rückfall auf einen History-Eintrag.
const HAS_CW = 'CloseWatcher' in window;
let cw = null;
function anyLayer() { return !!document.querySelector(LAYERS + ':not(.closing)') || (!$('#sheetWrap').hidden && !$('#sheetWrap').classList.contains('closing')) || pshopMenu; }
function closeTopLayer() {
  const top = [...document.querySelectorAll(LAYERS)].filter(el => !el.classList.contains('closing')).pop();
  if (top && !(top.classList.contains('rv') && !$('#sheetWrap').hidden && !$('#sheetWrap').classList.contains('closing'))) {
    if (top.classList.contains('cam')) top.querySelector('.cam-x').click();
    else if (top._close) top._close();
    else { top.classList.add('closing'); top.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = () => top.remove(); }
  } else if (!$('#sheetWrap').hidden) closeSheet(true);
  else if (pshopMenu) { pshopMenu = false; render(); }
}
function layerOpened() {
  if (HAS_CW) {
    if (cw) return;
    try { cw = new CloseWatcher(); } catch { cw = null; return; }
    cw.onclose = () => { cw = null; closeTopLayer(); setTimeout(() => { if (anyLayer()) layerOpened(); }, 0); };
    return;
  }
  if (!(history.state && history.state.sg)) history.pushState({ sg: 1 }, '');
}
function layerClosedByUI() {
  setTimeout(() => {
    if (anyLayer()) return;
    if (cw) { cw.destroy(); cw = null; }
    else if (!HAS_CW && history.state && history.state.sg) history.back();
  }, 0);
}
addEventListener('popstate', () => {
  if (HAS_CW) return;
  closeTopLayer();
  if (anyLayer()) history.pushState({ sg: 1 }, '');
});
new MutationObserver(ms => { if (anyLayer()) layerOpened(); else if (ms.some(m => m.removedNodes.length)) layerClosedByUI(); }).observe(document.body, { childList: true });
function openSheet(html) {
  layerOpened();
  $('#sheetWrap').classList.remove('closing'); $('#sheetWrap').getAnimations({ subtree: true }).forEach(a => a.cancel());
  $('#sheetWrap').dataset.force = '';
  $('#sheet').innerHTML = `<div class="grab" title="Schließen"></div><button class="sheet-x" title="Schließen" aria-label="Schließen">✕</button>${html}`;
  $('#sheet .sheet-x').onclick = () => closeSheet();
  $('#sheetWrap').hidden = false;
  $('#sheet .grab').onclick = () => { if (!$('#sheetWrap').dataset.force) closeSheet(); };
}
addEventListener('click', ev => {
  if (!pshopMenu || ev.target.closest('.pshop-menu, [data-pshopmenu]')) return;
  ev.stopPropagation(); ev.preventDefault();
  pshopMenu = false; layerClosedByUI(); render();
}, true);
// ---------- Kamera mit quadratischem Ausschnitt ----------
async function openCamera(itemId, shopId) {
  const it = itemById(itemId); if (!it) return;
  let shop = shopId, stream = null;
  const ov = document.createElement('div'); ov.className = 'cam';
  const logos = () => GAL_SHOPS.map(g => { const sh = shopById(g[0]);
    return `<button class="cam-logo${g[0] === shop ? ' on' : ''}" data-camshop="${g[0]}">${sh && sh.logo ? `<img src="${logoUrl(sh)}" alt="${g[1]}">` : shopTag(g[0])}</button>`; }).join('');
  ov.innerHTML = `<button class="cam-x" aria-label="Schließen">✕</button>
    <div class="cam-title">${esc(it.name)}</div>
    <div class="cam-view"><video playsinline muted autoplay></video><div class="cam-msg">Kamera wird gestartet …</div></div>
    <div class="cam-logos">${logos()}</div>
    <div class="cam-bar"><button class="cam-gal" title="Aus der Galerie">🖼️</button><button class="cam-shot" aria-label="Foto aufnehmen"></button><span style="width:52px"></span></div>`;
  document.body.appendChild(ov);
  const video = ov.querySelector('video'), msg = ov.querySelector('.cam-msg');
  const close = () => { if (stream) stream.getTracks().forEach(t => t.stop()); ov.remove(); };
  const save = async blob => {
    const target = { url: `/api/prices/${itemId}/${shop}/photo`, keepSheet: itemId };
    close(); toast('Foto wird gespeichert …');
    try { await req('POST', target.url, undefined, blob); photoDone(target); } catch { toast('Foto konnte nicht gespeichert werden'); }
  };
  ov.onclick = async e => {
    if (e.target.closest('.cam-x')) return close();
    const l = e.target.closest('[data-camshop]');
    if (l) { shop = l.dataset.camshop; ov.querySelectorAll('.cam-logo').forEach(x => x.classList.toggle('on', x === l)); return; }
    if (e.target.closest('.cam-gal')) {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => { const f = inp.files[0]; if (f) save(await squareBlob(await createImageBitmap(f))); };
      return inp.click();
    }
    if (e.target.closest('.cam-shot')) {
      if (!stream) { // ohne Live-Kamera: Handy-Kamera öffnen, danach quadratisch zuschneiden
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
        inp.onchange = async () => { const f = inp.files[0]; if (f) save(await squareBlob(await createImageBitmap(f))); };
        return inp.click();
      }
      ov.classList.add('flash'); save(await squareBlob(video));
    }
  };
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('keine Live-Kamera');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
    video.srcObject = stream; msg.remove();
  } catch {
    msg.textContent = 'Auslöser antippen – das Foto wird danach automatisch quadratisch zugeschnitten.';
  }
}
// Mittiges Quadrat ausschneiden (Video oder Bild) → JPEG
async function squareBlob(src) {
  const w = src.videoWidth || src.width, h = src.videoHeight || src.height, side = Math.min(w, h);
  const out = Math.min(1024, side);
  const c = document.createElement('canvas'); c.width = c.height = out;
  c.getContext('2d').drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
}

// ---------- Foto groß anzeigen (wächst aus dem Vorschaubild heraus) ----------
function zoomPhoto(thumb) {
  const a = thumb.getBoundingClientRect();
  const ov = document.createElement('div'); ov.className = 'zoom-ov';
  const img = document.createElement('div'); img.className = 'zoom-img';
  img.style.backgroundImage = `url('${thumb.dataset.zoom}')`;
  ov.appendChild(img); document.body.appendChild(ov);
  const size = Math.min(innerWidth - 32, innerHeight - 160, 560);
  Object.assign(img.style, { width: size + 'px', height: size + 'px', left: (innerWidth - size) / 2 + 'px', top: (innerHeight - size) / 2 + 'px' });
  const from = `translate(${a.left - (innerWidth - size) / 2}px, ${a.top - (innerHeight - size) / 2}px) scale(${a.width / size})`;
  const opts = { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' };
  img.animate([{ transform: from, borderRadius: '40px' }, { transform: 'none', borderRadius: '18px' }], opts);
  ov.animate([{ background: 'rgba(0,0,0,0)' }, { background: 'rgba(0,0,0,.6)' }], { ...opts, fill: 'forwards' });
  const close = e => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    ov.classList.add('closing');
    document.removeEventListener('pointerdown', close, true);
    img.animate([{ transform: 'none' }, { transform: from, borderRadius: '40px' }], { ...opts, duration: 220, fill: 'forwards' });
    ov.animate([{ background: 'rgba(0,0,0,.6)' }, { background: 'rgba(0,0,0,0)' }], { duration: 220, fill: 'forwards' }).onfinish = () => ov.remove();
    // den folgenden Klick schlucken, damit nichts anderes ausgelöst wird
    if (e) addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
  };
  ov._close = () => close();
  setTimeout(() => document.addEventListener('pointerdown', close, true), 50);
}

// ---------- Kategorien sortieren (Reihenfolge wie im Laden) ----------
function sortSheet() {
  const cats = S.categories.filter(c => S.items.some(i => i.category === c));
  openSheet(`<h2>Kategorien sortieren</h2><p class="meta">Halte <b>≡</b> gedrückt und ziehe die Kategorie an ihren Platz – so wie die Regale im Laden angeordnet sind.</p>
    <div class="cat-sort">${cats.map(c => `<div class="cat-row" data-cat="${esc(c)}"><span class="cat-name">${esc(c)}</span><span class="handle">≡</span></div>`).join('')}</div>
    <button class="btn primary block" data-sortdone>Fertig</button>`);
  const box = $('#sheet .cat-sort');
  let drag = null, startY = 0, dy0 = 0;
  box.addEventListener('pointerdown', e => {
    const row = e.target.closest('.cat-row'); if (!row) return;
    e.preventDefault(); drag = row; startY = e.clientY; dy0 = 0;
    row.setPointerCapture(e.pointerId); row.classList.add('dragging');
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    let dy = e.clientY - startY;
    const prev = drag.previousElementSibling, next = drag.nextElementSibling;
    if (next && dy > next.offsetHeight / 2) { box.insertBefore(next, drag); startY += next.offsetHeight; dy -= next.offsetHeight; }
    else if (prev && dy < -prev.offsetHeight / 2) { box.insertBefore(drag, prev); startY -= prev.offsetHeight; dy += prev.offsetHeight; }
    drag.style.transform = `translateY(${dy}px)`;
  });
  const end = async () => {
    if (!drag) return;
    drag.style.transform = ''; drag.classList.remove('dragging'); drag = null;
    const order = [...box.querySelectorAll('.cat-row')].map(r => r.dataset.cat);
    S.categories = [...order, ...S.categories.filter(c => !order.includes(c))];
    try { await req('PUT', '/api/categories/order', { order: S.categories }); } catch { toast('Reihenfolge konnte nicht gespeichert werden'); }
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  $('#sheet [data-sortdone]').onclick = () => { closeSheet(); render(); };
}
function closeSheet(fromBack) {
  const w = $('#sheetWrap'); sheetItem = null;
  if (w.hidden || w.classList.contains('closing')) return;
  const done = () => { w.classList.remove('closing'); w.hidden = true; $('#sheet').innerHTML = ''; if (!fromBack) layerClosedByUI(); };
  if (REDUCED.matches) return done();
  w.classList.add('closing');
  const h = $('#sheet').getBoundingClientRect().height + 40;
  const wide = matchMedia('(min-width: 700px)').matches;
  $('#sheet').animate([{ transform: wide ? 'translateX(-50%)' : 'none' }, { transform: (wide ? 'translateX(-50%) ' : '') + `translateY(${h}px)` }], { duration: 240, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' });
  $('.sheet-backdrop', w).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).onfinish = () => { w.getAnimations({ subtree: true }).forEach(a => a.cancel()); done(); };
}

function itemSheet(id) {
  const it = itemById(id); if (!it) return;
  const e = onList(id);
  const who = e && userById(e.added_by);
  const when = e && e.added_at ? new Date(e.added_at.replace(' ', 'T') + 'Z').toLocaleString('de-AT', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  openSheet(`
    <div class="hero"><div class="big${it.photo ? ' pic' : ''}" style="${it.photo ? `background-image:url('${photoUrl(it)}')` : ''}">${it.photo ? '' : iconHTML(it.icon)}</div>
      <div><h2>${esc(it.name)}</h2><div class="meta">${esc(it.category)}${e ? ` · auf der Liste${who ? ` · von ${esc(who.name)}` : ''}${when ? ` · ${when}` : ''}` : ''}</div></div></div>
    ${e ? `<label class="field"><span>Menge / Notiz</span><input id="fSpec" value="${esc(e.spec || '')}" placeholder="z. B. 2 Packungen, die große"></label>` : ''}
    <div class="field"><span>Fotos je Supermarkt <small class="muted">(leeres Feld antippen = Foto aufnehmen · lange drücken = ändern)</small></span>${galleryHTML(it)}</div>
    <label class="field"><span>Name</span><input id="fName" value="${esc(it.name)}"></label>
    <label class="field"><span>Kategorie</span><select id="fCat">${S.categories.map(c => `<option${c === it.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label class="field"><span>Packungsgröße (für die spätere Mengenberechnung)</span><input id="fPack" value="${esc(it.pack_size || '')}" placeholder="z. B. 500 g, 1 l, 10 Stk."></label>
    <div class="field"><span>Preise je Supermarkt <small class="muted">(grau = automatisch gefunden, überschreiben möglich)</small></span><div class="price-edit">
      ${activeShops().map(sh => { const pr = priceRow(it.id, sh.id) || {}; return `<div class="pe-row">
        <span class="pe-shop">${sh.logo ? `<img src="${logoUrl(sh)}" alt="${esc(sh.name)}">` : esc(sh.name)}</span>
        <input class="pe-price" data-pshop="${sh.id}" inputmode="decimal" placeholder="€" value="${pr.price != null ? String(pr.price.toFixed(2)).replace('.', ',') : ''}">
        <input class="pe-prod${pr.source === 'auto' ? ' auto' : ''}" data-pprod="${sh.id}" placeholder="${pr.source === 'auto' ? 'nicht gefunden – selbst eintragen' : 'Produkt, z. B. Milfina Vollmilch 1 l'}" value="${esc(pr.product || '')}" title="${pr.source === 'auto' ? 'automatisch gefunden' : 'selbst eingetragen'}">
      </div>`; }).join('')}</div></div>
    <div class="field"><span>Icon</span><div class="icon-picks">${(S.icons || []).map(n => `<button type="button" data-icon="${n}" class="${it.icon === n ? 'on' : ''}">${iconHTML(n)}</button>`).join('')}</div></div>
    <div class="actions">
      <button class="btn primary wide" data-save>${e ? 'Speichern' : 'Speichern & auf die Liste'}</button>
      ${e ? '<button class="btn wide" data-check>✓ Abhaken (gekauft)</button>' : ''}
      <button class="btn danger-solid wide" data-delitem>Produkt aus dem Sortiment löschen</button>
    </div>`);
  const sh = $('#sheet');
  let chosenIcon = it.icon;
  sh.querySelectorAll('[data-icon]').forEach(b => b.onclick = () => { chosenIcon = b.dataset.icon; sh.querySelectorAll('[data-icon]').forEach(x => x.classList.toggle('on', x === b)); });
  sheetItem = id;
  sh.querySelector('[data-save]').onclick = async () => {
    try {
      await send('PATCH', `/api/items/${id}`, { name: $('#fName').value.trim() || it.name, category: $('#fCat').value, icon: chosenIcon, pack_size: $('#fPack').value.trim() });
      for (const inp of sh.querySelectorAll('[data-pshop]')) {
        const shop = inp.dataset.pshop, pr = priceRow(id, shop) || {};
        const price = inp.value.trim(), product = sh.querySelector(`[data-pprod="${shop}"]`).value.trim();
        const oldPrice = pr.price != null ? String(pr.price.toFixed(2)).replace('.', ',') : '';
        if (price !== oldPrice || product !== (pr.product || '')) await send('PUT', `/api/prices/${id}/${shop}`, { price, product });
      }
      if (e) await send('PATCH', `/api/list/${id}`, { spec: $('#fSpec').value.trim() });
      else await send('POST', '/api/list', { item_id: id, user_id: me?.id });
      closeSheet(); refresh();
    } catch {}
  };
  const ck = sh.querySelector('[data-check]');
  if (ck) ck.onclick = () => { closeSheet(); checkOff(id); };
  sh.querySelector('[data-delitem]').onclick = async () => {
    if (!confirm(`„${it.name}“ wirklich aus dem Sortiment löschen?`)) return;
    await send('DELETE', `/api/items/${id}`); closeSheet(); refresh();
  };
}

function userSheet(force) {
  openSheet(`<h2>${force ? 'Willkommen bei ShopGrid 👋' : 'Person hinzufügen'}</h2>
    <p class="meta">${force ? 'Wer benutzt dieses Handy? So sieht man später, wer was auf die Liste gesetzt hat.' : ''}</p>
    ${force && S.users.length ? `<div style="margin:12px 0">${S.users.map(u => `<button class="btn block" style="margin-bottom:6px;text-align:left" data-pick="${u.id}"><span class="user-chip"><span class="dot" style="background:${u.color}">${esc(initial(u.name))}</span>${esc(u.name)}</span></button>`).join('')}</div><p class="meta">… oder neu anlegen:</p>` : ''}
    <label class="field"><span>Name</span><input id="uName" placeholder="z. B. Mario"></label>
    <div class="swatches" style="margin:6px 0 14px">${USER_COLORS.map((c, i) => `<button class="swatch${i === S.users.length % USER_COLORS.length ? ' on' : ''}" style="background:${c}" data-c="${c}"></button>`).join('')}</div>
    <button class="btn primary block" data-create>Anlegen</button>`);
  const sh = $('#sheet');
  let color = USER_COLORS[S.users.length % USER_COLORS.length];
  sh.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { color = b.dataset.c; sh.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
  sh.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => { if (await unlockAs(+b.dataset.pick)) { closeSheet(); render(); } });
  sh.querySelector('[data-create]').onclick = async () => {
    const name = $('#uName').value.trim(); if (!name) return $('#uName').focus();
    try {
      const u = await req('POST', '/api/users', { name, color });
      if (force || !me) await unlockAs(u.id);
      closeSheet(); refresh();
    } catch { toast('Keine Verbindung zur NAS'); }
  };
  $('#sheetWrap').dataset.force = force ? '1' : '';
}

// ---------- Aktionen ----------
async function addItem(id) {
  if (onList(id)) return;
  S.list.push({ item_id: id, spec: null, added_by: me?.id, added_at: new Date().toISOString().slice(0, 19).replace('T', ' ') });
  render();
  await send('POST', '/api/list', { item_id: id, user_id: me?.id });
}
async function checkOff(id) {
  const e = onList(id); if (!e) return;
  const it = itemById(id);
  S.list = S.list.filter(x => x.item_id !== id);
  S.recent = [{ item_id: id }, ...S.recent.filter(r => r.item_id !== id)];
  render();
  await send('DELETE', `/api/list/${id}?user=${me?.id || ''}`);
  toast(`${it ? it.name : 'Produkt'} abgehakt`, 'Rückgängig', async () => {
    S.list.push(e); render();
    await send('POST', '/api/list', { item_id: id, spec: e.spec, user_id: e.added_by });
  });
}
async function addText(text) {
  text = text.trim(); if (!text) return;
  query = ''; render();
  try {
    const r = await req('POST', '/api/add', { text, user_id: me?.id });
    if (r.added?.length > 1) toast(`${r.added.length} Produkte hinzugefügt: ${r.added.map(a => a.name).join(', ')}`);
    refresh();
  } catch (e) {
    if (e.status) return toast(e.message);
    outbox.push({ method: 'POST', url: '/api/add', body: { text, user_id: me?.id } }); store.set('sg_outbox', outbox);
    setOffline(true); toast('Offline gespeichert – wird übertragen, sobald die NAS erreichbar ist');
  }
}

// Foto: auf max. 900 px verkleinern, dann hochladen
let photoTarget = null, sheetItem = null;
// Ziel eines Bildes: Produktfoto, Packungsfoto je Supermarkt oder Supermarkt-Logo
const itemTarget = id => ({ url: `/api/items/${id}/photo`, item: id });
function targetOf(el) {
  if (el.matches('.recipe-pic')) return { url: `/api/recipes/${el.dataset.recipe}/photo`, recipe: +el.dataset.recipe };
  if (el.matches('.rx-card[data-rid]')) return { url: `/api/recipes/${el.dataset.rid}/photo`, recipe: +el.dataset.rid, card: true };
  if (el.matches('.user-pic')) return { url: `/api/users/${el.dataset.user}/photo`, avatar: true };
  if (el.matches('.logo-drop')) return { url: `/api/shops/${el.dataset.shop}/logo`, logo: true };
  if (el.matches('.price-pic')) return { url: `/api/prices/${el.dataset.item}/${el.dataset.shop}/photo`, keepSheet: +el.dataset.item };
  if (el.matches('.dropzone')) return sheetItem ? itemTarget(sheetItem) : null;
  return el.dataset.id ? itemTarget(+el.dataset.id) : null;
}
function pickPhoto(target) {
  photoTarget = typeof target === 'number' ? itemTarget(target) : target;
  const inp = $('#photoInput'); inp.value = '';
  if (photoTarget.logo || photoTarget.avatar) inp.removeAttribute('capture'); else inp.setAttribute('capture', 'environment'); // Logos aus der Galerie, Fotos mit der Kamera
  inp.click();
}
async function uploadImageFile(target, f) {
  if (target.logo && f.size < 1.5e6) return req('POST', target.url, undefined, f); // Logos unverändert (Transparenz bleibt)
  const bmp = await createImageBitmap(f);
  const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  await req('POST', target.url, undefined, blob);
}
async function photoDone(target) {
  if (target.logo) { await refresh(); return toast('Logo gespeichert'); }
  if (target.avatar) { await refresh(); return toast('Profilbild gespeichert'); }
  if (target.recipe) { delete RCACHE[target.recipe]; if (!target.card) closeSheet(); await refresh(); return toast('Rezeptfoto gespeichert'); }
  if (target.keepSheet) { await refresh(); itemSheet(target.keepSheet); return toast('Packungsfoto gespeichert'); }
  closeSheet(); refresh();
  toast(prefs.view === 'photo' ? 'Foto gespeichert' : 'Foto gespeichert – zum Anzeigen in der Liste auf „Fotos“ umschalten');
}
$('#photoInput').addEventListener('change', async ev => {
  const f = ev.target.files[0]; if (!f || !photoTarget) return;
  const t = photoTarget;
  try { await uploadImageFile(t, f); photoDone(t); } catch { toast('Bild konnte nicht gespeichert werden'); }
});
// Bild aus dem Browser: Datei, data:-Bild oder Bildadresse
async function imageFromTransfer(target, dt) {
  const file = [...(dt.files || [])].find(f => f.type.startsWith('image/'));
  if (file) return uploadImageFile(target, file);
  const items = [...(dt.items || [])].filter(i => i.kind === 'file' && i.type.startsWith('image/'));
  if (items.length) return uploadImageFile(target, items[0].getAsFile());
  let src = '';
  const html = dt.getData && dt.getData('text/html');
  if (html) { const m = html.match(/<img[^>]+src=["']([^"']+)["']/i); if (m) src = m[1].replace(/&amp;/g, '&'); }
  if (!src) src = ((dt.getData && (dt.getData('text/uri-list') || dt.getData('text/plain'))) || '').split('\n').find(l => /^(https?:|data:image)/i.test(l.trim())) || '';
  src = src.trim();
  if (!src) throw new Error('Kein Bild gefunden');
  if (src.startsWith('data:image')) return uploadImageFile(target, await (await fetch(src)).blob());
  await req('PUT', target.url, { url: src });
}
async function handleImageDrop(target, dt) {
  toast('Bild wird geladen …');
  try { await imageFromTransfer(target, dt); photoDone(target); }
  catch (e) { toast(e.message && e.status ? e.message + ' – Tipp: Bild zuerst groß öffnen, dann ziehen' : 'Kein Bild erkannt – Tipp: Bild zuerst groß öffnen, dann ziehen'); }
}
document.addEventListener('dragover', ev => {
  const t = ev.target.closest('.tile[data-id], .rowitem[data-id], .dropzone, .logo-drop, .price-pic, .user-pic, .recipe-pic, .rx-card[data-rid]');
  if (!t) return;
  ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy';
  document.querySelectorAll('.drop').forEach(x => x !== t && x.classList.remove('drop'));
  t.classList.add('drop');
});
document.addEventListener('dragleave', ev => { const t = ev.target.closest && ev.target.closest('.drop'); if (t && !t.contains(ev.relatedTarget)) t.classList.remove('drop'); });
document.addEventListener('drop', ev => {
  const t = ev.target.closest('.tile[data-id], .rowitem[data-id], .dropzone, .logo-drop, .price-pic, .user-pic, .recipe-pic, .rx-card[data-rid]');
  if (!t) return;
  ev.preventDefault(); t.classList.remove('drop');
  const target = targetOf(t);
  if (target) handleImageDrop(target, ev.dataTransfer);
});
document.addEventListener('paste', ev => {
  // am PC: Maus über ein Feld im Foto-Raster halten und Strg+V drücken
  const cell = !$('#sheetWrap').hidden && $('#sheet .gal-pic:hover');
  if (!cell) return;
  if (ev.target.matches && ev.target.matches('input') && !(ev.clipboardData.files || []).length) return;
  ev.preventDefault(); handleImageDrop(targetOf(cell), ev.clipboardData);
});

// ---------- Ereignisse ----------
let pressTimer = null, longPressed = false;
const main = $('#main');
main.addEventListener('pointerdown', ev => {
  const t = ev.target.closest('.tile[data-id], .rowitem[data-id], [data-ritem]'); if (!t) return;
  longPressed = false;
  pressTimer = setTimeout(() => { longPressed = true; if (navigator.vibrate) navigator.vibrate(15); t.dataset.ritem ? rItemSheet(+t.dataset.ritem) : itemSheet(+t.dataset.id); }, 480);
});
['pointerup', 'pointerleave', 'pointercancel', 'scroll'].forEach(n => main.addEventListener(n, () => clearTimeout(pressTimer), true));
main.addEventListener('contextmenu', ev => {
  const t = ev.target.closest('.tile[data-id], .rowitem[data-id], [data-ritem]'); if (!t) return;
  ev.preventDefault();
  if (ev.pointerType !== 'touch' && !longPressed) { clearTimeout(pressTimer); longPressed = true; t.dataset.ritem ? rItemSheet(+t.dataset.ritem) : itemSheet(+t.dataset.id); }
});
main.addEventListener('click', ev => {
  const z = ev.target.closest('[data-zoom]'); if (z) { ev.stopPropagation(); return zoomPhoto(z); }
  const ld = ev.target.closest('.logo-drop, .user-pic'); if (ld) { ev.stopPropagation(); return pickPhoto(targetOf(ld)); }
  if (ev.target.closest('[data-sortcats]')) return sortSheet();
  if (ev.target.closest('[data-pshopmenu]')) { pshopMenu = !pshopMenu; pshopMenu ? layerOpened() : layerClosedByUI(); return render(); }
  const psb = ev.target.closest('[data-pshop]');
  if (psb) { prefs.pshop = psb.dataset.pshop; pshopMenu = false; layerClosedByUI(); if (prefs.pshop) prefs.view = 'photo'; savePrefs(); return render(); }
  const gal = ev.target.closest('[data-gallery]'); if (gal) { ev.stopPropagation(); return gallerySheet(+gal.dataset.gallery); }
  if (ev.target.closest('[data-pricepanel]')) { pricePanel = !pricePanel; return render(); }
  const ps = ev.target.closest('[data-pickshop]');
  if (ps) { prefs.shop = ps.dataset.pickshop; pricePanel = false; savePrefs(); return render(); }
  const ri = ev.target.closest('[data-ritem]');
  if (ri) { if (longPressed) { longPressed = false; return; } return checkOffRecipeItem(+ri.dataset.ritem); }
  const t = ev.target.closest('.tile, .rowitem');
  if (t) {
    if (longPressed) { longPressed = false; return; }
    if (t.dataset.new) return addText(query);
    const id = +t.dataset.id;
    lastTap = { id, key: t.closest('section')?.dataset.key, t: performance.now() };
    if (query) { addItem(id); query = ''; render(); return; }
    return onList(id) ? checkOff(id) : addItem(id);
  }
  const ac = ev.target.closest('[data-allcats]');
  if (ac) { const zu = ac.dataset.allcats === 'zu'; for (const c of [...S.categories, '?']) prefs.collapsed['cat:' + c] = zu; savePrefs(); return render(); }
  const h = ev.target.closest('[data-collapse]');
  if (h) { const key = h.parentElement.dataset.key; prefs.collapsed[key] = !prefs.collapsed[key]; savePrefs(); h.parentElement.classList.toggle('collapsed'); return; }
  const th = ev.target.closest('[data-theme]'); if (th) { prefs.theme = th.dataset.theme; savePrefs(); return render(); }
  const tg = ev.target.closest('[data-toggle]');
  if (tg) { const [k, a, b] = tg.dataset.toggle.split(':'); prefs[k] = prefs[k] === a ? b : a; savePrefs(); return render(); }
  const pr = ev.target.closest('[data-pref]'); if (pr) { prefs[pr.dataset.pref] = pr.dataset.val; savePrefs(); return render(); }
  const sw = ev.target.closest('[data-switch]'); if (sw) { unlockAs(+sw.dataset.switch).then(ok => ok && render()); return; }
  if (ev.target.closest('[data-setpin]')) return setPin();
  const uc = ev.target.closest('[data-ucolor]'); if (uc && me) { send('PATCH', `/api/users/${me.id}`, { color: uc.dataset.ucolor }).then(refresh); return; }
  if (ev.target.closest('[data-adduser]')) return userSheet(false);
  const ax = ev.target.closest('[data-alexa]');
  if (ax) { if (ax.dataset.alexa === 'logout' && !confirm('Alexa wirklich abmelden?')) return; req('POST', `/api/alexa/${ax.dataset.alexa}`).then(() => setTimeout(refresh, 3500)); return toast('Einen Moment …'); }
});
main.addEventListener('change', ev => {
  if (ev.target.closest('[data-priceon]')) { prefs.priceOn = ev.target.checked; if (!prefs.priceOn) pricePanel = false; savePrefs(); return render(); }
  const a = ev.target.closest('[data-shopactive]');
  if (a) send('PATCH', `/api/shops/${a.dataset.shopactive}`, { active: a.checked }).then(refresh);
});
let galTimer = null, galLong = false;
$('#sheet').addEventListener('pointerdown', ev => {
  const b = ev.target.closest('.gal-pic.has'); galLong = false; if (!b) return;
  galTimer = setTimeout(() => { galLong = true; if (navigator.vibrate) navigator.vibrate(15); galMenu(b); }, 480);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach(n => $('#sheet').addEventListener(n, () => clearTimeout(galTimer), true));
$('#sheet').addEventListener('contextmenu', ev => { const b = ev.target.closest('.gal-pic.has'); if (b) { ev.preventDefault(); if (!galLong) { galLong = true; galMenu(b); } } });
$('#sheet').addEventListener('click', ev => {
  const b = ev.target.closest('.price-pic'); if (!b) return;
  if (galLong) { galLong = false; return; }
  if (b.dataset.zoom) zoomPhoto(b); else openCamera(+b.dataset.item, b.dataset.shop);
});
$('#shopBadge').onclick = () => { tab = 'list'; query = ''; pricePanel = true; render(); scrollTo(0, 0); };
main.addEventListener('input', ev => {
  if (ev.target.id === 'q') { query = ev.target.value; renderList(main); }
});
main.addEventListener('submit', ev => {
  if (ev.target.id === 'addForm') { ev.preventDefault(); addText($('#q').value); }
});
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; query = ''; render(); scrollTo(0, 0); });
$('#meBtn').onclick = () => { tab = 'settings'; render(); };
$('.sheet-backdrop').onclick = () => { if (!$('#sheetWrap').dataset.force) closeSheet(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyPrefs);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(e => dlog('error', { msg: 'sw: ' + e }));

// ---------- Als App installieren ----------
const APP_URL = 'https://nas-mag.tail2a5801.ts.net:8443/';
var installEvt = null;
const isApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function installBar(html) {
  let b = document.getElementById('installBar');
  if (!html) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'installBar'; document.body.appendChild(b); }
  b.innerHTML = html;
}
const UA = navigator.userAgent;
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/.test(UA);
const IN_APP_BROWSER = /WhatsApp|FBAN|FBAV|Instagram|Line\/|; wv\)/.test(UA); // Link in WhatsApp & Co. geöffnet
const IS_PHONE = matchMedia('(pointer: coarse)').matches;
const CHROME_INTENT = 'intent://' + APP_URL.replace('https://', '') + '#Intent;scheme=https;package=com.android.chrome;end';
function installCardHTML() {
  if (isApp()) return '';
  return `<div class="card"><h3>App installieren</h3>
    <p class="meta">Mit einem eigenen Symbol am Startbildschirm, ohne Adressleiste – wie eine normale App.</p>
    ${installEvt ? `<button class="btn primary block" data-install>📲 ShopGrid installieren</button>`
      : `<button class="btn primary block" data-installhelp>📲 So installierst du ShopGrid</button>`}</div>`;
}
const IH_DOTS = '<span class="ih-key">⋮</span>';
const IH_SHARE = '<span class="ih-key"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg></span>';
function installHelp() {
  const step = (n, t) => `<li><span class="ih-n">${n}</span><span>${t}</span></li>`;
  let body;
  if (!isSecureContext) {
    body = `<p class="meta">Diese Adresse kann man nicht installieren. Öffne ShopGrid über die sichere Adresse:</p>
      <a class="btn primary block" href="${APP_URL}">ShopGrid sicher öffnen</a>`;
  } else if (IN_APP_BROWSER && IS_ANDROID) {
    body = `<p class="meta">Du hast den Link in WhatsApp (oder einer anderen App) geöffnet – dort kann man nicht installieren. Öffne ShopGrid in Chrome:</p>
      <a class="btn primary block" href="${CHROME_INTENT}">In Chrome öffnen</a>
      <ol class="ih">${step(1, 'In Chrome erscheint unten „ShopGrid installieren“ – antippen.')}${step(2, 'Klappt der Knopf nicht: oben rechts auf ' + IH_DOTS + ' tippen → <b>In Chrome öffnen</b>.')}</ol>
      <button class="btn block" data-copyurl>Adresse kopieren</button>`;
  } else if (IS_IOS) {
    body = `<ol class="ih">${IN_APP_BROWSER ? step('!', 'Zuerst in <b>Safari</b> öffnen (Link kopieren und in Safari einfügen).') : ''}
      ${step(1, 'Unten in Safari auf ' + IH_SHARE + ' <b>Teilen</b> tippen.')}
      ${step(2, 'Nach unten scrollen → <b>Zum Home-Bildschirm</b>.')}
      ${step(3, 'Rechts oben <b>Hinzufügen</b> tippen – fertig.')}</ol>
      ${IN_APP_BROWSER ? '<button class="btn block" data-copyurl>Adresse kopieren</button>' : ''}`;
  } else if (IS_PHONE) {
    body = `<ol class="ih">${step(1, 'Oben rechts in Chrome auf ' + IH_DOTS + ' tippen.')}
      ${step(2, 'Auf <b>App installieren</b> (oder „Zum Startbildschirm hinzufügen“) tippen.')}
      ${step(3, '<b>Installieren</b> bestätigen – das Symbol erscheint am Startbildschirm.')}</ol>
      <p class="meta">Steht dort „App öffnen“, ist ShopGrid schon installiert – einfach das Symbol am Startbildschirm verwenden.</p>`;
  } else {
    body = `<ol class="ih">${step(1, 'In Chrome oder Edge rechts in der Adressleiste auf das Symbol <b>„App installieren“</b> klicken (Bildschirm mit Pfeil).')}
      ${step(2, 'Oder: Menü ' + IH_DOTS + ' → <b>Streamen, speichern und teilen</b> → <b>ShopGrid installieren</b>.')}
      ${step(3, '<b>Installieren</b> bestätigen.')}</ol>`;
  }
  openSheet(`<h2>ShopGrid installieren</h2>${body}`);
}
async function doInstall() {
  if (!installEvt) return installHelp();
  const e = installEvt; installEvt = null; installBar('');
  e.prompt(); const r = await e.userChoice; dlog('install', { msg: r.outcome });
  if (tab === 'settings') render();
}
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installEvt = e;
  if (tab === 'settings') render();
  if (!IS_PHONE || store.get('sg_noinstall', false)) return; // am PC nur in den Einstellungen
  dlog('install', { msg: 'bereit' });
  installBar(`<button id="doInstall">📲 ShopGrid als App installieren</button><button class="x" id="noInstall">✕</button>`);
});
addEventListener('appinstalled', () => { installEvt = null; installBar(''); dlog('install', { msg: 'installiert' }); if (tab === 'settings') render(); });
document.addEventListener('click', async e => {
  if (e.target.closest('#doInstall, [data-install]')) return doInstall();
  if (e.target.closest('#helpInstall, [data-installhelp]')) { if (e.target.id === 'helpInstall') installBar(''); return installHelp(); }
  if (e.target.closest('[data-copyurl]')) { try { await navigator.clipboard.writeText(APP_URL); toast('Adresse kopiert'); } catch { toast(APP_URL); } return; }
  if (e.target.id === 'noInstall') { installBar(''); store.set('sg_noinstall', true); }
});
// Beim ersten Öffnen am Handy: Hinweis, auch wenn der Browser keinen Installieren-Knopf anbietet
if (isSecureContext && IS_PHONE && !isApp() && !store.get('sg_noinstall', false)) {
  setTimeout(() => {
    if (installEvt || isApp() || document.getElementById('installBar')) return;
    installBar(IN_APP_BROWSER && IS_ANDROID
      ? `<a id="goInstall" href="${CHROME_INTENT}">📲 In Chrome öffnen zum Installieren</a><button class="x" id="noInstall">✕</button>`
      : `<button id="helpInstall">📲 Als App installieren – so geht's</button><button class="x" id="noInstall">✕</button>`);
  }, 3500);
}
if (!isSecureContext && !isApp() && matchMedia('(pointer: coarse)').matches) {
  // Diese Adresse (http/IP) kann nicht installiert werden → zur installierbaren Adresse wechseln
  fetch(APP_URL + 'api/health', { signal: AbortSignal.timeout(6000) }).then(r => r.json())
    .then(j => { if (!j.ok) throw new Error('falsche Antwort'); })
    .then(() => installBar(`<a id="goInstall" href="${APP_URL}">📲 Zum Installieren hier tippen</a>`))
    .catch(e => dlog('install', { msg: 'https nicht erreichbar: ' + e }));
}
// Höhe von Kopfzeile und Preisknopf für den fixierten oberen Bereich
const ro = new ResizeObserver(() => {
  const h = document.querySelector('.top'), pb = document.getElementById('priceBar');
  if (h) document.documentElement.style.setProperty('--hdr', h.offsetHeight + 'px');
  if (pb) document.documentElement.style.setProperty('--pb', pb.offsetHeight + 'px');
});
ro.observe(document.querySelector('.top'));
new MutationObserver(() => { const pb = document.getElementById('priceBar'); if (pb && !pb._ro) { pb._ro = 1; ro.observe(pb); } }).observe(document.getElementById('main'), { childList: true, subtree: true });
// erst starten, wenn auch recipes.js geladen ist
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { render(); live(); }); else { render(); live(); }

// Update-Status (privates GitHub-Projekt → Lese-Schlüssel auf der NAS)
async function updFill() {
  const st = $('#updState'), f = $('#updForm'); if (!st) return;
  let u; try { u = await req('GET', '/api/update'); } catch { st.textContent = 'Status nicht abrufbar.'; return; }
  if (!$('#updState')) return;
  const when = u.at ? new Date(u.at).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }) : '';
  st.innerHTML = u.ok ? `✓ Automatische Updates funktionieren${when ? ` (zuletzt geprüft ${when})` : ''}.${u.token ? ' Lese-Schlüssel ist gespeichert.' : ''}`
    : u.ok === false ? `<b>⚠ ${esc(u.msg)}</b>` : esc(u.msg);
  f.hidden = !!u.ok && !u.token;
  if (u.ok && u.token) $('#updToken').placeholder = 'Neuen Schlüssel eintragen (nur wenn nötig)';
  $('#updSave').onclick = async () => {
    const t = $('#updToken').value.trim(); if (!t) return toast('Bitte zuerst den Schlüssel einfügen');
    $('#updSave').disabled = true; st.textContent = 'Wird geprüft …';
    try { await req('PUT', '/api/update', { token: t }); toast('Schlüssel gespeichert'); } catch (e) { toast(String(e.message || e)); }
    $('#updToken').value = ''; $('#updSave').disabled = false; updFill();
  };
}
