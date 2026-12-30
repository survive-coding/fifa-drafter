/**
 * @OnlyCurrentDoc
 */
const HEADERS = {
  Managers: ['name','budget','group'],
  Footballers: ['ID','Name','Team','Position','Cost','Rating'],
  Teams: ['manager','ids','cost','at','formation']
};
// Ejecutar una vez para crear las pestañas
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).forEach(n => { if (!ss.getSheetByName(n)) ss.insertSheet(n).appendRow(HEADERS[n]); });
}
const sheet = n => SpreadsheetApp.getActive().getSheetByName(n);
const rows = n => sheet(n).getDataRange().getValues().slice(1).filter(r => r[0] !== '');
const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const managers = () => rows('Managers').map(r => ({ name: String(r[0]), budget: Number(r[1]), group: String(r[2]) }));
const players = () => rows('Footballers').map(r => ({ id: Number(r[0]), name: String(r[1]), team: String(r[2]), position: String(r[3]).trim(), cost: Number(r[4]), rating: Number(r[5]) }));
const teams = () => rows('Teams').map(r => ({ manager: String(r[0]), ids: JSON.parse(r[1]), formation: String(r[4]) }));

function doGet(e) {
  const f = { managers, players, teams }[e.parameter.action];
  return json(f ? f() : { error: 'Acción desconocida' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const b = JSON.parse(e.postData.contents), all = managers(), me = all.find(m => m.name === b.name);
    if (!me) return json({ error: 'Usuario desconocido' });
    const done = teams();
    if (done.some(t => t.manager === me.name)) return json({ error: 'Ya habías confirmado' });
    const group = all.filter(m => m.group === me.group).map(m => m.name);
    const taken = done.filter(t => group.includes(t.manager)).flatMap(t => t.ids);
    if (b.ids.some(i => taken.includes(i))) return json({ error: 'Algún jugador ya está fichado' });
    const data = players(), squad = b.ids.map(i => data.find(p => p.id === i));
    if (squad.includes(undefined) || new Set(b.ids).size !== b.ids.length || squad.length < 11 || squad.length > 15) return json({ error: 'Plantilla no válida' });
    const cost = squad.reduce((s, p) => s + p.cost, 0);
    if (cost > me.budget) return json({ error: 'Superas el presupuesto' });
    sheet('Teams').appendRow([me.name, JSON.stringify(b.ids), cost, new Date(), "'" + b.formation]);
    SpreadsheetApp.flush();
    return json({ ok: true });
  } finally { lock.releaseLock(); }
}
