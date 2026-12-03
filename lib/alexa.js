// Alexa-Einkaufsliste -> ShopGrid
// "Alexa, setze Käse und Eier auf die Einkaufsliste" landet zuerst in Alexas eigener Liste.
// Die NAS liest diese Liste alle 20 Sekunden, überträgt die Einträge nach ShopGrid und leert sie wieder.
// Anmeldung: einmalig über http://<NAS>:8091 bei Amazon einloggen (macht ihr selbst, die NAS speichert nur das Anmelde-Token).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const PROXY_IP = process.env.ALEXA_PROXY_IP || '100.110.143.122';
const PROXY_PORT = Number(process.env.ALEXA_PROXY_PORT || 8091);
const POLL_MS = Number(process.env.ALEXA_POLL_SEC || 20) * 1000;

let file, onItems, alexa = null, pollTimer = null;
const status = { state: 'aus', message: '', login_url: null, last_sync: null, last_items: [], error: null };
const handled = new Map(); // itemId -> Zeit (gegen Doppelte, falls Löschen fehlschlägt)

const log = (...a) => console.log('[alexa]', ...a);

// Amazon schickt Sicherheits-Header, die den Browser zwingen, auf https umzuschalten
// (upgrade-insecure-requests, HSTS). Die Anmeldung läuft hier aber über http im privaten Tailscale-Netz,
// deshalb werden diese Header für die Anmeldeseite entfernt.
{
  const http = require('node:http');
  const fix = (name, value) => {
    const n = String(name).toLowerCase();
    if (n === 'strict-transport-security') return null;
    if (n === 'content-security-policy' || n === 'content-security-policy-report-only') {
      const v = (Array.isArray(value) ? value.join(';') : String(value)).split(';').map(x => x.trim())
        .filter(x => x && !/^upgrade-insecure-requests$/i.test(x) && !/^block-all-mixed-content$/i.test(x)).join('; ');
      return v || null;
    }
    return value;
  };
  const origSet = http.ServerResponse.prototype.setHeader;
  http.ServerResponse.prototype.setHeader = function (name, value) {
    const v = fix(name, value);
    if (v === null) return this;
    return origSet.call(this, name, v);
  };
  const origWrite = http.ServerResponse.prototype.writeHead;
  http.ServerResponse.prototype.writeHead = function (code, msg, headers) {
    const h = typeof msg === 'object' && msg !== null && !Array.isArray(msg) ? msg : headers;
    if (h && typeof h === 'object' && !Array.isArray(h)) for (const k of Object.keys(h)) { const v = fix(k, h[k]); if (v === null) delete h[k]; else h[k] = v; }
    return origWrite.apply(this, arguments);
  };
}
const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const save = d => { try { fs.writeFileSync(file, JSON.stringify(d), { mode: 0o600 }); } catch (e) { log('Speichern fehlgeschlagen', e.message); } };

function lib() {
  try { return require('alexa-remote2'); }
  catch { return null; }
}

function connect() {
  const AlexaRemote = lib();
  if (!AlexaRemote) {
    Object.assign(status, { state: 'fehlt', message: 'Alexa-Modul wird beim nächsten Neustart des Containers installiert.' });
    return;
  }
  stop();
  const saved = load();
  alexa = new AlexaRemote();
  alexa.on('cookie', () => { if (alexa && alexa.cookieData) save(alexa.cookieData); });
  Object.assign(status, { state: saved ? 'verbinde' : 'anmelden', message: saved ? 'Verbinde mit Amazon …' : 'Bitte bei Amazon anmelden.', error: null,
    login_url: saved ? null : `http://${PROXY_IP}:${PROXY_PORT}/` });
  alexa.init({
    cookie: saved || undefined,
    formerRegistrationData: saved || undefined,
    proxyOnly: true, setupProxy: true,
    proxyOwnIp: PROXY_IP, proxyPort: PROXY_PORT, proxyListenBind: '0.0.0.0',
    amazonPage: 'amazon.de', acceptLanguage: 'de-DE', amazonPageProxyLanguage: 'de_DE',
    deviceAppName: 'ShopGrid',
    useWsMqtt: false, usePushConnection: false,
    cookieRefreshInterval: 3 * 24 * 3600e3,
    logger: () => {},
  }, err => {
    if (err) {
      const msg = String(err.message || err);
      if (/Please open/i.test(msg)) {
        Object.assign(status, { state: 'anmelden', message: 'Bitte bei Amazon anmelden.', login_url: `http://${PROXY_IP}:${PROXY_PORT}/` });
      } else {
        Object.assign(status, { state: 'fehler', message: 'Verbindung zu Amazon fehlgeschlagen.', error: msg });
        log('Fehler:', msg);
      }
      return;
    }
    if (alexa.cookieData) save(alexa.cookieData);
    Object.assign(status, { state: 'verbunden', message: 'Verbunden – Einträge aus Alexa werden übernommen.', login_url: null, error: null });
    log('verbunden');
    clearInterval(pollTimer);
    pollTimer = setInterval(poll, POLL_MS);
    poll();
  });
}

let listId = null, polling = false;
function poll() {
  if (!alexa || polling) return;
  polling = true;
  const done = e => {
    polling = false;
    if (e) { status.error = String(e.message || e); log('Abruf fehlgeschlagen:', status.error); }
  };
  const withList = cb => {
    if (listId) return cb();
    alexa.getLists((err, lists) => {
      if (err) return done(err);
      const l = (lists || []).find(x => /shop|einkauf/i.test(x.name || '')) || (lists || [])[0];
      if (!l) return done(new Error('Keine Einkaufsliste in Alexa gefunden'));
      listId = l.id || l.listId;
      cb();
    });
  };
  withList(() => alexa.getListItems(listId, { limit: 100 }, (err, items) => {
    if (err) { listId = null; return done(err); }
    status.last_sync = new Date().toISOString();
    status.error = null;
    const now = Date.now();
    for (const [k, t] of handled) if (now - t > 3600e3) handled.delete(k);
    const fresh = (items || []).filter(i => !i.completed && i.value && !handled.has(i.id));
    if (fresh.length) {
      const texts = fresh.map(i => i.value);
      log('übernommen:', texts.join(', '));
      status.last_items = texts.slice(0, 10);
      fresh.forEach(i => handled.set(i.id, now));
      try { onItems(texts); } catch (e) { log('Übernahme fehlgeschlagen', e.message); }
      // aus Alexas Liste entfernen, damit sie leer bleibt
      let n = fresh.length;
      for (const i of fresh) alexa.deleteListItem(listId, i.id, { version: i.version }, () => { if (--n === 0) done(); });
    } else done();
  }));
}

function stop() {
  clearInterval(pollTimer); pollTimer = null;
  try { alexa && alexa.alexaCookie && alexa.alexaCookie.stopProxyServer(); } catch {}
  try { alexa && alexa.stop && alexa.stop(); } catch {}
  alexa = null; listId = null;
}

function start(dataDir, handler) {
  file = path.join(dataDir, 'alexa.json');
  onItems = handler;
  if (process.env.ALEXA_DISABLED === '1') return;
  connect();
}
function logout() { stop(); try { fs.rmSync(file, { force: true }); } catch {} connect(); }

module.exports = { start, connect, logout, status: () => ({ ...status, connected_file: fs.existsSync(file || '') }) };
