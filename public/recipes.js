// ShopGrid – Rezepte (Startseite mit Woche, Geplant, Detail, Kochmodus, Link-Import, gelbe Rezept-Zutaten)
'use strict';

// ---------- Zustand ----------
let rxSearch = '', rxSearchOpen = false, rxMonth = 0;
const RX_TAGS = ['Frühstück', 'Süßspeise', 'Hauptgericht', 'Fleisch', 'Vegetarisch'];
const RX_NEU = 'Zuletzt hinzugefügt';
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const RX_SVG = {
  mc: '<svg class="ic" viewBox="0 0 24 24"><path d="M7 3.5h8l1.2 2.3H5.8z"/><path d="M6 5.8h10v6.2a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z"/><path d="M16 8h1.8a1.2 1.2 0 0 1 1.2 1.2v1.6a1.2 1.2 0 0 1-1.2 1.2H16"/><rect x="3.8" y="15" width="14.4" height="5.5" rx="1.6"/><circle cx="11" cy="17.8" r="1.1"/></svg>',
  heart: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  heartF: '<svg class="ic fill" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  clock: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  back: '<svg class="ic" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  link: '<svg class="ic" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  cart: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 5h2l2 10h10l2-7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>',
  cal: '<svg class="ic" viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  pot: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M2 10h20M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2"/></svg>',
  basket: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 9h16l-1.6 9.5a2 2 0 0 1-2 1.5H7.6a2 2 0 0 1-2-1.5z"/><path d="M8.5 9l3.5-5 3.5 5M9.5 13v3.5M14.5 13v3.5"/></svg>',
  people: '<svg class="ic" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/></svg>',
  screen: '<svg class="ic" viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>',
  more: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="5.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="18.5" r="1.3"/></svg>',
  drop: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  plus: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

// ---------- Hilfen ----------
const rxById = id => (S.recipes || []).find(r => r.id === id);
const rxPhoto = r => r && r.photo ? `/photos/${encodeURIComponent(r.photo)}` : '';
const rxBg = r => r && r.photo ? `background-image:url('${rxPhoto(r)}')` : '';
const ds = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ds(new Date());
const dayLabel = s => { if (!s) return 'ohne Datum'; const d = pd(s), t = today(); if (s === t) return 'Heute'; const tm = new Date(); tm.setDate(tm.getDate() + 1); if (s === ds(tm)) return 'Morgen'; return `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };
function avHTML(u, cls = '') {
  if (!u) return '';
  return `<span class="rav ${cls}" style="background-color:${u.color};${u.photo ? `background-image:url('/photos/${encodeURIComponent(u.photo)}')` : ''}" title="${esc(u.name)}">${u.photo ? '' : esc(initial(u.name))}</span>`;
}
const favUsers = r => (r.favs || []).map(userById).filter(Boolean);
const isMine = r => !!(me && (r.favs || []).includes(me.id));
const bothFav = r => S.users.length > 1 && S.users.every(u => (r.favs || []).includes(u.id));
function rxTabs() {
  // ♥ Beide zuerst, dann die angemeldete Person, dann die anderen; „Geplant“ ganz hinten (die Woche sieht man oben ohnehin)
  const us = [...S.users].sort((a, b) => (b.id === me?.id) - (a.id === me?.id));
  return [['beide', '♥ Beide'], ...us.map(u => ['u' + u.id, u.name]), ['mc', 'Monsieur Cuisine'], ['alle', 'Alle'], ['plan', 'Geplant']];
}
function rxTab() { const t = prefs.rtab || 'beide'; return rxTabs().some(x => x[0] === t) ? t : 'beide'; }
const fmtNum = v => { const r = Math.round(v * 100) / 100; const f = { 0.25: '¼', 0.5: '½', 0.75: '¾' }; const w = Math.floor(r), fr = Math.round((r - w) * 100) / 100; if (f[fr]) return (w ? w : '') + f[fr]; return String(r).replace('.', ','); };
function fmtAmount(a, unit) {
  if (a == null) return '';
  if (unit === 'g') return a >= 1000 ? fmtNum(a / 1000) + ' kg' : fmtNum(Math.round(a)) + ' g';
  if (unit === 'ml') return a >= 1000 ? fmtNum(a / 1000) + ' l' : fmtNum(Math.round(a)) + ' ml';
  if (unit === 'stk' || !unit) return fmtNum(a) + (a === 1 ? ' Stk' : ' Stk');
  return fmtNum(a) + ' ' + unit;
}
const RX_UNIT = { g: ['g', 1], kg: ['g', 1000], dag: ['g', 10], ml: ['ml', 1], l: ['ml', 1000], stk: ['stk', 1], 'stück': ['stk', 1] };
function rxPack(it) {
  const m = String(it && it.pack_size || '').replace(',', '.').match(/(\d+(?:\.\d+)?)\s*([a-zäöü]+)?/i);
  if (!m) return null;
  const u = RX_UNIT[(m[2] || 'stk').toLowerCase()]; if (!u) return null;
  return { qty: +m[1] * u[1], unit: u[0] };
}
function packsFor(it, amount, unit) {
  const p = rxPack(it);
  if (!p || amount == null || p.unit !== (unit || 'stk')) return null;
  return Math.max(1, Math.ceil(amount / p.qty - 1e-9));
}
// gelbe Einträge: je Produkt zusammengefasst
function rlistGroups() {
  const g = new Map();
  for (const r of S.rlist || []) {
    const it = itemById(r.item_id); if (!it) continue;
    if (!g.has(it.id)) g.set(it.id, { it, rows: [], recipes: [] });
    const x = g.get(it.id); x.rows.push(r);
    const rec = rxById(r.recipe_id); if (rec && !x.recipes.includes(rec.title)) x.recipes.push(rec.title);
  }
  for (const x of g.values()) {
    const sums = {}; for (const r of x.rows) if (r.amount != null) sums[r.unit || 'stk'] = (sums[r.unit || 'stk'] || 0) + r.amount;
    const p = rxPack(x.it);
    x.packs = p && sums[p.unit] ? Math.max(1, Math.ceil(sums[p.unit] / p.qty - 1e-9)) : 0;
    const keys = Object.keys(sums);
    x.label = x.packs ? `${x.packs} Pkg` : keys.length === 1 ? fmtAmount(sums[keys[0]], keys[0]) : '';
    x.sums = sums;
  }
  return [...g.values()];
}
const shortName = t => { const w = String(t).split(/\s+/); return w.length > 1 && t.length > 14 ? w.find(x => x.length > 3) || w[0] : t; };

// ---------- Startseite ----------
function renderRecipes(main) {
  const t = rxTab();
  let top = '';
  if (t === 'plan') top = monthHTML();
  else top = `<div class="rx-hd"><h2 id="rxWkTitle">${weekTitle(rxWeekOff)}</h2><div class="rx-hb">
      <button class="rx-ib" data-rx="search" title="Suchen">${RX_SVG.search}</button>
      <button class="rx-ib g" data-rx="import" title="Rezept per Link holen">${RX_SVG.link}</button></div></div>
    ${weekHTML()}${todayHTML()}`;
  main.innerHTML = `<div class="rx">${top}
    <div class="rx-tabs" id="rxTabs">${rxTabs().map(([k, n]) => `<button data-rtab="${k}" class="${k === t ? 'on' : ''}">${k === 'mc' ? RX_SVG.mc + 'MC' : esc(n)}</button>`).join('')}</div>
    <div class="rx-stage" id="rxStage"><div id="rxBody" class="rx-body">${rxBodyHTML(t)}</div></div></div>`;
  const on = $('#rxTabs .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  bindWeeks();
  if (rxSearchOpen && document.activeElement?.id !== 'rxQ' && rxFocus) { rxFocus = false; const q = $('#rxQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
let rxFocus = false;
function rxBodyHTML(t) {
  if (t === 'plan') return planBodyHTML();
  const list = rxFiltered(t);
  return `${rxSearchOpen ? `<div class="rx-search"><input id="rxQ" type="search" placeholder="Rezept suchen" value="${esc(rxSearch)}"></div>` : ''}
      <div class="rx-chips rx-filter">${['Alle', RX_NEU, ...RX_TAGS].map(c => `<button data-rfilter="${c}" class="${(prefs.rfilter || 'Alle') === c ? 'on' : ''}">${c === RX_NEU ? RX_SVG.clock : ''}${c}</button>`).join('')}</div>
      <div class="rx-cards">${list.length ? list.map(cardHTML).join('') : emptyHTML(t)}</div>`;
}
function rxFiltered(t) {
  let l = S.recipes || [];
  if (t === 'beide') l = l.filter(bothFav);
  else if (t === 'mc') l = l.filter(r => r.mc);
  else if (t.startsWith('u')) l = l.filter(r => (r.favs || []).includes(+t.slice(1)));
  const f = prefs.rfilter || 'Alle';
  if (f === RX_NEU) l = l.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id).slice(0, 20);
  else if (f !== 'Alle') l = l.filter(r => (r.tags || []).includes(f));
  const q = rxSearch.trim().toLowerCase(); if (q) l = l.filter(r => r.title.toLowerCase().includes(q));
  return l;
}
function emptyHTML(t) {
  if (!(S.recipes || []).length) return `<div class="rx-empty"><b>Noch keine Rezepte</b><p>Kopiere den Link eines Rezepts (z. B. von Chefkoch, Ichkoche oder Gutekueche) und füge ihn hier ein. Zutaten, Schritte und Foto werden automatisch übernommen.</p><button class="btn primary" data-rx="import">${RX_SVG.link} Rezept per Link holen</button></div>`;
  if (t === 'beide') return `<div class="rx-empty"><p>Hier erscheinen Rezepte, die ihr <b>beide</b> mit dem Herz markiert habt.</p></div>`;
  if (t.startsWith('u')) { const u = userById(+t.slice(1)); return `<div class="rx-empty"><p>${me && me.id === +t.slice(1) ? 'Markiere Rezepte mit dem Herz, dann erscheinen sie hier.' : `${esc(u ? u.name : '')} hat noch keine Lieblingsrezepte markiert.`}</p></div>`; }
  if (t === 'mc') return `<div class="rx-empty"><p>Noch keine Rezepte für den Monsieur Cuisine. Im Rezept unter ⋮ → Bearbeiten kannst du MC-Schritte eintragen.</p></div>`;
  return `<div class="rx-empty"><p>Nichts gefunden.</p></div>`;
}
function cardHTML(r) {
  const mine = isMine(r);
  return `<div class="rx-card" data-rid="${r.id}">
    <div class="th" style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</div>
    <div class="tx"><h4>${esc(r.title)}</h4>
      <div class="mt">${r.minutes ? `${RX_SVG.clock}${r.minutes} Min. · ` : ''}${esc((r.tags || []).join(' · '))}</div>
      <div class="bt">${r.mc ? `<span class="mcg">${RX_SVG.mc}MC</span>` : ''}<span class="avs">${favUsers(r).map(u => avHTML(u, 'sm')).join('')}</span></div></div>
    <button class="rx-heart${mine ? ' on' : ''}" data-rfav="${r.id}" title="${mine ? 'Aus meinen Favoriten nehmen' : 'Als meinen Favoriten markieren'}">${mine ? RX_SVG.heartF : RX_SVG.heart}</button>
  </div>`;
}
function weekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
const openPlans = () => (S.plan || []).filter(p => !p.cooked_at && rxById(p.recipe_id));
// Wochenstreifen: seitlich wischbar durch frühere und kommende Wochen (natives Scrollen, rastet pro Woche ein)
const WK_BACK = 4, WK_AHEAD = 12;
let rxWeekOff = 0;
function weekDaysHTML(off) {
  const st = weekStart(), t = today(); st.setDate(st.getDate() + off * 7);
  return `<div class="rx-week" data-woff="${off}">${[0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = new Date(st); d.setDate(st.getDate() + i); const s = ds(d);
    const ps = (S.plan || []).filter(p => p.day === s && rxById(p.recipe_id));
    const r = ps[0] && rxById(ps[0].recipe_id);
    return `<button class="wd${s === t ? ' on' : ''}${s < t ? ' past' : ''}" data-rday="${s}">${WD[d.getDay()]}<b>${d.getDate()}</b>${r ? `<i style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</i>${ps.length > 1 ? `<em>+${ps.length - 1}</em>` : ''}` : '<i class="e">+</i>'}</button>`;
  }).join('')}</div>`;
}
function weekHTML() {
  const offs = []; for (let o = -WK_BACK; o <= WK_AHEAD; o++) offs.push(o);
  return `<div class="rx-weeks" id="rxWeeks">${offs.map(weekDaysHTML).join('')}</div>`;
}
function weekTitle(off) {
  if (off === 0) return 'Diese Woche';
  if (off === 1) return 'Nächste Woche';
  if (off === -1) return 'Letzte Woche';
  const a = weekStart(); a.setDate(a.getDate() + off * 7); const b = new Date(a); b.setDate(a.getDate() + 6);
  return `${a.getDate()}.${a.getMonth() + 1}. – ${b.getDate()}.${b.getMonth() + 1}.`;
}
function bindWeeks() {
  const w = $('#rxWeeks'); if (!w) return;
  const W = () => w.clientWidth || 1;
  w.scrollLeft = (rxWeekOff + WK_BACK) * W();
  const h = $('#rxWkTitle'); if (h) h.textContent = weekTitle(rxWeekOff);
  let raf = 0;
  w.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const off = Math.round(w.scrollLeft / W()) - WK_BACK;
      if (off !== rxWeekOff) { rxWeekOff = off; const t = $('#rxWkTitle'); if (t) t.textContent = weekTitle(off); }
    });
  }, { passive: true });
}
function nextPlan() {
  const t = today(), ps = openPlans();
  return ps.filter(p => p.day === t)[0] || ps.filter(p => p.day && p.day > t).sort((a, b) => a.day.localeCompare(b.day))[0] || ps.filter(p => !p.day)[0] || null;
}
function todayHTML() {
  const p = nextPlan(); if (!p) return '';
  const r = rxById(p.recipe_id);
  const lab = p.day ? (p.day === today() ? 'Heute' : dayLabel(p.day)) : 'Als Nächstes';
  return `<div class="rx-today" data-rid="${r.id}" data-plan="${p.id}" style="${rxBg(r)}"><div class="tt"><small>${lab}</small><h3>${esc(r.title)}</h3>${r.minutes ? `<p>${r.minutes} Min.</p>` : ''}</div>
    <button class="go" data-rcook="${r.id}">${RX_SVG.screen} Kochen</button></div>`;
}
const MONTHS = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function monthHTML() {
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + rxMonth);
  const y = base.getFullYear(), m = base.getMonth();
  const first = new Date(y, m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const last = new Date(y, m + 1, 0); const t = today();
  const cells = []; const d = new Date(start);
  while (d <= last || cells.length % 7) {
    const s = ds(d), ps = (S.plan || []).filter(p => p.day === s && rxById(p.recipe_id)), r = ps[0] && rxById(ps[0].recipe_id);
    cells.push(`<button class="mc${d.getMonth() !== m ? ' x' : ''}${s === t ? ' t' : ''}${r ? ' hp' : ''}${ps.length && ps.every(p => p.cooked_at) ? ' done' : ''}" data-rday="${s}">${r ? `<i style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</i>` : ''}<b class="dn">${d.getDate()}</b>${ps.length > 1 ? `<em>+${ps.length - 1}</em>` : ''}</button>`);
    d.setDate(d.getDate() + 1);
  }
  return `<div class="rx-hd"><h2>Geplant</h2><div class="rx-hb"><button class="rx-ib" data-rmonth="-1">‹</button><button class="rx-ib" data-rmonth="1">›</button><button class="rx-ib g" data-rx="import" title="Rezept per Link holen">${RX_SVG.link}</button></div></div>
    <div class="rx-mlab">${MONTHS[m]} ${y}${rxMonth ? ' <button class="rx-link" data-rmonth="0">Heute</button>' : ''}</div>
    <div class="rx-month">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(x => `<span class="h">${x}</span>`).join('')}${cells.join('')}</div>`;
}
function planRowHTML(p, withDate) {
  const r = rxById(p.recipe_id); if (!r) return '';
  const n = (S.rlist || []).filter(x => x.plan_id === p.id).length;
  return `<div class="rx-prow" data-rid="${r.id}" data-plan="${p.id}"><div class="ph" style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</div>
    <p>${esc(r.title)}<small>${withDate ? esc(dayLabel(p.day)) + ' · ' : ''}${n ? `${n} Zutaten auf der Liste` : 'keine Zutaten auf der Liste'}</small></p>
    <button class="ck" data-rdate="${p.id}">${RX_SVG.cal} ${withDate ? 'Ändern' : 'Datum'}</button></div>`;
}
function planBodyHTML() {
  const ps = openPlans(), t = today();
  const undated = ps.filter(p => !p.day), coming = ps.filter(p => p.day && p.day >= t).sort((a, b) => a.day.localeCompare(b.day));
  const old = ps.filter(p => p.day && p.day < t);
  const seen = new Set(), cooked = (S.plan || []).filter(p => p.cooked_at && rxById(p.recipe_id)).sort((a, b) => b.cooked_at.localeCompare(a.cooked_at)).filter(p => !seen.has(p.recipe_id) && seen.add(p.recipe_id)).slice(0, 8);
  let h = '';
  if (undated.length) h += `<div class="rx-sec">Noch ohne Datum</div>${undated.map(p => planRowHTML(p)).join('')}`;
  if (coming.length || old.length) h += `<div class="rx-sec">Geplant</div>${[...old, ...coming].map(p => planRowHTML(p, true)).join('')}`;
  if (!undated.length && !coming.length && !old.length) h += `<div class="rx-empty"><p>Noch nichts geplant. Öffne ein Rezept und tippe auf <b>Zur Einkaufsliste</b> oder auf ein Datum, dann steht es hier.</p></div>`;
  if (cooked.length) h += `<div class="rx-sec">Zuletzt gekocht</div>${cooked.map(p => { const r = rxById(p.recipe_id); const d = new Date(p.cooked_at.replace(' ', 'T') + 'Z');
    return `<div class="rx-prow" data-rid="${r.id}"><div class="ph" style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</div><p>${esc(r.title)}<small>${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}. · gekocht ✓</small></p><button class="again" data-ragain="${r.id}">Nochmal +</button></div>`; }).join('')}`;
  return h;
}

// ---------- Aktionen ----------
async function toggleFav(id) {
  const r = rxById(id); if (!r) return;
  if (!me) return userSheet(true);
  const on = !isMine(r);
  r.favs = on ? [...(r.favs || []), me.id] : (r.favs || []).filter(x => x !== me.id);
  render(); rxDetailUpdate();
  try { await req('PUT', `/api/recipes/${id}/fav`, { user_id: me.id, on, tok: me.tok }); }
  catch (e) {
    if (e.status === 403) { // anderes Gerät/Profil ohne gültigen PIN → zurücknehmen und PIN fragen
      r.favs = !on ? [...(r.favs || []), me.id] : (r.favs || []).filter(x => x !== me.id); render(); rxDetailUpdate();
      if (await unlockAs(me.id)) return toggleFav(id);
      return;
    }
    if (e.status) { toast(e.message); return refresh(); }
    outbox.push({ method: 'PUT', url: `/api/recipes/${id}/fav`, body: { user_id: me.id, on, tok: me.tok } }); store.set('sg_outbox', outbox); setOffline(true);
  }
}
async function addRecipeToList(id, servings, day) {
  const r = rxById(id); if (!r) return;
  try {
    const j = await req('POST', '/api/plan', { recipe_id: id, servings, day: day || null, list: true, user_id: me?.id });
    await refresh();
    toast(j.items ? `${j.items} Zutaten für „${r.title}“ auf der Liste` : `„${r.title}“ ist im Plan – alles andere hast du schon`, day ? null : 'Datum wählen', () => dateSheet({ planId: j.id }));
  } catch (e) { toast(e.status ? e.message : 'Keine Verbindung zur NAS'); }
}
async function cookAgain(id) { addRecipeToList(id, rxById(id)?.servings); }
// Datum wählen: für einen Plan-Eintrag oder für ein Rezept (legt den Eintrag an)
function dateSheet({ planId, recipeId, servings }) {
  const p = planId && (S.plan || []).find(x => x.id === planId);
  const r = rxById(p ? p.recipe_id : recipeId); if (!r) return;
  const days = []; const d = new Date(); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 21; i++) { const x = new Date(d); x.setDate(d.getDate() + i); days.push(ds(x)); }
  openSheet(`<h2>Wann kochen wir „${esc(r.title)}“?</h2>
    ${p ? '' : `<label class="rx-sw"><input type="checkbox" id="rxDList" checked><span></span> Zutaten auf die Einkaufsliste</label>`}
    <div class="rx-days">${days.map(s => { const x = pd(s); return `<button data-pday="${s}" class="${p && p.day === s ? 'on' : ''}"><small>${s === days[0] ? 'Heute' : s === days[1] ? 'Morgen' : WD[x.getDay()]}</small><b>${x.getDate()}.${x.getMonth() + 1}.</b></button>`; }).join('')}</div>
    <div class="actions">${p ? `<button class="btn wide" data-pday="">Ohne Datum</button><button class="btn danger-solid wide" data-pdel>Aus dem Plan nehmen</button>` : ''}</div>`);
  const sh = $('#sheet');
  sh.querySelectorAll('[data-pday]').forEach(b => b.onclick = async () => {
    const day = b.dataset.pday || null; closeSheet();
    if (p) { await send('PATCH', `/api/plan/${p.id}`, { day }); refresh(); toast(day ? `„${r.title}“ für ${dayLabel(day)} geplant` : 'Datum entfernt'); }
    else if ($('#rxDList') && !$('#rxDList').checked) { await send('POST', '/api/plan', { recipe_id: r.id, servings: servings || r.servings, day, user_id: me?.id }); refresh(); toast(`„${r.title}“ für ${dayLabel(day)} geplant`); }
    else addRecipeToList(r.id, servings || r.servings, day);
  });
  const del = sh.querySelector('[data-pdel]');
  if (del) del.onclick = async () => {
    const n = (S.rlist || []).filter(x => x.plan_id === p.id).length;
    if (!(await askYesNo(n ? `„${r.title}“ aus dem Plan nehmen? Die ${n} gelben Zutaten verschwinden von der Einkaufsliste.` : `„${r.title}“ aus dem Plan nehmen?`))) return;
    closeSheet(); await send('DELETE', `/api/plan/${p.id}`); refresh();
  };
}
// Tag im Wochenstreifen/Kalender antippen
function dayTap(s) {
  const ps = (S.plan || []).filter(p => p.day === s && rxById(p.recipe_id));
  if (ps.length === 1) return openRecipe(ps[0].recipe_id);
  const pick = (S.recipes || []).slice().sort((a, b) => (isMine(b) - isMine(a)) || (bothFav(b) - bothFav(a)));
  openSheet(`<h2>${esc(dayLabel(s))}${s.length ? ` · ${pd(s).getDate()}.${pd(s).getMonth() + 1}.` : ''}</h2>
    ${ps.length ? `<p class="meta">Geplant:</p>${ps.map(p => { const r = rxById(p.recipe_id); return `<button class="rx-pick" data-open="${r.id}"><i style="${rxBg(r)}"></i>${esc(r.title)}${p.cooked_at ? ' ✓' : ''}</button>`; }).join('')}` : ''}
    <p class="meta">${pick.length ? 'Rezept für diesen Tag wählen – die Zutaten kommen auf die Einkaufsliste:' : 'Noch keine Rezepte vorhanden.'}</p>
    ${pick.map(r => `<button class="rx-pick" data-pick="${r.id}"><i style="${rxBg(r)}"></i>${esc(r.title)}${isMine(r) ? ' <span class="hm">♥</span>' : ''}</button>`).join('')}
    ${pick.length ? '' : `<button class="btn primary block" data-imp>Rezept per Link holen</button>`}`);
  const sh = $('#sheet');
  sh.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { closeSheet(); openRecipe(+b.dataset.open); });
  sh.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { closeSheet(); addRecipeToList(+b.dataset.pick, rxById(+b.dataset.pick).servings, s); });
  const im = sh.querySelector('[data-imp]'); if (im) im.onclick = () => { closeSheet(); openImport(); };
}

// ---------- Ereignisse Startseite ----------
main.addEventListener('click', ev => {
  if (tab !== 'recipes') return;
  const g = ev.target.closest('[data-rtab]'); if (g) { prefs.rtab = g.dataset.rtab; savePrefs(); return render(); }
  const f = ev.target.closest('[data-rfilter]'); if (f) { prefs.rfilter = f.dataset.rfilter; savePrefs(); return render(); }
  const fav = ev.target.closest('[data-rfav]'); if (fav) { ev.stopPropagation(); return toggleFav(+fav.dataset.rfav); }
  const ck = ev.target.closest('[data-rcook]'); if (ck) { ev.stopPropagation(); return openCook(+ck.dataset.rcook); }
  const dt = ev.target.closest('[data-rdate]'); if (dt) { ev.stopPropagation(); return dateSheet({ planId: +dt.dataset.rdate }); }
  const ag = ev.target.closest('[data-ragain]'); if (ag) { ev.stopPropagation(); return cookAgain(+ag.dataset.ragain); }
  const dy = ev.target.closest('[data-rday]'); if (dy) return dayTap(dy.dataset.rday);
  const mo = ev.target.closest('[data-rmonth]'); if (mo) { rxMonth = +mo.dataset.rmonth ? rxMonth + +mo.dataset.rmonth : 0; return render(); }
  const a = ev.target.closest('[data-rx]');
  if (a) {
    if (a.dataset.rx === 'import') return openImport();
    if (a.dataset.rx === 'search') { rxSearchOpen = !rxSearchOpen; if (!rxSearchOpen) rxSearch = ''; rxFocus = rxSearchOpen; return render(); }
    if (a.dataset.rx === 'me') { tab = 'settings'; return render(); }
  }
  const c = ev.target.closest('[data-rid]'); if (c) return openRecipe(+c.dataset.rid);
});
main.addEventListener('input', ev => { if (ev.target.id === 'rxQ') { rxSearch = ev.target.value; const l = rxFiltered(rxTab()); $('.rx-cards').innerHTML = l.length ? l.map(cardHTML).join('') : emptyHTML(rxTab()); } });
// Wischen links/rechts wechselt den Reiter – wie ein Karussell: die Nachbarseite fährt mit dem Finger mit
(() => {
  let g = null; // laufende Geste
  const W = () => ($('#rxStage') || main).clientWidth || innerWidth;
  const ease = 'cubic-bezier(.2,.8,.2,1)';
  main.addEventListener('touchstart', e => {
    g = null;
    if (tab !== 'recipes' || e.touches.length !== 1 || document.querySelector('.rv') || e.target.closest('.rx-chips, input, .rx-tabs, .rx-weeks, .rx-month')) return;
    const tb = $('#rxTabs'); if (!tb || e.touches[0].clientY < tb.getBoundingClientRect().bottom) return;
    const b = $('#rxBody'); if (!b || b._busy) return;
    g = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, t0: performance.now(), dx: 0, axis: null, lx: e.touches[0].clientX, lt: performance.now(), v: 0 };
  }, { passive: true });
  main.addEventListener('touchmove', e => {
    if (!g) return;
    const x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - g.x0, dy = y - g.y0;
    if (!g.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (g.axis === 'y') { g = null; return; }
      // Nachbarseiten vorbereiten
      const tabs = rxTabs().map(t => t[0]), i = tabs.indexOf(rxTab());
      g.tabs = tabs; g.i = i; g.w = W();
      const st = $('#rxStage'), b = $('#rxBody');
      st.classList.add('moving');
      g.b = b; g.st = st; g.side = {};
      for (const d of [-1, 1]) {
        const k = tabs[i + d]; if (!k) continue;
        const gh = document.createElement('div'); gh.className = 'rx-body rx-ghost'; gh.innerHTML = rxBodyHTML(k);
        st.appendChild(gh); g.side[d] = gh;
      }
      st.style.minHeight = Math.max(b.offsetHeight, ...Object.values(g.side).map(x => x.offsetHeight)) + 'px';
    }
    e.preventDefault();
    const now = performance.now(); g.v = (x - g.lx) / Math.max(1, now - g.lt); g.lx = x; g.lt = now;
    const edge = (dx > 0 && !g.side[-1]) || (dx < 0 && !g.side[1]);
    g.dx = edge ? dx / 3 : dx; // am Rand nur federn
    paint(g, g.dx);
  }, { passive: false });
  function paint(G, dx) {
    G.b.style.transform = `translate3d(${dx}px,0,0)`;
    if (G.side[-1]) G.side[-1].style.transform = `translate3d(${dx - G.w}px,0,0)`;
    if (G.side[1]) G.side[1].style.transform = `translate3d(${dx + G.w}px,0,0)`;
  }
  function finish(e) {
    if (!g || g.axis !== 'x') { g = null; return; }
    const G = g; g = null;
    const dir = (G.dx < -G.w * 0.22 || G.v < -0.45) && G.side[1] ? 1 : (G.dx > G.w * 0.22 || G.v > 0.45) && G.side[-1] ? -1 : 0;
    const target = -dir * G.w, dur = REDUCED.matches ? 0 : Math.min(260, Math.max(140, Math.abs(target - G.dx) / G.w * 320));
    G.b._busy = true;
    const els = [G.b, G.side[-1], G.side[1]].filter(Boolean);
    els.forEach(el => { el.style.transition = `transform ${dur}ms ${ease}`; });
    if (dir) document.querySelectorAll('#rxTabs button').forEach(bt => bt.classList.toggle('on', bt.dataset.rtab === G.tabs[G.i + dir]));
    requestAnimationFrame(() => paint(G, target));
    setTimeout(() => {
      G.b._busy = false;
      if (dir) { prefs.rtab = G.tabs[G.i + dir]; savePrefs(); const y = scrollY; render(); scrollTo(0, Math.min(y, document.documentElement.scrollHeight)); }
      else { els.forEach(el => { el.style.transition = ''; el.style.transform = ''; }); G.st.querySelectorAll('.rx-ghost').forEach(x => x.remove()); G.st.classList.remove('moving'); G.st.style.minHeight = ''; }
    }, dur + 20);
  }
  main.addEventListener('touchend', finish, { passive: true });
  main.addEventListener('touchcancel', finish, { passive: true });
})();

// ---------- Ebenen (Detail, Kochmodus, Import): schließen mit Zurück-Geste nach unten ----------
function rvOpen(cls) {
  const el = document.createElement('div'); el.className = 'rv ' + cls;
  document.body.appendChild(el);
  if (!REDUCED.matches) el.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
  el._close = () => {
    if (el.classList.contains('closing')) return;
    el.classList.add('closing'); if (el._onclose) el._onclose();
    if (REDUCED.matches) return el.remove();
    el.animate([{ transform: 'none' }, { transform: `translateY(${innerHeight}px)` }], { duration: 260, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' }).onfinish = () => el.remove();
  };
  return el;
}

// ---------- Rezept-Detail ----------
const RCACHE = store.get('sg_rc', {});
async function loadRecipe(id) {
  const s = rxById(id), key = s ? (s.updated_at || s.created_at) : '';
  if (RCACHE[id] && RCACHE[id].k === key) return RCACHE[id].r;
  try {
    const r = await req('GET', `/api/recipes/${id}`);
    RCACHE[id] = { k: key, r };
    const ids = Object.keys(RCACHE); if (ids.length > 40) delete RCACHE[ids[0]];
    store.set('sg_rc', RCACHE);
    return r;
  } catch { return RCACHE[id] ? RCACHE[id].r : null; }
}
let rxDet = null; // { el, id, r, servings, pane }
async function openRecipe(id, pane = 0) {
  const s = rxById(id); if (!s) return;
  const el = rvOpen('rv-detail');
  rxDet = { el, id, r: null, servings: s.servings || 4, pane };
  el._onclose = () => { if (rxDet && rxDet.el === el) rxDet = null; };
  el.innerHTML = detailHTML(s, null);
  const r = await loadRecipe(id);
  if (!rxDet || rxDet.el !== el) return;
  if (!r) { toast('Rezept konnte nicht geladen werden'); return el._close(); }
  rxDet.r = r; rxDet.servings = r.servings || 4;
  drawDetail();
  if (pane) setTimeout(() => goPane(pane, true), 30);
  bindDetail(el);
}
function drawDetail() {
  if (!rxDet) return;
  const el = rxDet.el, sc = el.scrollTop, panes = el.querySelector('.rx-panes'), px = panes ? panes.scrollLeft : 0;
  el.innerHTML = detailHTML(rxById(rxDet.id) || rxDet.r, rxDet.r);
  el.scrollTop = sc; const np = el.querySelector('.rx-panes'); if (np) np.scrollLeft = px;
  syncPaneTabs();
}
function rxDetailUpdate() { if (rxDet && rxDet.r) { const s = rxById(rxDet.id); if (!s) return rxDet.el._close(); drawDetail(); } }
function planOf(id) { return openPlans().filter(p => p.recipe_id === id).sort((a, b) => (a.day || '9').localeCompare(b.day || '9'))[0]; }
function ingRowHTML(i, k) {
  const it = i.item_id && itemById(i.item_id);
  const pan = it && (S.pantry || []).includes(it.id);
  const always = /^(wasser|leitungswasser|eiswasser)$/i.test(i.name || '');
  const amt = i.amount != null ? i.amount * k : null;
  const n = it && !pan ? packsFor(it, amt, i.unit) : null;
  const sub = pan || always ? '✓ hab ich immer' : n ? `→ ${n} Pkg à ${esc(it.pack_size)}` : i.note ? esc(i.note) : '';
  return `<button class="rx-ing${pan || always ? ' vor' : ''}" data-ping="${i.id}">
    <span class="ii">${it ? iconHTML(it.icon) : RX_SVG.basket}</span>
    <span class="in">${esc(i.name)}${sub ? `<small>${sub}</small>` : ''}</span>
    <span class="ia">${amt != null ? fmtAmount(amt, i.unit) : ''}</span></button>`;
}
function mcPills(t) {
  const out = [];
  const tm = t.match(/(\d+(?:[.,]\d+)?)\s*(Sek\.?|Sekunden|Min\.?|Minuten|Std\.?|Stunden)/i); if (tm) out.push(`${tm[1]} ${/^s/i.test(tm[2]) ? (/^st/i.test(tm[2]) ? 'Std.' : 'Sek.') : 'Min.'}`);
  const tp = t.match(/(\d{2,3})\s*°\s*C?/); if (tp) out.push(`${tp[1]} °C`);
  if (/linkslauf|linkslauf|gegen den uhrzeigersinn/i.test(t)) out.push('↺ Linkslauf');
  const st = t.match(/Stufe\s*(\d+(?:[.,]\d)?|Turbo)/i); if (st) out.push(`Stufe ${st[1]}`);
  if (/turbo/i.test(t) && !st) out.push('Turbo');
  return out;
}
function timePill(t) { const tm = t.match(/(\d+(?:[.,]\d+)?)\s*(Min\.?|Minuten|Std\.?|Stunden)\b/i); return tm ? `<i class="tm">⏱ ${tm[1]} ${/^st/i.test(tm[2]) ? 'Std.' : 'Min.'}</i>` : ''; }
function detailHTML(s, r) {
  const mine = isMine(s), mc = r && r.mc_steps.length, k = r ? rxDet.servings / (r.servings || 4) : 1;
  const p = planOf(s.id);
  const nAdd = r ? r.ingredients.filter(i => !(i.item_id && (S.pantry || []).includes(i.item_id)) && !/^(wasser|leitungswasser|eiswasser)$/i.test(i.name || '')).length : 0;
  return `<div class="rx-hero" style="${rxBg(s)}">${s.photo ? '' : RX_SVG.pot}
      <div class="tb"><button class="cb" data-d="close" aria-label="Zurück">${RX_SVG.back}</button>
        <span class="r"><button class="cb${mine ? ' fav' : ''}" data-d="fav" title="Mein Favorit">${mine ? RX_SVG.heartF : RX_SVG.heart}</button><button class="cb" data-d="more" title="Mehr">${RX_SVG.more}</button></span></div>
      <div class="tt"><h1>${esc(s.title)}</h1><p>${s.minutes ? `${s.minutes} Min. · ` : ''}${(r ? r.servings : s.servings) || 4} Portionen${s.mc ? ` · ${RX_SVG.mc} MC möglich` : ''}</p>
        <div class="avs">${favUsers(s).map(u => avHTML(u, 'sm')).join('')}</div></div></div>
    <div class="rx-sheet">
      <div class="rx-seg" id="rxSeg"><button data-pane="0" class="on">${RX_SVG.basket}<em>Zutaten</em></button><button data-pane="1">${RX_SVG.pot}<em>Zubereitung</em></button>${mc ? `<button data-pane="2">${RX_SVG.mc}<em>M. Cuisine</em></button>` : ''}</div>
      ${!r ? '<div class="rx-empty"><p>Wird geladen …</p></div>' : `<div class="rx-panes">
        <section class="pane">
          <div class="rx-port"><span>${RX_SVG.people} Portionen</span><span class="stp"><button data-d="minus">−</button><em>${rxDet.servings}</em><button data-d="plus">+</button></span></div>
          ${r.ingredients.map(i => ingRowHTML(i, k)).join('') || '<div class="rx-empty"><p>Keine Zutaten eingetragen.</p></div>'}
          <p class="rx-hint">Zutat antippen = „hab ich immer“ ein/aus (gilt für alle Rezepte).</p>
        </section>
        <section class="pane">
          <div class="rx-chips2"><button class="y" data-d="date">${RX_SVG.cal} ${p && p.day ? esc(dayLabel(p.day)) + ' geplant' : p ? 'Datum wählen' : 'Datum planen'}</button><button data-d="cook">${RX_SVG.screen} Kochmodus</button></div>
          ${r.steps.length ? `<div class="rx-steps">${r.steps.map((t, n) => `<div class="st"><span class="sn">${n + 1}</span><div><p>${esc(t)}</p>${timePill(t) ? `<div class="mp">${timePill(t)}</div>` : ''}</div></div>`).join('')}</div>`
            : `<div class="rx-empty"><p>${mc ? 'Für dieses Rezept gibt es nur die Zubereitung mit dem Monsieur Cuisine – einfach weiterwischen.' : 'Noch keine Zubereitung eingetragen (⋮ → Bearbeiten).'}</p></div>`}
          ${r.source_url ? `<p class="rx-hint">Quelle: <a href="${esc(r.source_url)}" target="_blank" rel="noopener">${esc(r.source_url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a></p>` : ''}
        </section>
        ${mc ? `<section class="pane">
          <div class="rx-port"><span>${RX_SVG.mc} Monsieur Cuisine Smart</span></div>
          <div class="rx-steps mcs">${r.mc_steps.map((t, n) => `<div class="st"><span class="sn">${n + 1}</span><div><p>${esc(t)}</p>${mcPills(t).length ? `<div class="mp">${mcPills(t).map(x => `<i>${x}</i>`).join('')}</div>` : ''}</div></div>`).join('')}</div>
          <button class="btn primary block rx-cookbtn" data-d="cookmc">${RX_SVG.screen} Kochmodus starten</button>
        </section>` : ''}
      </div>`}
    </div>
    ${r ? `<div class="rx-addbar"><button class="rx-add" data-d="add">${RX_SVG.cart}<span>Zur Einkaufsliste<small>${nAdd} Zutaten · ${rxDet.servings} Portionen</small></span></button></div>` : ''}`;
}
function syncPaneTabs() {
  if (!rxDet) return;
  const panes = rxDet.el.querySelector('.rx-panes'); if (!panes) return;
  const i = Math.round(panes.scrollLeft / Math.max(1, panes.clientWidth));
  rxDet.pane = i;
  rxDet.el.querySelectorAll('#rxSeg [data-pane]').forEach(b => b.classList.toggle('on', +b.dataset.pane === i));
  const bar = rxDet.el.querySelector('.rx-addbar'); if (bar) bar.classList.toggle('hide', i !== 0);
  // Höhe an den sichtbaren Reiter anpassen
  const sec = panes.children[i]; if (sec) panes.style.height = sec.scrollHeight + 'px';
}
function goPane(i, instant) {
  const panes = rxDet && rxDet.el.querySelector('.rx-panes'); if (!panes) return;
  panes.scrollTo({ left: i * panes.clientWidth, behavior: instant || REDUCED.matches ? 'auto' : 'smooth' });
  setTimeout(syncPaneTabs, instant ? 0 : 350);
}
function bindDetail(el) {
  el.addEventListener('scroll', ev => { if (ev.target.classList && ev.target.classList.contains('rx-panes')) { clearTimeout(el._st); el._st = setTimeout(syncPaneTabs, 60); } }, true);
  el.addEventListener('click', async ev => {
    if (!rxDet || rxDet.el !== el) return;
    const pb = ev.target.closest('[data-pane]'); if (pb) return goPane(+pb.dataset.pane);
    const ing = ev.target.closest('[data-ping]');
    if (ing) {
      const i = rxDet.r.ingredients.find(x => x.id === +ing.dataset.ping); if (!i) return;
      const on = !(i.item_id && (S.pantry || []).includes(i.item_id));
      try {
        const j = await req('PUT', '/api/pantry', { item_id: i.item_id, name: i.name, on });
        if (!i.item_id) { i.item_id = j.item_id; delete RCACHE[rxDet.id]; }
        await refresh();
        toast(on ? `${i.name}: hab ich immer ✓ – kommt bei keinem Rezept mehr auf die Liste` : `${i.name} kommt wieder auf die Liste`);
      } catch { toast('Keine Verbindung zur NAS'); }
      return;
    }
    const a = ev.target.closest('[data-d]')?.dataset.d; if (!a) return;
    const r = rxDet.r, s = rxById(rxDet.id);
    if (a === 'close') return el._close();
    if (a === 'fav') return toggleFav(rxDet.id);
    if (a === 'more') return moreSheet(rxDet.id);
    if (!r) return;
    if (a === 'minus' || a === 'plus') { rxDet.servings = Math.max(1, Math.min(20, rxDet.servings + (a === 'plus' ? 1 : -1))); return drawDetail(); }
    if (a === 'add') return addRecipeToList(rxDet.id, rxDet.servings);
    if (a === 'date') { const p = planOf(rxDet.id); return dateSheet(p ? { planId: p.id } : { recipeId: rxDet.id, servings: rxDet.servings }); }
    if (a === 'cook') return openCook(rxDet.id, r.steps.length ? 'normal' : 'mc', rxDet.servings);
    if (a === 'cookmc') return openCook(rxDet.id, 'mc', rxDet.servings);
  });
  setTimeout(syncPaneTabs, 50);
}
function moreSheet(id) {
  const s = rxById(id); if (!s) return;
  openSheet(`<h2>${esc(s.title)}</h2>
    <button class="btn block rx-mb" data-m="edit">✏️ Bearbeiten</button>
    <button class="btn block rx-mb" data-m="date">📅 Datum planen</button>
    ${s.source_url ? `<a class="btn block rx-mb" href="${esc(s.source_url)}" target="_blank" rel="noopener">🔗 Original-Rezept öffnen</a>` : ''}
    <button class="btn danger-solid block rx-mb" data-m="del">Rezept löschen</button>`);
  $('#sheet').querySelectorAll('[data-m]').forEach(b => b.onclick = async () => {
    const m = b.dataset.m;
    if (m === 'edit') return editSheet(id);
    if (m === 'date') { const p = planOf(id); return dateSheet(p ? { planId: p.id } : { recipeId: id, servings: rxDet ? rxDet.servings : s.servings }); }
    if (m === 'del') {
      if (!(await askYesNo(`„${s.title}“ wirklich löschen? Geplante Termine und gelbe Zutaten werden mit entfernt.`))) return;
      closeSheet(); await send('DELETE', `/api/recipes/${id}`); if (rxDet && rxDet.id === id) rxDet.el._close(); refresh();
    }
  });
}
// ---------- Bearbeiten / selbst eintippen ----------
async function editSheet(id, draft) {
  const r = id ? await loadRecipe(id) : (draft || { title: '', servings: 4, minutes: null, tags: [], mc: 0, ingredients: [], steps: [], mc_steps: [], favs: me ? [me.id] : [] });
  if (!r) return toast('Rezept konnte nicht geladen werden');
  const s = id && rxById(id);
  let tags = [...(r.tags || [])], mc = !!r.mc;
  openSheet(`<h2>${id ? 'Rezept bearbeiten' : 'Rezept selbst eintippen'}</h2>
    ${id ? `<div class="rx-photo-edit"><button type="button" class="recipe-pic" data-recipe="${id}" style="${rxBg(s)}" title="Foto antippen zum Ändern · am PC Bild hierher ziehen">${s && s.photo ? '' : '📷'}</button><p class="meta">Foto antippen zum Ändern.<br>Am PC: Bild hierher ziehen.</p></div>` : `<label class="field"><span>Foto (Bildadresse, optional)</span><input id="eImg" placeholder="https://…"></label>`}
    <label class="field"><span>Titel</span><input id="eTitle" value="${esc(r.title)}"></label>
    <div class="rx-2col"><label class="field"><span>Minuten</span><input id="eMin" inputmode="numeric" value="${r.minutes || ''}"></label>
      <label class="field"><span>Portionen</span><input id="eServ" inputmode="numeric" value="${r.servings || 4}"></label></div>
    <div class="field"><span>Kategorien</span><div class="rx-chips rx-tagpick">${RX_TAGS.map(t => `<button type="button" data-etag="${t}" class="${tags.includes(t) ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <label class="rx-sw"><input type="checkbox" id="eMc"${mc ? ' checked' : ''}><span></span> Geht mit dem Monsieur Cuisine</label>
    <label class="field"><span>Zutaten (eine pro Zeile, z. B. „500 g Faschiertes“)</span><textarea id="eIng" rows="8">${esc((r.ingredients || []).map(i => i.text || i.name).join('\n'))}</textarea></label>
    <label class="field"><span>Zubereitung (ein Schritt pro Zeile)</span><textarea id="eSteps" rows="6">${esc((r.steps || []).join('\n'))}</textarea></label>
    <label class="field"><span>Monsieur-Cuisine-Schritte (ein Schritt pro Zeile, z. B. „Zwiebel zerkleinern 5 Sek./Stufe 5“)</span><textarea id="eMcs" rows="5">${esc((r.mc_steps || []).join('\n'))}</textarea></label>
    <button class="btn primary block" data-esave>Speichern</button>`);
  const sh = $('#sheet');
  sh.querySelectorAll('[data-etag]').forEach(b => b.onclick = () => { const t = b.dataset.etag; tags = tags.includes(t) ? tags.filter(x => x !== t) : [...tags, t]; b.classList.toggle('on'); });
  const pic = sh.querySelector('.recipe-pic'); if (pic) pic.onclick = () => pickPhoto({ url: `/api/recipes/${id}/photo`, recipe: id });
  sh.querySelector('[data-esave]').onclick = async () => {
    const body = { title: $('#eTitle').value.trim(), minutes: +$('#eMin').value || null, servings: +$('#eServ').value || 4, tags, mc: $('#eMc').checked ? 1 : 0,
      ingredients_text: $('#eIng').value, steps: $('#eSteps').value, mc_steps: $('#eMcs').value, user_id: me?.id, tok: me?.tok };
    if (!body.title) return $('#eTitle').focus();
    if (!id) { body.favs = r.favs || (me ? [me.id] : []); body.photo_url = ($('#eImg') && $('#eImg').value.trim()) || r.photo_url || null; body.source_url = r.source_url || null; }
    try {
      const j = await req(id ? 'PUT' : 'POST', id ? `/api/recipes/${id}` : '/api/recipes', body);
      delete RCACHE[j.id]; closeSheet(); await refresh();
      if (id && rxDet && rxDet.id === id) { rxDet.r = await loadRecipe(id); rxDet.servings = rxDet.r.servings; drawDetail(); }
      else if (!id) { closeImport(); openRecipe(j.id); }
      toast('Rezept gespeichert');
    } catch (e) { toast(e.status ? e.message : 'Keine Verbindung zur NAS'); }
  };
}

// ---------- Kochmodus ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); return true; }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
  return false;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && document.querySelector('.rv-cook:not(.closing)')) keepAwake(true); });
async function openCook(id, mode, servings) {
  const r = await loadRecipe(id); if (!r) return toast('Rezept konnte nicht geladen werden');
  if (!mode) mode = r.steps.length ? 'normal' : 'mc';
  const steps = mode === 'mc' && r.mc_steps.length ? r.mc_steps : r.steps.length ? r.steps : r.mc_steps;
  if (!steps.length) return toast('Für dieses Rezept ist noch keine Zubereitung eingetragen');
  const isMc = steps === r.mc_steps;
  const k = (servings || r.servings) / (r.servings || 4);
  const el = rvOpen('rv-cook');
  let i = 0, timer = null, left = 0, awake = await keepAwake(true);
  el._onclose = () => { clearInterval(timer); keepAwake(false); };
  const need = t => r.ingredients.filter(x => { const w = String(x.name).toLowerCase().split(/\s+/)[0]; return w.length > 3 && t.toLowerCase().includes(w.slice(0, Math.max(4, w.length - 2))); }).map(x => `<b>${x.amount != null ? fmtAmount(x.amount * k, x.unit) + ' ' : ''}${esc(x.name)}</b>`);
  const secsOf = t => { const m = t.match(/(\d+(?:[.,]\d+)?)\s*(Sek\.?|Sekunden|Min\.?|Minuten|Std\.?|Stunden)/i); if (!m) return 0; const v = +m[1].replace(',', '.'); return Math.round(/^se/i.test(m[2]) ? v : /^st/i.test(m[2]) ? v * 3600 : v * 60); };
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const draw = () => {
    const t = steps[i], pills = isMc ? mcPills(t) : [], sec = secsOf(t), n = need(t);
    const box = isMc && pills.length ? `<div class="ck-mc">${pills.map(p => { const [a, ...b] = p.split(' '); const lab = /°C/.test(p) ? 'Temperatur' : /Stufe/.test(p) ? 'Stufe' : /Linkslauf/.test(p) ? 'Richtung' : 'Zeit';
      return `<div><b>${/Stufe/.test(p) ? b.join(' ') : /Linkslauf/.test(p) ? '↺' : /°C/.test(p) ? a + '°' : a + ' ' + b.join(' ')}</b><small>${/Linkslauf/.test(p) ? 'Linkslauf' : lab}</small></div>`; }).join('')}</div>` : '';
    el.innerHTML = `<div class="ck-top"><button class="ck-x" data-c="x">✕</button><span class="ck-ti">${esc(r.title)}${isMc ? ' · Monsieur Cuisine' : ''}</span>${awake ? `<span class="ck-awake">${RX_SVG.screen} bleibt an</span>` : ''}</div>
      <div class="ck-prog">${steps.map((_, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="ck-main"><div class="ck-n">Schritt ${i + 1} von ${steps.length}</div><h2>${esc(t)}</h2>${box}
        ${sec >= 30 ? `<div class="ck-tim"><b id="ckT">${mmss(timer ? left : sec)}</b><button data-c="timer" data-s="${sec}">${timer ? 'Stopp' : 'Timer starten'}</button></div>` : timer ? `<div class="ck-tim"><b id="ckT">${mmss(left)}</b><button data-c="timer">Stopp</button></div>` : ''}
        ${n.length ? `<div class="ck-need">Dafür brauchst du: ${n.join(', ')}</div>` : ''}</div>
      <div class="ck-nav"><button data-c="prev"${i ? '' : ' disabled'}>‹ Zurück</button><button class="n" data-c="next">${i < steps.length - 1 ? 'Weiter ›' : 'Fertig ✓ gekocht'}</button></div>`;
  };
  const beep = () => { try { const a = new AudioContext(); [0, .35, .7].forEach(d => { const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + .2); }); } catch {} if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); };
  const finish = async () => {
    el._close();
    const p = planOf(id);
    if (p) await send('PATCH', `/api/plan/${p.id}`, { cooked: true });
    else await send('POST', '/api/plan', { recipe_id: id, cooked: true, user_id: me?.id });
    refresh(); toast('Mahlzeit! Unter „Zuletzt gekocht“ gespeichert');
  };
  el.addEventListener('click', e => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
    if (c === 'x') return el._close();
    if (c === 'prev' && i > 0) { i--; draw(); }
    if (c === 'next') { if (i < steps.length - 1) { i++; draw(); } else finish(); }
    if (c === 'timer') {
      if (timer) { clearInterval(timer); timer = null; return draw(); }
      left = +e.target.closest('[data-c]').dataset.s;
      timer = setInterval(() => { left--; const tEl = el.querySelector('#ckT'); if (tEl) tEl.textContent = mmss(Math.max(0, left)); if (left <= 0) { clearInterval(timer); timer = null; beep(); toast('⏰ Zeit ist um!'); draw(); } }, 1000);
      draw();
    }
  });
  let x0 = null;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 70) return; if (dx < 0 && i < steps.length - 1) { i++; draw(); } else if (dx > 0 && i > 0) { i--; draw(); } }, { passive: true });
  draw();
}

// ---------- Link-Import (eigene Seite, auch am PC: Link hineinziehen oder Strg+V) ----------
let rxImp = null;
function closeImport() { if (rxImp) rxImp.el._close(); }
function openImport(link) {
  if (rxImp && !rxImp.el.classList.contains('closing')) { if (link) importLink(link); return; }
  const el = rvOpen('rv-import');
  rxImp = { el, draft: null, busy: false, favs: me ? [me.id] : [], url: '' };
  el._onclose = () => { rxImp = null; };
  drawImport();
  el.addEventListener('click', ev => {
    const a = ev.target.closest('[data-i]')?.dataset.i;
    if (a === 'close') return el._close();
    if (a === 'go') return importLink(el.querySelector('#iUrl').value);
    if (a === 'paste') return navigator.clipboard?.readText?.().then(t => importLink(t)).catch(() => toast('Bitte lange ins Feld drücken und „Einfügen“ wählen'));
    if (a === 'manual') return editSheet(null, rxImp.draft || undefined);
    if (a === 'save') return saveImport();
    if (a === 'edit') return editSheet(null, { ...rxImp.draft, favs: rxImp.favs });
    const f = ev.target.closest('[data-ifav]'); if (f) { const u = +f.dataset.ifav; if (!me || u !== me.id) return toast('Favoriten setzt jede Person selbst'); rxImp.favs = rxImp.favs.includes(u) ? rxImp.favs.filter(x => x !== u) : [...rxImp.favs, u]; return drawImport(); }
    if (ev.target.closest('[data-imc]')) { rxImp.draft.mc = rxImp.draft.mc ? 0 : 1; return drawImport(); }
    const t = ev.target.closest('[data-itag]'); if (t) { const g = t.dataset.itag, d = rxImp.draft; d.tags = d.tags.includes(g) ? d.tags.filter(x => x !== g) : [...d.tags, g]; return drawImport(); }
    const o = ev.target.closest('[data-iopen]'); if (o) { el._close(); return openRecipe(+o.dataset.iopen); }
  });
  el.addEventListener('submit', ev => { ev.preventDefault(); importLink(el.querySelector('#iUrl').value); });
  el.addEventListener('dragover', ev => { ev.preventDefault(); el.querySelector('.imp-dz')?.classList.add('drop'); });
  el.addEventListener('dragleave', ev => { if (!el.contains(ev.relatedTarget)) el.querySelector('.imp-dz')?.classList.remove('drop'); });
  el.addEventListener('drop', ev => { ev.preventDefault(); el.querySelector('.imp-dz')?.classList.remove('drop'); const dt = ev.dataTransfer; importLink(dt.getData('text/uri-list') || dt.getData('text/plain') || ''); });
  if (link) importLink(link);
}
function linkFrom(text) { const m = String(text || '').match(/https?:\/\/[^\s"'<>]+/i); return m ? m[0] : ''; }
async function importLink(text) {
  const url = linkFrom(text);
  if (!rxImp) return;
  if (!url) return toast('Kein Link gefunden – bitte die Adresse des Rezepts einfügen');
  rxImp.url = url; rxImp.busy = true; rxImp.draft = null; rxImp.err = ''; drawImport();
  try { rxImp.draft = await req('POST', '/api/recipes/import', { url }); }
  catch (e) { rxImp.err = e.status ? e.message : 'Keine Verbindung zur NAS'; }
  if (!rxImp) return;
  rxImp.busy = false; drawImport();
}
async function saveImport() {
  const d = rxImp && rxImp.draft; if (!d) return;
  rxImp.busy = true; drawImport();
  try {
    const j = await req('POST', '/api/recipes', { ...d, favs: rxImp.favs, user_id: me?.id, tok: me?.tok });
    await refresh(); closeImport(); openRecipe(j.id); toast('Rezept gespeichert');
  } catch (e) { toast(e.status ? e.message : 'Keine Verbindung zur NAS'); if (rxImp) { rxImp.busy = false; drawImport(); } }
}
function drawImport() {
  if (!rxImp) return;
  const d = rxImp.draft, pc = !matchMedia('(pointer: coarse)').matches;
  const recent = (S.recipes || []).filter(r => r.source_url).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5);
  rxImp.el.innerHTML = `<div class="imp">
    <div class="imp-hd"><h2>Rezept holen</h2><button class="ck-x" data-i="close" aria-label="Schließen">✕</button></div>
    <div class="imp-dz">${RX_SVG[pc ? 'drop' : 'link']}<h3>${pc ? 'Link hierher ziehen' : 'Link hier einfügen'}</h3>
      <p>${pc ? 'oder <b>Strg + V</b> drücken, irgendwo auf der Seite' : 'Rezept im Browser öffnen → Teilen → ShopGrid,<br>oder Link kopieren und hier einfügen'}</p>
      ${pc ? '' : `<button class="btn" data-i="paste">📋 Link aus der Zwischenablage</button>`}</div>
    <form class="imp-in"><input id="iUrl" type="url" inputmode="url" placeholder="https://www.chefkoch.de/rezepte/…" value="${esc(rxImp.url)}"><button class="btn primary" data-i="go" type="submit">Holen</button></form>
    ${rxImp.busy && !d ? '<div class="imp-wait">Rezept wird gelesen …</div>' : ''}
    ${rxImp.err ? `<div class="imp-err">${esc(rxImp.err)}<br><small>Du kannst das Rezept auch selbst eintippen.</small></div>` : ''}
    ${d ? `<div class="imp-prev"><div class="pi" style="${d.photo_url ? `background-image:url('${esc(d.photo_url)}')` : ''}"><span>gefunden</span></div>
      <div class="pc"><h4>${esc(d.title)}</h4><p>${d.servings} Portionen${d.minutes ? ` · ${d.minutes} Min.` : ''} · ${esc(d.host || '')}</p>
        <div class="ok"><i>✓ ${d.ingredients.length} Zutaten</i><i>✓ ${d.steps.length + d.mc_steps.length} Schritte</i>${d.photo_url ? '<i>✓ Foto</i>' : ''}</div>
        <details class="imp-ing"><summary>Zutaten und zugeordnete Produkte</summary>${d.ingredients.map(i => `<div>${esc(i.text)}${i.item ? ` <span>→ ${esc(i.item)}</span>` : ' <span class="new">→ neues Produkt</span>'}</div>`).join('')}</details></div></div>
      <div class="imp-who">Als Favorit merken?<div class="tg">${S.users.filter(u => me && u.id === me.id).map(u => `<button data-ifav="${u.id}" class="${rxImp.favs.includes(u.id) ? 'on' : ''}">${avHTML(u, 'sm')} ${esc(u.name)} ${rxImp.favs.includes(u.id) ? '♥' : '♡'}</button>`).join('')}
        <button data-imc class="mo${d.mc ? ' on' : ''}">${RX_SVG.mc} MC</button></div></div>
      <div class="imp-who">Kategorien<div class="rx-chips">${RX_TAGS.map(t => `<button data-itag="${t}" class="${d.tags.includes(t) ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="imp-btns"><button class="btn" data-i="edit">Vorher bearbeiten</button><button class="btn primary" data-i="save"${rxImp.busy ? ' disabled' : ''}>${rxImp.busy ? 'Wird gespeichert …' : 'Rezept speichern'}</button></div>` : ''}
    <button class="btn block imp-man" data-i="manual">✏️ Rezept selbst eintippen</button>
    ${recent.length ? `<div class="rx-sec">Zuletzt geholt</div>${recent.map(r => `<div class="rx-prow" data-iopen="${r.id}"><div class="ph" style="${rxBg(r)}">${r.photo ? '' : RX_SVG.pot}</div><p>${esc(r.title)}<small>${esc(String(r.source_url).replace(/^https?:\/\/(www\.)?/, '').split('/')[0])} · gespeichert</small></p><span class="ok2">✓</span></div>`).join('')}` : ''}
  </div>`;
}
// Strg+V am PC: Link einfügen, wenn die Import-Seite offen ist oder man bei den Rezepten ist
document.addEventListener('paste', ev => {
  if (ev.target.matches && ev.target.matches('input, textarea') && ev.target.id !== 'iUrl') return;
  if (!rxImp && tab !== 'recipes') return;
  if (!$('#sheetWrap').hidden) return;
  const t = ev.clipboardData && (ev.clipboardData.getData('text/uri-list') || ev.clipboardData.getData('text/plain'));
  const url = linkFrom(t); if (!url) return;
  ev.preventDefault();
  openImport(url);
});
// Link aus "Teilen" (installierte App) oder ?import=
(() => {
  const q = new URLSearchParams(location.search);
  const link = linkFrom([q.get('url'), q.get('text'), q.get('title'), q.get('import')].filter(Boolean).join(' '));
  if (!link) return;
  history.replaceState(null, '', '/');
  tab = 'recipes';
  setTimeout(() => { render(); openImport(link); }, 300);
})();

// ---------- Einkaufsliste: gelbe Rezept-Einträge ----------
function rTileHTML(x) {
  return `<button class="tile rtile" data-ritem="${x.it.id}">
    <span class="vt"><b>${esc(x.recipes.map(shortName).join(' · '))}</b></span>
    ${x.label ? `<span class="qty">${esc(x.label)}</span>` : ''}
    <div class="ico">${iconHTML(x.it.icon)}</div><div class="nm">${hyph(x.it.name)}</div></button>`;
}
function rRowHTML(x) {
  return `<button class="rowitem rrow" data-ritem="${x.it.id}"><span class="rib"><b>${x.recipes.length > 1 ? x.recipes.length + ' Rez.' : esc(shortName(x.recipes[0] || '').slice(0, 8))}</b></span>
    <span class="ri">${iconHTML(x.it.icon)}</span><span class="rn">${esc(x.it.name)}<small>${esc(x.recipes.join(' · '))}</small></span>${x.label ? `<span class="rq">${esc(x.label)}</span>` : ''}</button>`;
}
function rlistSectionHTML() {
  const g = rlistGroups(); if (!g.length) return '';
  const names = [...new Set(g.flatMap(x => x.recipes))];
  return `<section class="section rsec" data-key="rlist">
    <div class="rsec-head"><h3>Für Rezepte <small>${esc(names.join(' · '))}</small></h3>
      <div class="seg mini toggle" data-toggle="layout:grid:rows"><button data-pref="layout" data-val="grid" class="${prefs.layout === 'grid' ? 'on' : ''}" title="Kacheln">${SVG_GRID}</button><button data-pref="layout" data-val="rows" class="${prefs.layout === 'rows' ? 'on' : ''}" title="Liste">${SVG_ROWS}</button></div></div>
    ${prefs.layout === 'rows' ? `<div class="rows">${g.map(rRowHTML).join('')}</div>` : `<div class="grid">${g.map(rTileHTML).join('')}</div>`}
  </section>`;
}
async function checkOffRecipeItem(id) {
  const it = itemById(id);
  const rows = (S.rlist || []).filter(r => r.item_id === id);
  S.rlist = (S.rlist || []).filter(r => r.item_id !== id);
  S.recent = [{ item_id: id }, ...S.recent.filter(r => r.item_id !== id)];
  render();
  await send('DELETE', `/api/rlist/item/${id}?user=${me?.id || ''}`);
  toast(`${it ? it.name : 'Produkt'} abgehakt`, 'Rückgängig', async () => { S.rlist = [...S.rlist, ...rows]; render(); await send('POST', '/api/rlist/restore', { rows }); refresh(); });
}
function rItemSheet(id) {
  const x = rlistGroups().find(g => g.it.id === id); if (!x) return;
  openSheet(`<h2>${esc(x.it.name)}${x.label ? ` · ${esc(x.label)}` : ''}</h2>
    <p class="meta">${x.it.pack_size ? `Packung: ${esc(x.it.pack_size)} · ` : ''}für diese Rezepte:</p>
    ${x.rows.map(r => { const rec = rxById(r.recipe_id); return `<div class="rx-brk"><i style="${rxBg(rec)}"></i><span>${esc(rec ? rec.title : 'Rezept')}</span><b>${fmtAmount(r.amount, r.unit)}</b><button class="btn" data-rrm="${r.id}">✕</button></div>`; }).join('')}
    <div class="actions"><button class="btn wide" data-pack>Packungsgröße ändern</button><button class="btn primary wide" data-rck>✓ Abhaken (gekauft)</button></div>`);
  const sh = $('#sheet');
  sh.querySelectorAll('[data-rrm]').forEach(b => b.onclick = async () => { await send('DELETE', `/api/rlist/${b.dataset.rrm}`); await refresh(); rlistGroups().some(g => g.it.id === id) ? rItemSheet(id) : closeSheet(); });
  sh.querySelector('[data-rck]').onclick = () => { closeSheet(); checkOffRecipeItem(id); };
  sh.querySelector('[data-pack]').onclick = () => itemSheet(id);
}
// ---------- Hab ich immer (Einstellungen) ----------
function pantryCardHTML() {
  const ids = S.pantry || [];
  const sugg = ['Salz', 'Pfeffer', 'Öl', 'Olivenöl', 'Mehl', 'Zucker', 'Essig', 'Butter', 'Suppenwürfel', 'Knoblauch', 'Zwiebeln', 'Milch', 'Eier', 'Senf', 'Honig'];
  const items = [...new Set([...ids, ...sugg.map(n => S.items.find(i => i.name === n)?.id).filter(Boolean)])].map(itemById).filter(Boolean);
  const used = it => (S.recipes || []).length ? '' : '';
  return `<details class="card fold" data-fold="pantry"${foldOpen.pantry ? ' open' : ''}><summary><h3>Hab ich immer</h3><span class="fold-st">${ids.length} Produkte</span><span class="fold-chev">▾</span></summary>
    <p class="meta">Was hier eingeschaltet ist, kommt bei <b>keinem</b> Rezept auf die Einkaufsliste. Gilt automatisch für alle Rezepte, auch neue. Im Rezept kannst du eine Zutat auch direkt antippen.</p>
    ${items.map(it => `<div class="row"><div class="user-chip"><span class="rx-pi${ids.includes(it.id) ? ' on' : ''}">${iconHTML(it.icon)}</span>${esc(it.name)}${used(it)}</div>
      <label class="switch"><input type="checkbox" data-pantry="${it.id}"${ids.includes(it.id) ? ' checked' : ''}><span></span></label></div>`).join('')}
  </details>`;
}
main.addEventListener('change', ev => {
  const p = ev.target.closest('[data-pantry]');
  if (p) send('PUT', '/api/pantry', { item_id: +p.dataset.pantry, on: p.checked }).then(refresh);
});
// nach jedem Neuladen der Daten: offenes Rezept und Import aktualisieren
function rxOnRender() { if (rxDet && rxDet.r) rxDetailUpdate(); }
