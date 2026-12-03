// Automatische Updates: prüft regelmäßig GitHub auf eine neue Version,
// spielt sie ein (eure Daten im Ordner "data" bleiben unberührt) und startet neu.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const REPO = process.env.UPDATE_REPO || 'Elobd/shopgrid';
const BRANCH = process.env.UPDATE_BRANCH || 'main';
const MINUTES = Number(process.env.UPDATE_INTERVAL_MIN || 5);
const API = process.env.UPDATE_API_BASE || 'https://api.github.com';
const TAR = process.env.UPDATE_TAR_BASE || 'https://codeload.github.com';
const CODE = path.join(__dirname, '..');
const VFILE = path.join(CODE, '.version');
const KEEP = new Set(['data', '.version', 'compose.yaml']); // nie überschreiben

const current = () => { try { return fs.readFileSync(VFILE, 'utf8').trim(); } catch { return ''; } };

async function check(log = console.log) {
  const r = await fetch(`${API}/repos/${REPO}/commits/${BRANCH}`, {
    headers: { Accept: 'application/vnd.github.sha', 'User-Agent': 'ShopGrid-Updater' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return log(`[update] GitHub antwortet ${r.status}`);
  const sha = (await r.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha) || sha === current()) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'));
  try {
    const tg = await fetch(`${TAR}/${REPO}/tar.gz/${sha}`, { signal: AbortSignal.timeout(60000) });
    if (!tg.ok) return log(`[update] Download fehlgeschlagen (${tg.status})`);
    fs.writeFileSync(path.join(tmp, 'u.tgz'), Buffer.from(await tg.arrayBuffer()));
    execFileSync('tar', ['-xzf', 'u.tgz'], { cwd: tmp });
    const top = fs.readdirSync(tmp).find(n => n !== 'u.tgz');
    const src = path.join(tmp, top);
    execFileSync(process.execPath, ['--check', path.join(src, 'server.js')]); // nur gültigen Code übernehmen
    for (const name of fs.readdirSync(src)) {
      if (KEEP.has(name)) continue;
      fs.cpSync(path.join(src, name), path.join(CODE, name), { recursive: true, force: true });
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
  setInterval(run, MINUTES * 60000);
}
module.exports = { start, current };
