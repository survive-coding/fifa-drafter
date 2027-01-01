const $ = s => document.querySelector(s);
const demo = !CONFIG.sheetsUrl;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => String(Math.round(n * 10) / 10);
const gem = n => `<span class="gem ${n > 85 ? 'gold' : n > 80 ? 'silver' : n > 75 ? 'bronze' : ''}">${money(n)}</span>`;
const FORMATIONS = ['4-3-3','4-4-2','3-5-2','3-4-3','5-3-2','4-5-1','5-4-1','5-2-3'];
let managers = [], players = [], byId = {}, teams = [], me = null, tab = 'market', busy = false;
let draft = { ids: [], formation: FORMATIONS[0] };

function say(t) { $('#msg').textContent = t; setTimeout(() => $('#msg').textContent = '', 4000); }
const lineOf = p => p.line ||= Object.keys(CONFIG.lines).find(k => CONFIG.lines[k].includes(p.position.toUpperCase())) || 'MED';
const BENCH = 4, PAGE = 100, collator = new Intl.Collator('es'), sorted = {};
let shown = PAGE, lastTeams = '', timer;

function parseCsv(t) {
  const out = []; let r = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += c; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',') { r.push(cell); cell = ''; }
    else if (c === '\n') { r.push(cell); out.push(r); r = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || r.length) { r.push(cell); out.push(r); }
  return out;
}
// País (nombre en inglés) -> emoji de bandera
const key = s => String(s).normalize('NFD').replace(/&/g, 'and').toLowerCase().replace(/[^a-z]/g, '');
const emoji = code => String.fromCodePoint(...[...code].map(c => 127397 + c.charCodeAt(0)));
const tagFlag = code => String.fromCodePoint(127988, ...[...code].map(c => 917504 + c.charCodeAt(0)), 917631);
const flags = {};
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const AZ = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
AZ.forEach(a => AZ.forEach(b => {
  const code = a + b, name = regions.of(code);
  if (name && Intl.getCanonicalLocales('und-' + code)[0] === 'und-' + code && !['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB'].includes(code)) flags[key(name)] = emoji(code);
}));
Object.entries({ KR: 'Korea Republic', KP: 'Korea DPR', CN: 'China PR', CI: 'Ivory Coast|Cote d Ivoire', US: 'USA', CZ: 'Czech Republic', TR: 'Turkey|Turkiye', NL: 'Holland', IE: 'Republic of Ireland', CD: 'DR Congo|Congo DR', CG: 'Congo', CV: 'Cape Verde|Cabo Verde|Cape Verde Islands', BA: 'Bosnia and Herzegovina', MK: 'North Macedonia', TW: 'Chinese Taipei', GM: 'Gambia', GB: 'Northern Ireland', MM: 'Myanmar', HK: 'Hong Kong', PS: 'Palestine', KN: 'Saint Kitts and Nevis', LC: 'Saint Lucia', VC: 'Saint Vincent and the Grenadines' })
  .forEach(([code, names]) => names.split('|').forEach(n => flags[key(n)] = emoji(code)));
Object.assign(flags, { england: tagFlag('gbeng'), scotland: tagFlag('gbsct'), wales: tagFlag('gbwls') });

async function loadPlayers() {
  const res = await fetch(CONFIG.playersCsv, { cache: 'no-cache' }).catch(() => null);
  if (!res || !res.ok) return api('players');
  const [head, ...data] = parseCsv((await res.text()).replace(/^\uFEFF/, ''));
  const col = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  const num = v => Number(String(v).replace(',', '.'));
  return data.filter(r => r[col.id]).map(r => ({ id: num(r[col.id]), name: r[col.name], team: r[col.team], flag: flags[key(r[col.country ?? col.pais ?? col['país']] || '')] || '', position: r[col.position].trim(), cost: num(r[col.cost]), rating: num(r[col.rating ?? col.cost]) }));
}

async function api(action, body) {
  if (demo) {
    const saved = JSON.parse(localStorage.getItem('fifa-teams') || '[]');
    if (action === 'managers') return CONFIG.demoManagers;
    if (action === 'players') return CONFIG.demoPlayers;
    if (action === 'teams') return saved;
    if (saved.some(t => t.manager === body.name || t.ids.some(i => body.ids.includes(i)))) return { error: 'Equipo o jugador ya confirmado' };
    saved.push({ manager: body.name, ids: body.ids, formation: body.formation });
    localStorage.setItem('fifa-teams', JSON.stringify(saved));
    return { ok: true };
  }
  const r = body
    ? await fetch(CONFIG.sheetsUrl, { method: 'POST', body: JSON.stringify(body) })
    : await fetch(`${CONFIG.sheetsUrl}?action=${action}`);
  return r.json();
}

const mine = () => teams.find(t => t.manager === me.name);
const current = () => mine() || draft;
const squad = t => t.ids.map(i => byId[i]).filter(Boolean);
const total = list => list.reduce((s, p) => s + p.cost, 0);
function owner(id) {
  const t = teams.find(t => t.ids.includes(id) && managers.some(m => m.name === t.manager && m.group === me.group));
  return t && t.manager;
}
// Titulares por orden de la lista; el resto, al banquillo
function lineup(t) {
  const [d, m, f] = t.formation.split('-').map(Number);
  const slots = { DEL: f, MED: m, DEF: d, POR: 1 };
  const xi = { DEL: [], MED: [], DEF: [], POR: [] }, bench = [];
  squad(t).forEach(p => { const l = lineOf(p); (xi[l].length < slots[l] ? xi[l] : bench).push(p); });
  return { slots, xi, bench, full: Object.keys(slots).every(l => xi[l].length === slots[l]) };
}

const row = (p, extra = '', cls = '') => `<div class="row ${cls}"><b class="pos ${lineOf(p)}">${esc(p.position)}</b><span class="n"><span class="nm"><span>${esc(p.name)}</span>${tab === 'market' && p.flag ? `<i>${p.flag}</i>` : ''}</span><small>${esc(p.team)}</small></span>${gem(p.cost)}${extra}</div>`;
const btn = (act, id, label, off) => `<button data-act="${act}" data-id="${id}" ${off ? 'disabled' : ''}>${label}</button>`;

function market() {
  const q = $('#q').value.trim().toLowerCase(), line = $('#line').value, range = $('#range').value, asc = $('#dir').textContent === '↑';
  const [min, max] = range ? range.split('-').map(Number) : [-Infinity, Infinity];
  const left = me.budget - total(squad(current()));
  const locked = !!mine(), { slots, xi, bench } = lineup(current());
  const noRoom = p => bench.length >= BENCH && xi[lineOf(p)].length >= slots[lineOf(p)];
  const group = new Set(managers.filter(m => m.group === me.group).map(m => m.name));
  const owners = new Map(teams.filter(t => group.has(t.manager)).flatMap(t => t.ids.map(i => [i, t.manager])));
  const picked = new Set(current().ids);
  const key = asc ? 'asc' : 'desc';
  sorted[key] ||= [...players].sort((a, b) => (asc ? a.cost - b.cost : b.cost - a.cost) || collator.compare(a.name, b.name));
  const found = sorted[key].filter(p => (!line || lineOf(p) === line) && p.cost >= min && p.cost <= max && (!q || p.search.includes(q)));
  return found.slice(0, shown).map(p => {
    const who = owners.get(p.id), has = picked.has(p.id);
    if (who && who !== me.name) return row(p, `<em>${esc(who)}</em>`, 'taken');
    if (locked) return row(p, has ? '✓' : '');
    return row(p, has ? btn('del', p.id, '✓') : btn('add', p.id, '+', noRoom(p) || p.cost > left));
  }).join('') + `<p>${Math.min(shown, found.length)} de ${found.length} jugadores</p>`;
}

function team() {
  const t = current(), locked = !!mine(), { slots, xi, bench, full } = lineup(t);
  const pitch = Object.keys(slots).map(l => '<div>' + Array.from({ length: slots[l] }, (_, i) => {
    const p = xi[l][i];
    return p ? `<span class="spot full"><i class="${l}">${esc(p.position)}</i><span>${esc(p.name)}</span></span>`
             : `<span class="spot"><i class="${l}">+</i><span>${l}</span></span>`;
  }).join('') + '</div>').join('');
  const del = p => locked ? '' : btn('del', p.id, '✕');
  return `<select id="formation" ${locked ? 'disabled' : ''}>${FORMATIONS.map(f => `<option ${f === t.formation ? 'selected' : ''}>${f}</option>`).join('')}</select>
  <div class="pitch">${pitch}</div>
  <h2>Once inicial</h2>${Object.values(xi).reverse().flat().map(p => row(p, del(p))).join('')}
  <h2>Banquillo ${bench.length}/${BENCH}</h2>${bench.map(p => row(p, locked ? '' : btn('up', p.id, '▲') + del(p))).join('')}
  ${locked ? '<p>✅ Equipo confirmado</p>' : `<p><button class="ok" data-act="confirm" ${full && bench.length === BENCH && !busy ? '' : 'disabled'}>Confirmar</button> ${full && bench.length === BENCH ? '' : `Para confirmar: once completo y ${BENCH} suplentes exactos.`}</p>`}`;
}

function rivals() {
  const open = [...document.querySelectorAll('details[open]')].map(d => d.dataset.name);
  const list = managers.filter(m => m.name !== me.name && m.group === me.group).map(m => {
    const t = teams.find(t => t.manager === m.name);
    if (!t) return `<details><summary>${esc(m.name)}: sin confirmar</summary></details>`;
    const s = squad(t), avg = s.length ? (s.reduce((a, p) => a + p.rating, 0) / s.length).toFixed(1) : '-';
    return `<details data-name="${esc(m.name)}" ${open.includes(m.name) ? 'open' : ''}><summary><b>${esc(m.name)}</b> · ⭐ ${avg}</summary>${s.map(p => row(p)).join('')}</details>`;
  }).join('');
  return `<p><button data-act="refresh">Actualizar</button></p>${list}`;
}

const table = (head, rows) => `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.split('|').map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
function format() {
  return `<h1>Americano 2v2</h1>
  <p>Clasificatorio para finales. Cada jugador descansa una vez y cada pareja posible juega un partido. Handicap de estrellas para equilibrar. Sin prórroga, directo a penaltis.</p>
  ${table(['Partido', 'Descansa', 'Pareja A', 'Pareja B'], [
    '1|Víctor|Bernat + David: 4,5★|Juan + José: 4★',
    '2|David|Víctor + José: 4★|Bernat + Juan: 4★',
    '3|José|David + Juan: 4★|Víctor + Bernat: 3,5★',
    '4|Juan|José + Bernat: 5★|David + Víctor: 3,5★',
    '5|Bernat|Juan + Víctor: 2★|José + David: 5★'])}
  <p>Clasificación final por puntos (diferencia de goles si empate, al azar después).</p>
  <h1>Finales 1v1</h1>
  <p>Jugadores escogen equipo (o crean el suyo) en base a la tabla:</p>
  ${table(['Nombre', 'Estrellas', 'Presupuesto'], ['Víctor|2,5★|950', 'Juan|3★|1000', 'David|4,5★|1200', 'Bernat|4,5★|1200', 'José|5★|1300'])}
  <p><b>1ª ronda:</b> 1º (libre), 2º vs 5º, 3º vs 4º. Prórroga y penaltis.</p>
  <p>Final triangular después. Ganador por victorias o por goles en caso de empate.</p>`;
}

function render() {
  if (!me) return;
  const t = current(), spent = total(squad(t));
  $('#budget').innerHTML = `<span>${esc(me.name)} · ${squad(t).length} fichajes</span><b>Quedan ${money(me.budget - spent)}</b>`;
  $('#filters').hidden = tab !== 'market';
  $('#view').innerHTML = { market, team, rivals, format }[tab]();
  document.querySelectorAll('nav button').forEach(b => b.className = b.dataset.tab === tab ? 'on' : '');
}

const save = () => localStorage.setItem('fifa-draft-' + me.name, JSON.stringify(draft));

async function refresh() {
  try {
    const next = await api('teams'), sig = JSON.stringify(next);
    if (sig === lastTeams) return;
    teams = next; lastTeams = sig;
    const lost = mine() ? [] : draft.ids.filter(owner);
    if (lost.length) { draft.ids = draft.ids.filter(i => !lost.includes(i)); save(); say('Te han quitado: ' + lost.map(i => byId[i]?.name).join(', ')); }
    render();
  } catch { say('Sin conexión con la hoja'); }
}

async function confirmTeam() {
  if (!confirm('¿Estás seguro? No podrás realizar cambios tras confirmar.') || !confirm('Última comprobación: ¿confirmar equipo?')) return;
  busy = true; render();
  try {
    const r = await api('confirm', { action: 'confirm', name: me.name, ids: draft.ids, formation: draft.formation });
    if (r.error) say(r.error);
  } catch { say('No se pudo confirmar. Actualiza y comprueba.'); }
  busy = false; render(); refresh();
}

function enter(name) {
  me = managers.find(m => m.name === name);
  if (!me) return;
  sessionStorage.setItem('fifa-me', name);
  draft = JSON.parse(localStorage.getItem('fifa-draft-' + name)) || draft;
  $('#login').hidden = true; $('#main').hidden = false;
  $('#line').value = '';
  render();
  refresh();
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const { act, tab: to } = b.dataset, id = Number(b.dataset.id);
  if (b.id === 'dir') { b.textContent = b.textContent === '↓' ? '↑' : '↓'; shown = PAGE; return render(); }
  if (b.id === 'enter') return enter($('#who').value);
  if (to) { tab = to; shown = PAGE; scrollTo(0, 0); render(); return refresh(); }
  if (act === 'refresh') return refresh();
  if (act === 'confirm') return confirmTeam();
  if (!act) return;
  draft.ids = draft.ids.filter(i => i !== id);
  if (act === 'add') draft.ids.push(id);
  if (act === 'up') draft.ids.unshift(id);
  save(); render();
});
document.addEventListener('input', e => {
  if (e.target.id === 'formation') { draft.formation = e.target.value; save(); }
  if (e.target.id === 'who') return;
  shown = PAGE; clearTimeout(timer);
  timer = setTimeout(render, e.target.id === 'q' ? 250 : 0);
});

addEventListener('scroll', () => {
  if (me && tab === 'market' && shown < players.length && innerHeight + scrollY > document.body.offsetHeight - 600) { shown += PAGE; render(); }
}, { passive: true });

(async () => {
  try {
    [managers, players] = await Promise.all([api('managers'), loadPlayers()]);
    players.forEach(p => { byId[p.id] = p; p.search = `${p.name} ${p.team}`.toLowerCase(); });
    $('#who').innerHTML = managers.map(m => `<option>${esc(m.name)}</option>`).join('');
    $('#loading').hidden = true; $('#who').hidden = false; $('#enter').hidden = false;
    enter(sessionStorage.getItem('fifa-me'));
    setInterval(() => me && refresh(), 30000);
  } catch { $('#loading').hidden = true; $('#msg').textContent = 'No se han podido cargar los datos'; }
})();
