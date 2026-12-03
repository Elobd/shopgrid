// Automatische Preise: lädt täglich die öffentlichen Preisdaten von heisse-preise.io
// (Hofer, Spar, Billa, Lidl, Penny) auf die NAS und ordnet sie euren Produkten zu.
'use strict';

const SOURCES = (process.env.PRICE_SOURCES || 'https://heisse-preise.io/data,https://heissepreise.github.io/data').split(',');
const STORES = { hofer: 'hofer', spar: 'spar', billa: 'billa', 'billa-plus': 'billa', lidl: 'lidl', penny: 'penny' };
const URL_BASE = { hofer: 'https://www.roksh.at/hofer/produkte/', spar: 'https://www.interspar.at/shop/lebensmittel',
  billa: 'https://shop.billa.at', lidl: 'https://www.lidl.at', penny: 'https://www.penny.at/produkte/' };

// Österreichisch <-> bundesdeutsch, damit "Paradeiser" auch "Tomaten" findet
const ALIASES = { paradeiser: ['tomate'], 'erdäpfel': ['kartoffel', 'erdapfel'], schlagobers: ['schlagobers', 'schlagrahm', 'sahne'],
  topfen: ['topfen'], karfiol: ['karfiol', 'blumenkohl'], faschiertes: ['faschiert'], marillen: ['marille'], semmeln: ['semmel'],
  germ: ['germ', 'hefe'], 'würstel': ['würstel', 'frankfurter'], sauerrahm: ['sauerrahm'], klopapier: ['toilettenpapier', 'klopapier'],
  eier: ['eier', 'ei'], 'hühnerbrust': ['hühnerbrust', 'hühnerfilet', 'hähnchenbrust'] };

// Format siehe heissepreise/analysis.js compress()
function decompress(c) {
  const out = [], d = c.data, dates = c.dates;
  let i = 0;
  while (i < d.length) {
    const store = c.stores[d[i++]], id = d[i++], name = d[i++]; i++; // Kategorie
    const unavailable = d[i++] === 1;
    const n = d[i++];
    let price = null, date = null;
    for (let k = 0; k < n; k++) { const di = d[i++], p = d[i++]; if (k === 0) { price = p; date = dates[di]; } }
    const unit = d[i++], quantity = d[i++], weighted = d[i++] === 1; i++; // bio
    const url = d[i++];
    if (!unavailable && price > 0) out.push({ store, id: String(id), name, price, unit, quantity, weighted, url, date });
  }
  return out;
}

const catalog = {}; // store -> [{...}]
let status = { loaded_at: null, date: null, counts: {}, error: null, loading: false };

async function fetchStore(store) {
  let last;
  for (const base of SOURCES) {
    try {
      const r = await fetch(`${base.trim()}/latest-canonical.${store}.compressed.json`, { signal: AbortSignal.timeout(120000),
        headers: { 'User-Agent': 'ShopGrid (private Einkaufsliste)' } });
      if (!r.ok) { last = new Error(`HTTP ${r.status}`); continue; }
      return decompress(await r.json());
    } catch (e) { last = e; }
  }
  throw last || new Error('keine Quelle erreichbar');
}

async function refresh(log = console.log) {
  if (status.loading) return;
  status.loading = true;
  const errors = [];
  for (const store of [...new Set(Object.values(STORES))]) {
    try {
      const items = await fetchStore(store);
      for (const it of items) it.lname = it.name.toLowerCase();
      catalog[store] = items;
      status.counts[store] = items.length;
      const newest = items.reduce((m, x) => (x.date > m ? x.date : m), '');
      if (newest && (!status.date || newest > status.date)) status.date = newest;
    } catch (e) { errors.push(`${store}: ${e.message}`); }
  }
  status.loading = false;
  status.loaded_at = new Date().toISOString();
  status.error = errors.length ? errors.join('; ') : null;
  log(`[preise] geladen: ${JSON.stringify(status.counts)}${status.error ? ' – Fehler: ' + status.error : ''}`);
}

const LETTER = 'a-zäöüß';
function terms(name) {
  const n = name.toLowerCase().trim();
  const t = new Set([n, ...(ALIASES[n] || [])]);
  for (const x of [...t]) { const s = x.replace(/(en|er|n|e|s)$/, ''); if (s.length >= 3) t.add(s); }
  return [...t].filter(x => x.length >= 2);
}
const unitPrice = it => {
  const q = it.quantity > 0 ? it.quantity : 1;
  return it.price / (['g', 'ml'].includes(it.unit) ? q / 1000 : q);
};

// Günstigstes passendes Produkt eines Supermarkts (pro kg/l bzw. Stück verglichen)
function match(itemName, shopId) {
  const items = catalog[STORES[shopId]];
  if (!items || !items.length) return null;
  // Wort muss mit dem Begriff enden ("Vollmilch" passt zu Milch, "Milchschokolade" nicht);
  // kurze Begriffe wie "Ei" nur als ganzes Wort
  const res = terms(itemName).map(t => {
    const q = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`${t.length < 4 ? `(^|[^${LETTER}])` : ''}${q}(n|en|e|er|s|es)?([^${LETTER}]|$)`);
  });
  let cands = items.filter(it => res.some(r => r.test(it.lname)));
  if (!cands.length) return null;
  // Mini-Packungen nicht bevorzugen: nur Packungen ab der halben üblichen Größe
  const qs = cands.map(c => c.quantity || 1).sort((a, b) => a - b);
  const med = qs[Math.floor(qs.length / 2)];
  const big = cands.filter(c => (c.quantity || 1) >= med * 0.5);
  if (big.length) cands = big;
  // Produkte, deren Name mit dem Begriff beginnt oder kurz ist, sind meist das Grundprodukt
  cands.sort((a, b) => unitPrice(a) - unitPrice(b));
  const best = cands[0];
  return { price: best.price, product: best.name, url: best.url ? (URL_BASE[best.store] || '') + best.url : null, date: best.date };
}

function start(onLoaded) {
  if (process.env.PRICES_DISABLED === '1') return;
  const run = () => refresh().then(onLoaded).catch(e => console.log('[preise]', e.message));
  setTimeout(run, Number(process.env.PRICES_FIRST_DELAY_MS || 20000));
  setInterval(run, 12 * 3600e3); // zweimal täglich
}

module.exports = { start, refresh, match, decompress, status: () => status, hasData: () => Object.keys(catalog).length > 0, _catalog: catalog };
