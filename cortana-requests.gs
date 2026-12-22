/* Cortana · Missionsanfragen (Google Apps Script).
   Ein kleiner Briefkasten: Die Anfrage-Seite wirft mit dem SENDE-Schlüssel etwas ein und sieht den Stand der Anfragen,
   Cortana holt sie mit dem LESE-Schlüssel ab und meldet zurück: pending, accepted, denied oder done.
   Braucht KEINE Berechtigungen im Google-Konto (kein Gmail, kein Kalender, kein Drive).
   Einrichten: Cortana → Einstellungen → „Missionsanfragen“ – dort wird der Code mit deinen Schlüsseln kopiert. */
const READ = '%READ%';
const SEND = '%SEND%';
const MAX = 60;   // so viele offene Anfragen passen in den Briefkasten
const KEEP = 200; // so viele Anfragen bleiben insgesamt, danach fallen die ältesten erledigten weg
const STATES = ['pending', 'accepted', 'denied', 'done'];

function doPost(e) {
  let r;
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (READ.indexOf('%') === 0) throw new Error('Schlüssel fehlen im Skript');
    if (q.key === SEND && q.action === 'send') r = send_(q);
    else if (q.key === SEND && q.action === 'mine') r = { ok: true, items: mine_() };
    else if (q.key !== READ) throw new Error('Falscher Schlüssel');
    else if (q.action === 'ping') r = { ok: true, v: 2 };
    else if (q.action === 'list') r = { ok: true, items: list_() };
    else if (q.action === 'save') r = save_(q);
    else throw new Error('Unbekannte Aktion');
  } catch (err) { r = { error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('Cortana-Missionsanfragen läuft.'); }

function clip_(s, n) { return String(s || '').trim().slice(0, n); }
function props_() { return PropertiesService.getScriptProperties(); }
function all_() {
  const all = props_().getProperties();
  return Object.keys(all).filter(function (k) { return k.indexOf('r_') === 0; })
    .map(function (k) { const o = JSON.parse(all[k]); o.id = k.slice(2); return o; })
    .sort(function (a, b) { return a.t - b.t; });
}
const CLOSED = { denied: 1, done: 1 };
function closed_(o) { return !!(o.m && o.m.length && o.m.every(function (m) { return CLOSED[m.s]; })); }
function changed_(o) { return (o.m || []).reduce(function (u, m) { return Math.max(u, m.u || 0); }, o.t); }

/* einwerfen (Sende-Schlüssel) */
function send_(q) {
  const o = { what: clip_(q.what, 200), where: clip_(q.where, 160), when: clip_(q.when, 100), text: clip_(q.text, 1500), t: Date.now() };
  if (!o.what && !o.text) throw new Error('Leere Anfrage');
  const id = /^[a-z0-9]{6,40}$/.test(q.id || '') ? q.id : Utilities.getUuid().replace(/-/g, '');
  const p = props_();
  if (p.getProperty('r_' + id)) return { ok: true }; // schon da (zweiter Versuch nach Netzfehler)
  const all = all_(), done = all.filter(closed_);
  if (all.length - done.length >= MAX) throw new Error('Briefkasten voll');
  done.slice(0, Math.max(0, all.length + 1 - KEEP)).forEach(function (x) { p.deleteProperty('r_' + x.id); });
  p.setProperty('r_' + id, JSON.stringify(o));
  return { ok: true };
}
/* Stand der eigenen Anfragen (Sende-Schlüssel): nur Text und Status, keine Adressen oder Koordinaten */
function mine_() {
  return all_().reverse().map(function (o) {
    return { id: o.id, t: o.t, what: o.what, where: o.where, when: o.when, text: o.text,
      m: (o.m || []).map(function (m) { return { t: m.t, w: m.w, d: m.d, h: m.h, s: m.s, u: m.u }; }) };
  });
}
/* für Cortana (Lese-Schlüssel): alles Offene und was sich in den letzten 7 Tagen geändert hat */
function list_() { const old = Date.now() - 7 * 864e5; return all_().filter(function (o) { return !closed_(o) || changed_(o) > old; }); }
function save_(q) {
  const p = props_(), key = 'r_' + String(q.id), raw = p.getProperty(key);
  if (!raw) return { ok: true, gone: true };
  const o = JSON.parse(raw), old = o.m || [];
  if (!Array.isArray(q.m) || !q.m.length) throw new Error('Keine Missionen');
  o.m = q.m.slice(0, 6).map(function (m, i) {
    const was = old[i], s = STATES.indexOf(m.s) >= 0 ? m.s : 'pending';
    if (was && was.s !== 'pending' && s === 'pending') return was; // Entschiedenes wird nie wieder offen
    const n = { t: clip_(m.t, 160), n: clip_(m.n, 300), w: clip_(m.w, 160), d: clip_(m.d, 10), h: clip_(m.h, 5), s: s, u: was && was.s === s ? was.u : Date.now() };
    if (m.l) n.l = { n: clip_(m.l.n, 80), a: +m.l.a, o: +m.l.o, q: clip_(m.l.q, 20), addr: clip_(m.l.addr, 120) };
    return n;
  });
  if (closed_(o)) { o.text = clip_(o.text, 300); o.m.forEach(function (m) { delete m.l; delete m.n; }); } // Historie schlank halten
  p.setProperty(key, JSON.stringify(o));
  return { ok: true, m: o.m };
}
