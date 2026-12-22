/* Cortana · Missionsanfragen (Google Apps Script).
   Ein kleiner Briefkasten: Die Anfrage-Seite wirft mit dem SENDE-Schlüssel etwas ein, Cortana holt es mit dem LESE-Schlüssel ab.
   Braucht KEINE Berechtigungen im Google-Konto (kein Gmail, kein Kalender, kein Drive).
   Einrichten: Cortana → Einstellungen → „Missionsanfragen“ – dort wird der Code mit deinen Schlüsseln kopiert. */
const READ = '%READ%';
const SEND = '%SEND%';
const MAX = 60; // so viele offene Anfragen passen in den Briefkasten

function doPost(e) {
  let r;
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (READ.indexOf('%') === 0) throw new Error('Schlüssel fehlen im Skript');
    if (q.key === SEND && q.action === 'send') r = send_(q);
    else if (q.key !== READ) throw new Error('Falscher Schlüssel');
    else if (q.action === 'ping') r = { ok: true, v: 1 };
    else if (q.action === 'list') r = { ok: true, items: list_() };
    else if (q.action === 'done') r = done_(q.ids);
    else throw new Error('Unbekannte Aktion');
  } catch (err) { r = { error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('Cortana-Missionsanfragen läuft.'); }

function clip_(s, n) { return String(s || '').trim().slice(0, n); }
function send_(q) {
  const o = { what: clip_(q.what, 200), where: clip_(q.where, 160), when: clip_(q.when, 100), text: clip_(q.text, 1500), t: Date.now() };
  if (!o.what && !o.text) throw new Error('Leere Anfrage');
  const id = /^[a-z0-9]{6,40}$/.test(q.id || '') ? q.id : Utilities.getUuid().replace(/-/g, '');
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('r_' + id)) return { ok: true }; // schon da (zweiter Versuch nach Netzfehler)
  if (list_().length >= MAX) throw new Error('Briefkasten voll');
  p.setProperty('r_' + id, JSON.stringify(o));
  return { ok: true };
}
function list_() {
  const all = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all).filter(function (k) { return k.indexOf('r_') === 0; })
    .map(function (k) { const o = JSON.parse(all[k]); o.id = k.slice(2); return o; })
    .sort(function (a, b) { return a.t - b.t; });
}
function done_(ids) {
  const p = PropertiesService.getScriptProperties();
  (Array.isArray(ids) ? ids : []).slice(0, MAX).forEach(function (id) { p.deleteProperty('r_' + String(id)); });
  return { ok: true };
}
