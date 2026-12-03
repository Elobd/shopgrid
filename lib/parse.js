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
    const name = raw.charAt(0).toUpperCase() + raw.slice(1);
    const known = knownNames.find(n => n.toLowerCase() === name.toLowerCase());
    out.push({ name: known || name, spec });
  }
  return out;
}

module.exports = { parseSpoken };
