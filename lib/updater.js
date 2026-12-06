// Automatische Updates: prüft regelmäßig GitHub auf eine neue Version,
// spielt sie ein (eure Daten im Ordner "data" bleiben unberührt) und startet neu.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const REPO = process.env.UPDATE_REPO || 'Elobd/shopgrid';
const BRANCH = process.env.UPDATE_BRANCH || 'main';
// Alle 30 Sekunden prüfen. Die Abfrage läuft über git (info/refs) statt über die
// GitHub-API, damit es kein Stundenlimit gibt.
const SECONDS = Math.max(10, Number(process.env.UPDATE_INTERVAL_SEC || 30));
const GIT = process.env.UPDATE_GIT_BASE || 'https://github.com';
const TAR = process.env.UPDATE_TAR_BASE || 'https://codeload.github.com';
const CODE = path.join(__dirname, '..');
const VFILE = path.join(CODE, '.version');
const KEEP = new Set(['data', '.version', 'node_modules']); // compose.yaml wird mit aktualisiert (wirkt erst nach „Erstellen“) // nie überschreiben

const API = process.env.UPDATE_API_BASE || 'https://api.github.com';
// Lese-Schlüssel für ein privates GitHub-Projekt: aus der Umgebung oder aus data/github-token.txt
// (wird in der App unter Einstellungen → Updates eingetragen, nie an Handys zurückgegeben)
const TOKEN_FILE = path.join(process.env.DATA_DIR || path.join(CODE, 'data'), 'github-token.txt');
const token = () => { if (process.env.UPDATE_TOKEN) return process.env.UPDATE_TOKEN.trim(); try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return ''; } };
let last = { at: null, ok: null, msg: 'noch nicht geprüft' };
const status = () => ({ ...last, repo: REPO, branch: BRANCH, token: !!token(), store: RELAY || null, current: current().slice(0, 7) || null });
function setToken(t) {
  t = String(t || '').trim();
  if (!t) { try { fs.unlinkSync(TOKEN_FILE); } catch {} return; }
  if (!/^[A-Za-z0-9_]{20,255}$/.test(t)) throw new Error('Das sieht nicht wie ein GitHub-Schlüssel aus');
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, t + '\n', { mode: 0o600 });
}

const current = () => { try { return fs.readFileSync(VFILE, 'utf8').trim(); } catch { return ''; } };

// Updates über den Grid-Apps-Store: Der Store hat den GitHub-Lese-Schlüssel (einmal in der Store-Verwaltung eingetragen)
// und gibt Stand + Code-Paket im Docker-Netz weiter. Leer = aus. Ist der Store nicht erreichbar, fragt die App GitHub direkt.
const RELAY = process.env.UPDATE_RELAY === undefined ? 'http://claude-store:8102' : process.env.UPDATE_RELAY;
async function ueberStore() {
  if (!RELAY) return null;
  let r; try { r = await fetch(`${RELAY}/api/intern/quelle/stand?repo=${encodeURIComponent(REPO)}&branch=${encodeURIComponent(BRANCH)}`, { signal: AbortSignal.timeout(30000) }); } catch { return null; } // Store nicht erreichbar
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.sha) return { fehler: 'Store: ' + (j.error || 'antwortet ' + r.status) };
  return { sha: j.sha };
}

async function check(log = console.log) {
  const tk = token();
  last.at = new Date().toISOString();
  let sha = '', via = 'github';
  const st = await ueberStore();
  if (st && st.sha) { sha = st.sha; via = 'store'; }
  else {
    const auth = tk ? { Authorization: 'Basic ' + Buffer.from('x-access-token:' + tk).toString('base64') } : {};
    const r = await fetch(`${GIT}/${REPO}.git/info/refs?service=git-upload-pack`, {
      headers: { 'User-Agent': 'git/2.40 ShopGrid-Updater', ...auth }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) {
      last.ok = false;
      last.msg = r.status === 401 || r.status === 403 || r.status === 404
        ? (st && st.fehler ? st.fehler : tk ? 'GitHub lehnt den Schlüssel ab (abgelaufen oder ohne Leserecht)' : 'GitHub-Projekt ist privat – Lese-Schlüssel im Grid-Apps-Store eintragen')
        : `GitHub antwortet ${r.status}`;
      return log('[update] ' + last.msg);
    }
    const m = (await r.text()).match(new RegExp(`([0-9a-f]{40}) refs/heads/${BRANCH}(?![\\w/-])`));
    sha = m && m[1];
  }
  last.ok = true; last.msg = via === 'store' ? 'aktuell (über den Grid-Apps-Store)' : 'aktuell';
  if (!sha || sha === current()) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'));
  try {
    const tg = via === 'store'
      ? await fetch(`${RELAY}/api/intern/quelle/paket?repo=${encodeURIComponent(REPO)}&sha=${sha}`, { signal: AbortSignal.timeout(180000) })
      : tk
        ? await fetch(`${API}/repos/${REPO}/tarball/${sha}`, { headers: { Authorization: 'Bearer ' + tk, 'User-Agent': 'ShopGrid-Updater', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(60000) })
        : await fetch(`${TAR}/${REPO}/tar.gz/${sha}`, { signal: AbortSignal.timeout(60000) });
    if (!tg.ok) { last.ok = false; last.msg = `Download fehlgeschlagen (${tg.status})`; return log('[update] ' + last.msg); }
    fs.writeFileSync(path.join(tmp, 'u.tgz'), Buffer.from(await tg.arrayBuffer()));
    execFileSync('tar', ['-xzf', 'u.tgz'], { cwd: tmp });
    const top = fs.readdirSync(tmp).find(n => n !== 'u.tgz');
    const src = path.join(tmp, top);
    execFileSync(process.execPath, ['--check', path.join(src, 'server.js')]); // nur gültigen Code übernehmen
    const oldPkg = (() => { try { return fs.readFileSync(path.join(CODE, 'package.json'), 'utf8'); } catch { return ''; } })();
    for (const name of fs.readdirSync(src)) {
      if (KEEP.has(name)) continue;
      fs.cpSync(path.join(src, name), path.join(CODE, name), { recursive: true, force: true });
    }
    // neue Programm-Bausteine (z. B. für Alexa) gleich mitinstallieren
    let newPkg = ''; try { newPkg = fs.readFileSync(path.join(CODE, 'package.json'), 'utf8'); } catch {}
    if (newPkg && newPkg !== oldPkg) {
      try { execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: CODE, stdio: 'inherit', timeout: 300000 }); }
      catch (e) { log('[update] npm install fehlgeschlagen: ' + e.message); }
    }
    fs.writeFileSync(VFILE, sha + '\n');
    log(`[update] Neue Version ${sha.slice(0, 7)} eingespielt – Neustart`);
    setTimeout(() => process.exit(0), 500); // Docker startet den Container automatisch neu
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function start() {
  if (process.env.UPDATE_DISABLED === '1') { last.msg = 'Automatische Updates sind auf der NAS ausgeschaltet (UPDATE_DISABLED=1)'; return console.log('[update] ausgeschaltet (UPDATE_DISABLED=1)'); }
  console.log(`[update] prüfe alle ${SECONDS} s ${REPO} (${BRANCH})${token() ? ' mit Lese-Schlüssel' : ''}`);
  const run = () => check().catch(e => console.log('[update] übersprungen:', e.message));
  setTimeout(run, Number(process.env.UPDATE_FIRST_DELAY_MS || 15000));
  setInterval(run, SECONDS * 1000);
}
module.exports = { start, current, status, setToken, checkNow: () => check() };
