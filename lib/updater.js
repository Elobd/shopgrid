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

const current = () => { try { return fs.readFileSync(VFILE, 'utf8').trim(); } catch { return ''; } };

async function check(log = console.log) {
  const r = await fetch(`${GIT}/${REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { 'User-Agent': 'git/2.40 ShopGrid-Updater' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return log(`[update] GitHub antwortet ${r.status}`);
  const m = (await r.text()).match(new RegExp(`([0-9a-f]{40}) refs/heads/${BRANCH}(?![\\w/-])`));
  const sha = m && m[1];
  if (!sha || sha === current()) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'));
  try {
    const tg = await fetch(`${TAR}/${REPO}/tar.gz/${sha}`, { signal: AbortSignal.timeout(60000) });
    if (!tg.ok) return log(`[update] Download fehlgeschlagen (${tg.status})`);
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
  if (process.env.UPDATE_DISABLED === '1') return;
  const run = () => check().catch(e => console.log('[update] übersprungen:', e.message));
  setTimeout(run, Number(process.env.UPDATE_FIRST_DELAY_MS || 15000));
  setInterval(run, SECONDS * 1000);
}
module.exports = { start, current };
