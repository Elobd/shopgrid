// Rezepte: Link-Import (schema.org/Recipe), Zutaten zerlegen, Produkte zuordnen, Packungsgrößen
'use strict';

// ---------- Einheiten ----------
// Basis: g, ml, stk – alles andere (EL, TL, Prise …) bleibt als eigene Einheit stehen
const UNITS = {
  g: ['g', 1], gr: ['g', 1], gramm: ['g', 1], kg: ['g', 1000], kilo: ['g', 1000], dag: ['g', 10], dkg: ['g', 10], deka: ['g', 10], mg: ['g', 0.001],
  ml: ['ml', 1], l: ['ml', 1000], liter: ['ml', 1000], cl: ['ml', 10], dl: ['ml', 100],
  stk: ['stk', 1], 'stück': ['stk', 1], stueck: ['stk', 1],
};
const OTHER = { el: 'EL', 'esslöffel': 'EL', tl: 'TL', 'teelöffel': 'TL', prise: 'Prise', prisen: 'Prise', msp: 'Msp.', messerspitze: 'Msp.',
  zehe: 'Zehe', zehen: 'Zehe', bund: 'Bund', dose: 'Dose', dosen: 'Dose', pkg: 'Pkg', packung: 'Pkg', packungen: 'Pkg', 'päckchen': 'Pkg', pck: 'Pkg', pkt: 'Pkg',
  becher: 'Becher', glas: 'Glas', 'gläser': 'Glas', tasse: 'Tasse', tassen: 'Tasse', scheibe: 'Scheibe', scheiben: 'Scheibe', zweig: 'Zweig', zweige: 'Zweig',
  blatt: 'Blatt', 'blätter': 'Blatt', handvoll: 'Handvoll', schuss: 'Schuss', spritzer: 'Spritzer', kopf: 'Kopf', 'würfel': 'Würfel', stange: 'Stange', stangen: 'Stange',
  beutel: 'Beutel', tube: 'Tube', flasche: 'Flasche', netz: 'Netz', knolle: 'Knolle', knollen: 'Knolle', 'stängel': 'Stängel' };
const UNIT_RE = new RegExp('^(' + [...Object.keys(UNITS), ...Object.keys(OTHER)].sort((a, b) => b.length - a.length).map(u => u.replace('.', '\\.')).join('|') + ')\\.?(?=\\s|$)', 'i');
function normUnit(u) {
  const k = String(u || '').toLowerCase().replace(/\.$/, '');
  if (!k) return { unit: 'stk', f: 1 };
  if (UNITS[k]) return { unit: UNITS[k][0], f: UNITS[k][1] };
  if (OTHER[k]) return { unit: OTHER[k], f: 1 };
  return { unit: u, f: 1 };
}
// "500 g", "1 l", "6 Stk", "125g" -> { qty, unit }
function parsePack(s) {
  const m = String(s || '').replace(',', '.').match(/(\d+(?:\.\d+)?)\s*([a-zäöü]+)?/i);
  if (!m) return null;
  const n = normUnit(m[2] || 'stk');
  if (!['g', 'ml', 'stk'].includes(n.unit)) return null;
  return { qty: +m[1] * n.f, unit: n.unit };
}

// Übliche Packungsgrößen in österreichischen Supermärkten (für Produkte ohne eigene Angabe)
const DEFAULT_PACKS = {
  'Nudeln': '500 g', 'Spaghetti': '500 g', 'Reis': '1 kg', 'Mehl': '1 kg', 'Zucker': '1 kg', 'Polenta': '500 g', 'Couscous': '500 g', 'Haferflocken': '500 g',
  'Faschiertes': '500 g', 'Hühnerbrust': '400 g', 'Schnitzelfleisch': '500 g', 'Speck': '150 g', 'Schinken': '150 g', 'Salami': '100 g', 'Lachs': '250 g', 'Thunfisch': '150 g',
  'Würstel': '4 Stk', 'Leberkäse': '200 g',
  'Milch': '1 l', 'Schlagobers': '250 ml', 'Sauerrahm': '250 g', 'Joghurt': '500 g', 'Topfen': '250 g', 'Butter': '250 g', 'Eier': '10 Stk',
  'Mozzarella': '125 g', 'Parmesan': '100 g', 'Gouda': '200 g', 'Emmentaler': '200 g', 'Käse': '200 g', 'Frischkäse': '200 g',
  'Paradeiser': '500 g', 'Dosentomaten': '400 g', 'Erdäpfel': '2 kg', 'Zwiebeln': '1 kg', 'Karotten': '1 kg', 'Äpfel': '1 kg', 'Zitronen': '500 g',
  'Paprika': '3 Stk', 'Zucchini': '2 Stk', 'Gurke': '1 Stk', 'Knoblauch': '3 Stk', 'Pilze': '250 g', 'Brokkoli': '1 Stk', 'Karfiol': '1 Stk', 'Avocado': '2 Stk',
  'Spinat': '450 g', 'Erbsen': '450 g', 'Mais': '300 g', 'Bohnen': '400 g', 'Kichererbsen': '400 g', 'Pommes': '750 g',
  'Öl': '1 l', 'Olivenöl': '500 ml', 'Essig': '500 ml', 'Germ': '1 Stk', 'Backpulver': '1 Stk', 'Honig': '500 g', 'Toastbrot': '500 g',
};

// ---------- Zutaten-Zeile zerlegen ----------
const FRAC = { '½': '.5', '¼': '.25', '¾': '.75', '⅓': '.333', '⅔': '.667', '⅛': '.125' };
const decode = s => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/\s+/g, ' ').trim();
function parseIngredient(line) {
  let s = decode(line).replace(/[½¼¾⅓⅔⅛]/g, c => ' ' + FRAC[c]).replace(/(\d)\s+\.(\d)/g, (m, a, b) => `${a}.${b}`).trim();
  s = s.replace(/^ca\.?\s*/i, '').replace(/^etwas\s+/i, '').replace(/\((n|e|en|s|er)\)/g, '');
  let amount = null, unit = null;
  const m = s.match(/^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|\.\d+)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*/);
  if (m) {
    const v = m[2] || m[1];
    amount = v.includes('/') ? v.split('/').map(x => +x.trim().replace(',', '.')).reduce((a, b) => a / b) : +v.replace(',', '.');
    if (m[1].includes('/') && !m[2]) amount = m[1].split('/').map(x => +x.trim()).reduce((a, b) => a / b);
    s = s.slice(m[0].length);
    if (/^\.?\d/.test(s) === false) {
      const u = s.match(UNIT_RE);
      if (u) { unit = u[1]; s = s.slice(u[0].length).trim(); }
    }
  } else {
    const u = s.match(UNIT_RE); // "Prise Salz"
    if (u && /^(prise|etwas|bund|schuss|spritzer|handvoll)$/i.test(u[1])) { unit = u[1]; amount = 1; s = s.slice(u[0].length).trim(); }
  }
  s = s.replace(/^(etwas|n\.\s*b\.|nach belieben)\s+/i, '');
  let note = '';
  const paren = s.match(/\(([^)]*)\)/); if (paren) { note = paren[1]; s = s.replace(paren[0], ' '); }
  const comma = s.indexOf(','); if (comma > 0) { note = (note ? note + ', ' : '') + s.slice(comma + 1).trim(); s = s.slice(0, comma); }
  s = s.replace(/\s+(oder|od\.)\s+.*$/i, '').replace(/\s+/g, ' ').trim();
  const nu = unit ? normUnit(unit) : (amount != null ? { unit: 'stk', f: 1 } : null);
  return { text: decode(line).slice(0, 160), name: s.slice(0, 80) || decode(line).slice(0, 80), note: note.slice(0, 80),
    amount: amount != null && nu ? Math.round(amount * nu.f * 1000) / 1000 : null, unit: nu ? nu.unit : null };
}

// ---------- Zutat -> Produkt im Sortiment ----------
const SYN = { tomate: 'Paradeiser', tomaten: 'Paradeiser', kirschtomaten: 'Paradeiser', cocktailtomaten: 'Paradeiser', kartoffel: 'Erdäpfel', kartoffeln: 'Erdäpfel',
  sahne: 'Schlagobers', schlagsahne: 'Schlagobers', kochsahne: 'Schlagobers', quark: 'Topfen', magerquark: 'Topfen', blumenkohl: 'Karfiol', hackfleisch: 'Faschiertes',
  rinderhack: 'Faschiertes', gehacktes: 'Faschiertes', aprikose: 'Marillen', aprikosen: 'Marillen', hefe: 'Germ', trockenhefe: 'Germ', 'würstchen': 'Würstel',
  'saure sahne': 'Sauerrahm', schmand: 'Sauerrahm', 'crème fraîche': 'Sauerrahm', 'hähnchenbrust': 'Hühnerbrust', 'hähnchenbrustfilet': 'Hühnerbrust', 'hühnerbrustfilet': 'Hühnerbrust',
  'hühnerfilet': 'Hühnerbrust', ei: 'Eier', eigelb: 'Eier', eiweiß: 'Eier', eidotter: 'Eier', 'möhre': 'Karotten', 'möhren': 'Karotten', karotte: 'Karotten',
  zwiebel: 'Zwiebeln', schalotte: 'Zwiebeln', schalotten: 'Zwiebeln', knoblauchzehe: 'Knoblauch', knoblauchzehen: 'Knoblauch', 'pasta': 'Nudeln', penne: 'Nudeln',
  fusilli: 'Nudeln', farfalle: 'Nudeln', tagliatelle: 'Nudeln', bandnudeln: 'Nudeln', lasagneblätter: 'Nudeln', lasagneplatten: 'Nudeln', makkaroni: 'Nudeln',
  'passierte tomaten': 'Dosentomaten', 'tomaten, passiert': 'Dosentomaten', 'gehackte tomaten': 'Dosentomaten', 'stückige tomaten': 'Dosentomaten', 'pizzatomaten': 'Dosentomaten',
  passata: 'Dosentomaten', 'paradeiser, passiert': 'Dosentomaten', 'passierte paradeiser': 'Dosentomaten', 'pflanzenöl': 'Öl', rapsöl: 'Öl', sonnenblumenöl: 'Öl',
  speiseöl: 'Öl', bratöl: 'Öl', 'champignons': 'Pilze', 'champignon': 'Pilze', schwammerl: 'Pilze', petersilie: 'Kräuter', basilikum: 'Kräuter', schnittlauch: 'Kräuter',
  'brühe': 'Suppenwürfel', 'gemüsebrühe': 'Suppenwürfel', 'rinderbrühe': 'Suppenwürfel', 'hühnerbrühe': 'Suppenwürfel', 'suppe': 'Suppenwürfel', 'rindsuppe': 'Suppenwürfel',
  'gemüsesuppe': 'Suppenwürfel', 'zitronensaft': 'Zitronen', zitrone: 'Zitronen', 'bacon': 'Speck', 'frühstücksspeck': 'Speck', 'pancetta': 'Speck', 'guanciale': 'Speck',
  'parmigiano': 'Parmesan', 'grana padano': 'Parmesan', 'pecorino': 'Parmesan', 'blattspinat': 'Spinat', 'paprikaschote': 'Paprika', 'paprikaschoten': 'Paprika',
  'gurken': 'Gurke', 'salatgurke': 'Gurke', 'äpfel': 'Äpfel', apfel: 'Äpfel', banane: 'Bananen', 'naturjoghurt': 'Joghurt', 'butterschmalz': 'Butter',
  'milch (3,5 %)': 'Milch', vollmilch: 'Milch', 'lachsfilet': 'Lachs', 'zucchino': 'Zucchini' };
// Immer vorhanden, kommt nie auf die Liste
const ALWAYS = /^(wasser|leitungswasser|eiswasser|warmes wasser|heißes wasser|kaltes wasser)$/i;
const low = s => String(s || '').toLowerCase().trim();
function stem(w) { return w.replace(/(en|er|n|e|s)$/, ''); }
const NOMATCH = /(kokosmilch|mandelmilch|hafermilch|sojamilch|reismilch|buttermilch|kokosnuss|erdnussbutter|kokosöl|sesamöl|tomatenmark|ketchup|sojasauce|sojasoße|currypaste)/;
function matchItem(name, items, unit) {
  const n = low(name).replace(/\s+/g, ' ');
  if (!n || NOMATCH.test(n)) return null;
  if (unit === 'Dose' && /tomat|paradeis/.test(n)) return items.find(i => i.name === 'Dosentomaten') || null;
  const byName = new Map(items.map(i => [low(i.name), i]));
  const tryName = x => { if (!x) return null; if (SYN[x]) return byName.get(low(SYN[x])) || null; return byName.get(x) || byName.get(x + 'n') || byName.get(x + 'e') || byName.get(x + 'en') || byName.get(stem(x)) || null; };
  let hit = tryName(n);
  if (hit) return hit;
  // einzelne Wörter (auch zusammengesetzte: "Rinderfaschiertes" -> Faschiertes, "Knoblauchzehen" -> Knoblauch)
  const words = n.split(/[\s/-]+/).filter(w => w.length > 1);
  for (let i = 0; i < words.length; i++) for (let j = words.length; j > i; j--) { hit = tryName(words.slice(i, j).join(' ')); if (hit) return hit; }
  let best = null;
  for (const it of items) {
    const iname = low(it.name); if (iname.length < 4) continue;
    const ist = stem(iname);
    for (const w of words) {
      if (w.length < 4) continue;
      if (w.endsWith(iname) || w.endsWith(ist) || (w.startsWith(ist) && ist.length >= 5)) { if (!best || iname.length > low(best.name).length) best = it; }
    }
  }
  if (best) return best;
  for (const [k, v] of Object.entries(SYN)) if (k.length >= 4 && words.some(w => w.endsWith(k))) return byName.get(low(v)) || null;
  return null;
}
// Zutat zum Anlegen eines neuen Produkts: kurz und ohne Zusätze
function cleanName(name) {
  let s = String(name || '').replace(/\b(frisch(e|er|es|en)?|klein(e|er|es|en)?|groß(e|er|es|en)?|mittelgroß(e|er|es|en)?|gehackt(e|er|es|en)?|gerieben(e|er|es|en)?|fein(e|er|es|en)?|optional|evtl\.?)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (SYN[low(s)]) s = SYN[low(s)];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- Kategorien erraten ----------
const MEAT = /(fleisch|faschiert|hack|rind|schwein|kalb|lamm|huhn|hühner|hähnchen|hendl|pute|truthahn|speck|schinken|salami|wurst|würstel|bacon|chorizo|leberkäse|ente|gans|wild|steak|schnitzel|kotelett|filet(?!.*lachs))/i;
const FISH = /(fisch|lachs|thunfisch|forelle|garnele|shrimp|scampi|kabeljau|dorsch|sardelle|sardine|muschel|tintenfisch|zander)/i;
function guessTags(title, cats, ingredients) {
  const t = low([title, ...(cats || [])].join(' '));
  const tags = new Set();
  if (/frühstück|brunch|porridge|müsli|pancake|omelett|rührei/.test(t)) tags.add('Frühstück');
  if (/dessert|süß|mehlspeise|nachspeise|nachtisch|kuchen|torte|kekse|keks|muffin|strudel|schmarrn|palatschinke|creme|pudding|waffel|knödel.*(marille|zwetschk|topfen)|schokolade/.test(t)) tags.add('Süßspeise');
  if (/hauptgericht|hauptspeise|mittag|abendessen|pasta|nudel|auflauf|eintopf|curry|risotto|lasagne|gulasch/.test(t)) tags.add('Hauptgericht');
  const ing = ingredients.map(i => i.name).join(' ');
  if (MEAT.test(ing) || /fleisch/.test(t)) tags.add('Fleisch');
  else if (/vegetarisch|vegan/.test(t) || (!FISH.test(ing) && ingredients.length)) tags.add('Vegetarisch');
  if (!tags.has('Süßspeise') && !tags.has('Frühstück') && !tags.has('Hauptgericht')) tags.add('Hauptgericht');
  return [...tags];
}

// ---------- Link-Import ----------
function isoMinutes(s) {
  const m = String(s || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const v = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return v || null;
}
function findRecipe(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n); if (r) return r; } return null; }
  const t = node['@type']; if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return node;
  if (node['@graph']) return findRecipe(node['@graph']);
  for (const v of Object.values(node)) if (v && typeof v === 'object') { const r = findRecipe(v); if (r) return r; }
  return null;
}
function flatSteps(ins) {
  if (!ins) return [];
  if (typeof ins === 'string') return String(ins).replace(/<br\s*\/?>|<\/p>|<\/li>/gi, '\n').split(/\r?\n|(?<=\.)\s+(?=\d+\.\s)/).map(x => decode(x).replace(/^\d+\.\s+/, '')).filter(Boolean);
  if (Array.isArray(ins)) return ins.flatMap(flatSteps);
  if (ins.itemListElement) return flatSteps(ins.itemListElement);
  if (ins.text) return flatSteps(ins.text);
  if (ins.name) return flatSteps(ins.name);
  return [];
}
const metaTag = (html, prop) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i')); return m ? decode(m[1]) : ''; };
function parseRecipeHtml(html, url) {
  let rec = null;
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { try { j = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    rec = findRecipe(j); if (rec) break;
  }
  if (!rec) {
    const title = metaTag(html, 'og:title');
    if (!title) return null;
    rec = { name: title, image: metaTag(html, 'og:image'), recipeIngredient: [], recipeInstructions: [] };
  }
  let img = rec.image; if (Array.isArray(img)) img = img[0]; if (img && typeof img === 'object') img = img.url || img.contentUrl;
  if (!img) img = metaTag(html, 'og:image');
  let yld = rec.recipeYield; if (Array.isArray(yld)) yld = yld.find(y => /\d/.test(y)) || yld[0];
  const servings = Math.max(1, Math.min(50, parseInt(String(yld || '').match(/\d+/)?.[0] || '4', 10)));
  const ingredients = (rec.recipeIngredient || rec.ingredients || []).map(x => parseIngredient(typeof x === 'string' ? x : x.text || x.name || '')).filter(i => i.name);
  const steps = flatSteps(rec.recipeInstructions).map(decode).filter(s => s.length > 1).slice(0, 60);
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const cats = [].concat(rec.recipeCategory || [], String(rec.keywords || '').split(','), rec.recipeCuisine || []).map(decode).filter(Boolean);
  // Monsieur-Cuisine-Rezept? (Seite von Lidl/MC oder Schritte mit Stufe + Mixtopf)
  const mcText = steps.join(' ');
  const isMc = /monsieur-?cuisine/i.test(host + ' ' + cats.join(' ')) || (/mixtopf/i.test(mcText) && /stufe\s*\d/i.test(mcText));
  const title = decode(rec.name || metaTag(html, 'og:title')).slice(0, 120);
  return {
    title, servings, photo_url: img ? new URL(String(img), url).href : null, source_url: url, host,
    minutes: isoMinutes(rec.totalTime) || ((isoMinutes(rec.prepTime) || 0) + (isoMinutes(rec.cookTime) || 0)) || null,
    ingredients, steps: isMc ? [] : steps, mc_steps: isMc ? steps : [], mc: isMc ? 1 : 0,
    tags: guessTags(title, cats, ingredients),
  };
}
async function importUrl(url) {
  if (!/^https?:\/\//i.test(url)) throw Object.assign(new Error('Das ist kein gültiger Link'), { code: 400 });
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'de-AT,de;q=0.9' } }); }
  catch { throw Object.assign(new Error('Die Seite ist nicht erreichbar'), { code: 502 }); }
  if (!r.ok) throw Object.assign(new Error(`Die Seite antwortet nicht (Fehler ${r.status})`), { code: 502 });
  const html = await r.text();
  const rec = parseRecipeHtml(html, r.url || url);
  if (!rec || !rec.title) throw Object.assign(new Error('Auf dieser Seite wurde kein Rezept gefunden'), { code: 422 });
  return rec;
}

// ---------- Foto für Rezepte ohne Bild: freie Bilder von Wikipedia / Wikimedia Commons ----------
// Kein Schlüssel nötig. Zuerst der passende Wikipedia-Artikel (meist ein schönes Gericht-Foto),
// dann die Bildersuche auf Commons. Probiert auch eine gekürzte Form des Namens ("Spaghetti Carbonara mit Speck" → "Spaghetti Carbonara").
const WM_UA = { 'User-Agent': 'ShopGrid/1.0 (private Rezept-App; Bildsuche nach Rezeptnamen)' };
const STOP = /\b(mit|und|à|a la|alla|nach|vom|von|aus|im|in|auf|für|ohne|art|omas?|schnelle[rs]?|einfache[rs]?|beste[rs]?|leckere[rs]?|klassische[rs]?|vegane[rs]?|vegetarische[rs]?|low carb|thermomix|monsieur cuisine|mc)\b/i;
function photoQueries(title) {
  const t = String(title || '').replace(/\(.*?\)|["„“”]/g, ' ').replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const out = [t];
  const cut = t.split(STOP)[0].trim(); if (cut && cut !== t) out.push(cut);
  const words = t.split(' ').filter(w => w.length > 2 && !STOP.test(w));
  if (words.length > 2) out.push(words.slice(0, 2).join(' '));
  if (words.length > 1) out.push(words.sort((a, b) => b.length - a.length)[0]);
  return [...new Set(out.filter(x => x.length > 2))];
}
const BAD_IMG = /logo|icon|map|karte|wappen|flag|diagram|svg|signature|portrait|statue|church|kirche/i;
// Höflich bleiben: höchstens etwa eine Anfrage pro 4 Sekunden; bei 429 sofort aufhören (später erneut)
let wmLast = 0;
async function wmJson(url) {
  const wait = wmLast + 4000 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  wmLast = Date.now();
  const r = await fetch(url, { headers: WM_UA, signal: AbortSignal.timeout(15000) });
  if (r.status === 429) throw Object.assign(new Error('Wikimedia bremst (429) – später nochmal'), { rate: true });
  if (!r.ok) throw new Error('Wikimedia ' + r.status);
  return r.json();
}
// Treffsicher statt irgendwas: Wikipedia nur bei genau passendem Artikel (Weiterleitungen erlaubt, z. B. Burger → Hamburger),
// sonst Commons-Fotos mit „food“ im Suchbegriff. Personen, Orte, Listen, Sport usw. werden aussortiert.
const NOT_FOOD = /\b(liste|list of|super bowl|film|band|album|song|person|familie|politiker|schauspieler|fußball|football|stadt|gemeinde|river|fluss|begriffsklärung|disambiguation)\b/i;
async function findPhoto(title, log = () => {}) {
  const qs = photoQueries(title);
  for (const q of qs) {
    for (const lang of ['de', 'en']) {
      try {
        const j = await wmJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(q)}&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=1280`);
        for (const pg of Object.values(j.query?.pages || {})) {
          const th = pg.thumbnail; if (!th || pg.missing !== undefined || (pg.pageprops && 'disambiguation' in pg.pageprops)) continue;
          if (NOT_FOOD.test(pg.title) || BAD_IMG.test(th.source) || th.width < 400) continue;
          log(`Bild für „${title}“: Wikipedia ${lang} „${pg.title}“`);
          return th.source;
        }
      } catch (e) { if (e.rate) throw e; log('Bildsuche Wikipedia: ' + e.message); }
    }
  }
  for (const q of qs) {
    for (const extra of [' food', ' Gericht']) {
      try {
        const j = await wmJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent('filetype:bitmap ' + q + extra)}&gsrlimit=10&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1280`);
        const files = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
        const words = q.toLowerCase().split(/[\s-]+/).filter(w => w.length > 3);
        for (const f of files) {
          const ii = f.imageinfo && f.imageinfo[0]; if (!ii || !/jpeg|png|webp/.test(ii.mime) || BAD_IMG.test(f.title) || NOT_FOOD.test(f.title)) continue;
          if (ii.width < 500 || ii.height < 350 || ii.width / ii.height > 2.2 || ii.height / ii.width > 1.6) continue;
          const name = f.title.toLowerCase();
          if (words.length && !words.some(w => name.includes(w.slice(0, Math.max(4, w.length - 2))))) continue; // Dateiname muss zum Gericht passen
          log(`Bild für „${title}“: Commons „${f.title}“`);
          return ii.thumburl || ii.url;
        }
      } catch (e) { if (e.rate) throw e; log('Bildsuche Commons: ' + e.message); }
    }
  }
  return null;
}

module.exports = { WM_UA, findPhoto, photoQueries, parseIngredient, parsePack, normUnit, matchItem, cleanName, guessTags, parseRecipeHtml, importUrl, DEFAULT_PACKS, ALWAYS, decode };
