const $ = s => document.querySelector(s);
const demo = !CONFIG.sheetsUrl;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => `${Math.round(n*10)/10} ${CONFIG.currency}`;
let managers = [], players = [], byId = {}, teams = [], me = null, tab = 'market', busy = false;
let draft = { ids: [], formation: CONFIG.formations[0] };

function say(t) { $('#msg').textContent = t; setTimeout(() => $('#msg').textContent = '', 4000); }
const lineOf = p => Object.keys(CONFIG.lines).find(k => CONFIG.lines[k].includes(p.position.toUpperCase())) || 'MED';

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

const row = (p, extra = '', cls = '') => `<div class="row ${cls}"><b class="pos ${lineOf(p)}">${esc(p.position)}</b><span class="n">${esc(p.name)}</span><small>${esc(p.team)}</small><span>${money(p.cost)}</span>${extra}</div>`;
const btn = (act, id, label, off) => `<button data-act="${act}" data-id="${id}" ${off ? 'disabled' : ''}>${label}</button>`;

function market() {
  const q = $('#q').value.toLowerCase(), line = $('#line').value, sort = $('#sort').value;
  const left = me.budget - total(squad(current()));
  const locked = !!mine(), full = current().ids.length >= 11 + CONFIG.benchSize;
  return players
    .filter(p => (!line || lineOf(p) === line) && `${p.name} ${p.team}`.toLowerCase().includes(q))
    .sort((a, b) => sort === 'cost' ? b.cost - a.cost : a[sort].localeCompare(b[sort]))
    .map(p => {
      const who = owner(p.id), has = current().ids.includes(p.id);
      if (who && who !== me.name) return row(p, `<em>${esc(who)}</em>`, 'taken');
      if (locked) return row(p, has ? '✓' : '');
      return row(p, has ? btn('del', p.id, '✓') : btn('add', p.id, '+', full || p.cost > left));
    }).join('');
}

function team() {
  const t = current(), locked = !!mine(), { slots, xi, bench, full } = lineup(t);
  const pitch = Object.keys(slots).map(l => '<div>' + Array.from({ length: slots[l] }, (_, i) => {
    const p = xi[l][i];
    return p ? `<span class="spot full"><i>${esc(p.team)}</i><span>${esc(p.name)}</span></span>`
             : `<span class="spot"><i>+</i><span>${l}</span></span>`;
  }).join('') + '</div>').join('');
  const del = p => locked ? '' : btn('del', p.id, '✕');
  return `<select id="formation" ${locked ? 'disabled' : ''}>${CONFIG.formations.map(f => `<option ${f === t.formation ? 'selected' : ''}>${f}</option>`).join('')}</select>
  <div class="pitch">${pitch}</div>
  <h2>Once inicial</h2>${Object.values(xi).reverse().flat().map(p => row(p, del(p))).join('')}
  <h2>Banquillo ${bench.length}/${CONFIG.benchSize}</h2>${bench.map(p => row(p, locked ? '' : btn('up', p.id, '▲') + del(p))).join('')}
  ${locked ? '<p>✅ Equipo confirmado</p>' : `<p><button class="ok" data-act="confirm" ${full && bench.length <= CONFIG.benchSize && !busy ? '' : 'disabled'}>Confirmar</button> ${full ? '' : 'Completa el once para confirmar.'}</p>`}`;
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

function render() {
  if (!me) return;
  const t = current(), spent = total(squad(t));
  $('#budget').innerHTML = `<span>${esc(me.name)} · ${squad(t).length} fichajes</span><b>Quedan ${money(me.budget - spent)}</b>`;
  $('#filters').hidden = tab !== 'market';
  $('#view').innerHTML = { market, team, rivals }[tab]();
  document.querySelectorAll('nav button').forEach(b => b.className = b.dataset.tab === tab ? 'on' : '');
}

const save = () => localStorage.setItem('fifa-draft-' + me.name, JSON.stringify(draft));

async function refresh() {
  try {
    teams = await api('teams');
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
  busy = false; refresh();
}

function enter(name) {
  me = managers.find(m => m.name === name);
  if (!me) return;
  sessionStorage.setItem('fifa-me', name);
  draft = JSON.parse(localStorage.getItem('fifa-draft-' + name)) || draft;
  $('#login').hidden = true; $('#main').hidden = false;
  refresh();
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const { act, tab: to } = b.dataset, id = Number(b.dataset.id);
  if (b.id === 'enter') return enter($('#who').value);
  if (to) { tab = to; scrollTo(0, 0); render(); return refresh(); }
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
  if (e.target.id !== 'who') render();
});

(async () => {
  try {
    [managers, players] = await Promise.all([api('managers'), api('players')]);
    players.forEach(p => byId[p.id] = p);
    $('#who').innerHTML = managers.map(m => `<option>${esc(m.name)}</option>`).join('');
    enter(sessionStorage.getItem('fifa-me'));
    setInterval(() => me && refresh(), 30000);
  } catch { $('#msg').textContent = 'No se han podido cargar los datos'; }
})();
