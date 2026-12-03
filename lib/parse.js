// Zerlegt gesprochene/getippte Eingaben in einzelne Produkte.
// "Käse und Eier"                -> Käse, Eier
// "2 Packungen Nudeln, 6 Eier"   -> Nudeln (2 Packungen), Eier (6)
// Bekannte Produkte mit "und"/"mit" im Namen bleiben zusammen.
'use strict';

const NUM = { ein: 1, eine: 1, einen: 1, einem: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, fuenf: 5, sechs: 6,
  sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, zwoelf: 12 };
const UNIT = /^(packung(?:en)?|packerl|pkg\.?|pck\.?|stück|stk\.?|liter|l|kg|kilo|g|gramm|dag|deka|flasche(?:n)?|dose(?:n)?|becher|glas|gläser|bund|netz|sack|säcke|tafel(?:n)?|rolle(?:n)?|kiste(?:n)?|tube(?:n)?|stange(?:n)?|laib|kopf|köpfe)\b\.?/i;
const FILLER = /\b(bitte|noch|etwas|auch|außerdem|ausserdem|auf die (einkaufs)?liste|zur (einkaufs)?liste|hinzu(fügen)?|setze?n?|schreib(e|en)?|füge?n?)\b/gi;
const SEP = /\s*(?:,|;|\+|&|\bund\b|\bmit\b|\bsowie\b|\bplus\b|\bdazu\b)\s*/i;

// Eigenschaftswörter bleiben beim folgenden Produkt ("rote Paprika", "frische Milch")
const ADJ = /^(?:(?:rot|grün|gelb|weiß|weiss|schwarz|braun|frisch|klein|groß|gross|lang|kurz|mager|fettarm|laktosefrei|glutenfrei|vegan|vegetarisch|gerieben|geschnitten|gemahlen|ganz|halb|alt|jung|mild|scharf|süß|suess|sauer|dunkel|hell|tiefgekühlt|griechisch|italienisch|steirisch|geräuchert|gekocht|roh|stark|leicht|normal)(?:e|en|er|es|em)|bio|natur|vollkorn|light|zero|tk|schoko|vanille|nuss|kokos|hafer|soja|mandel|dinkel|roggen|weizen|\S+(?:isch|ig|lich)(?:e|en|er|es|em))$/i;
const variants = w => { const b = w.replace(/(en|er|n|e|s)$/, ''); return [w, w + 'n', w + 'e', w + 'en', w + 'er', w + 's', b, b + 'n', b + 'e', b + 'en']; };
// "Cabanossi Brot Karotten" (Alexa ohne "und") -> Cabanossi, Brot, Karotten
function splitRun(name, knownSet) {
  const words = name.split(/\s+/);
  if (words.length < 2) return [name];
  const isKnown = txt => variants(txt.toLowerCase()).some(v => knownSet.has(v));
  if (isKnown(name)) return [name];
  const segs = []; let anyKnown = false, i = 0, pending = [];
  while (i < words.length) {
    let took = 0;
    for (let len = Math.min(3, words.length - i); len >= 1; len--) {
      const txt = words.slice(i, i + len).join(' ');
      if (isKnown(txt)) { took = len; break; }
    }
    if (took) { anyKnown = true; segs.push([...pending, ...words.slice(i, i + took)].join(' ')); pending = []; i += took; continue; }
    if (ADJ.test(words[i]) && i < words.length - 1) { pending.push(words[i]); i++; continue; }
    segs.push([...pending, words[i]].join(' ')); pending = []; i++;
  }
  if (pending.length) segs.push(pending.join(' '));
  return anyKnown && segs.length > 1 ? segs : [name];
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function parseSpoken(text, knownNames = []) {
  let t = String(text).replace(/(\d),(\d)/g, '$1.$2').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return [];

  // Ganzer Text ist ein bekanntes Produkt?
  const exact = knownNames.find(n => n.toLowerCase() === t.toLowerCase());
  if (exact) return [{ name: exact, spec: null }];

  // Bekannte Namen mit Trennwörtern schützen
  const protectedNames = knownNames.filter(n => SEP.test(` ${n} `) || /\b(und|mit)\b/i.test(n))
    .sort((a, b) => b.length - a.length);
  const holders = [];
  for (const n of protectedNames) {
    const re = new RegExp(escapeRe(n), 'ig');
    t = t.replace(re, () => { holders.push(n); return `§${holders.length - 1}§`; });
  }

  const parts = t.split(new RegExp(SEP.source, 'ig')).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (let raw of parts) {
    raw = raw.replace(/§(\d+)§/g, (_, i) => holders[+i]);
    raw = raw.replace(/^(die|der|das|den|dem|ein paar|paar|einige)\s+/i, '').trim();
    let qty = null, unit = null;
    let mm = raw.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (mm) { qty = mm[1].replace('.', ','); raw = mm[2]; }
    else {
      mm = raw.match(/^(\S+)\s+(.*)$/);
      if (mm && NUM[mm[1].toLowerCase()] !== undefined) { qty = String(NUM[mm[1].toLowerCase()]); raw = mm[2]; }
    }
    const um = raw.match(UNIT);
    if (um && raw.length > um[0].length) { unit = um[0]; raw = raw.slice(um[0].length).trim(); }
    raw = raw.replace(/^(an|von)\s+/i, '').trim();
    if (!raw) continue;
    let spec = null;
    if (qty && unit) spec = `${qty} ${unit}`;
    else if (qty && qty !== '1') spec = `${qty} Stk.`;
    else if (unit) spec = `1 ${unit}`;
    const knownSet = new Set(knownNames.map(n => n.toLowerCase()));
    splitRun(raw, knownSet).forEach((seg, k) => {
      const name = seg.charAt(0).toUpperCase() + seg.slice(1);
      const known = knownNames.find(n => n.toLowerCase() === name.toLowerCase());
      out.push({ name: known || name, spec: k === 0 ? spec : null });
    });
  }
  return out;
}

module.exports = { parseSpoken };
