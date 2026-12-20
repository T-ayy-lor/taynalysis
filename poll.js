/* End of season availability poll. poll.html saves to the server (PUT /api/poll/vote, read back from data/poll/votes.json);
   poll-demo.html loads window.POLL_DEMO (poll-demo-data.js) and saves nothing.
   Times are stored as half-hour steps from 9:00 AM Eastern (0) to 3:00 AM (36) and shown in the viewer's own time zone. */
'use strict';
const COL = {deathknight: '#C41E3A', demonhunter: '#A330C9', druid: '#FF7C0A', evoker: '#33937F', hunter: '#AAD372', mage: '#3FC7EB',
  monk: '#00FF98', paladin: '#F48CBA', priest: '#FFFFFF', rogue: '#FFF468', shaman: '#0070DD', warlock: '#8788EE', warrior: '#C69B6D'};
// the 23 raiders, fixed (same names as POLL_ROSTER in server/upload_server.py): name, class, role, emoji
const ROSTER = [['Integralgrip', 'deathknight', 'tank', '💪'], ['Phurry', 'warrior', 'tank', '🦊'], ['Roychi', 'monk', 'heal', '🐼'],
  ['Skwup', 'paladin', 'heal', '😇'], ['Snakespeare', 'priest', 'heal', '🐍'], ['Zynzii', 'shaman', 'heal', '🌊'],
  ['Cydk', 'deathknight', 'dps', '☠️'], ['Jeckw', 'rogue', 'dps', '🗡️'], ['Sueldh', 'demonhunter', 'dps', '🦇'], ['Tayluor', 'paladin', 'dps', '☀️'],
  ['Waynegry', 'warrior', 'dps', '😤'], ['Whispersix', 'warrior', 'dps', '🍆'], ['Agilitÿ', 'hunter', 'dps', '👾'], ['Aktapewpew', 'hunter', 'dps', '🏹'],
  ['Bowbot', 'hunter', 'dps', '🤖'], ['Calexanich', 'priest', 'dps', '👻'], ['Daragnos', 'warlock', 'dps', '🐉'], ['Kiirelan', 'druid', 'dps', '🦉'],
  ['Monostereo', 'warlock', 'dps', '🎧'], ['Neineimuu', 'mage', 'dps', '❄️'], ['Progenesis', 'demonhunter', 'dps', '🧬'], ['Spellrift', 'mage', 'dps', '🌀'],
  ['Yuña', 'priest', 'dps', '💜']];
const RINFO = Object.fromEntries(ROSTER.map(r => [r[0], r]));
const T = ROSTER.length, N = 36;                       // raiders; half-hour steps from 9:00 AM to 3:00 AM
const PDAYS = ['tue', 'fri', 'sat', 'sun', 'mon'], DAYNAME = {tue: 'Tuesday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday', mon: 'Monday'};
const WKEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const FIRST = '2026-12-29', LAST = '2027-02-15', WEEKS = 7;
const RAID = [23, 29];                                 // 8:30 PM - 11:30 PM Eastern
const DEMO = window.POLL_DEMO || null;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- dates (calendar dates as 'YYYY-MM-DD'; done in UTC so no time zone can shift them) ----------
const D = iso => new Date(iso + 'T12:00:00Z');
const isoOf = d => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = D(iso); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const dow = iso => D(iso).getUTCDay();
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const shortDate = iso => `${MON[D(iso).getUTCMonth()]} ${D(iso).getUTCDate()}`;
const chipDate = iso => `${MON[D(iso).getUTCMonth()]} ${ord(D(iso).getUTCDate())}`;
const DATES = Array.from({length: WEEKS * 7}, (_, i) => addDays(FIRST, i));
// today in Eastern time (the raid's clock); the demo is pinned before the season starts
function eastern(){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return {date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute};
}
const today = () => DEMO ? DEMO.today : eastern().date;
const weekOf = iso => Math.max(0, Math.min(WEEKS - 1, Math.floor((D(iso) - D(FIRST)) / 864e5 / 7)));

// ---------- the viewer's time zone: Eastern is EST (-5:00) all season (Dec - Feb) ----------
const REF = new Date('2027-01-15T17:00:00Z');
const DELTA = -REF.getTimezoneOffset() + 300;          // minutes the viewer's clock is ahead of Eastern
const TZ = (() => { try { return new Intl.DateTimeFormat('en-US', {timeZoneName: 'short'}).formatToParts(REF).find(x => x.type === 'timeZoneName').value; }
  catch (e) { return 'local time'; } })();
const clock = (min, compact) => { min = ((min % 1440) + 1440) % 1440; const h = Math.floor(min / 60), m = min % 60, h12 = h % 12 || 12, ap = h < 12 ? 'AM' : 'PM';
  return compact ? `${h12}${m ? ':' + String(m).padStart(2, '0') : ''}${ap[0]}` : `${h12}:${String(m).padStart(2, '0')}${ap}`; };
const slotTime = (s, compact) => clock(9 * 60 + s * 30 + DELTA, compact);   // a step's start in the viewer's time

// ---------- state ----------
let votes = DEMO ? JSON.parse(JSON.stringify(DEMO.votes)) : {};
let me = DEMO ? DEMO.me : (localStorage.getItem('tay-poll-me') || '');
if (me && !RINFO[me]) me = '';
let draft = null;          // the picked raider's answers while editing (days with only a start time live here, never saved)
let panelAt = 0;           // which availability panel is shown
let week = weekOf(today());
const openDays = new Set();  // phone: days whose "Who's free" list is open

const blankRec = () => ({q: [null, null], w: [{end: LAST, d: {}}]});
const recOf = n => votes[n] ? {q: votes[n].q.slice(), w: votes[n].w.map(x => ({end: x.end, d: {...x.d}}))} : blankRec();
const voted = n => { const r = votes[n]; return !!r && (r.q.some(a => a) || r.w.some(x => Object.keys(x.d).length)); };
const noCount = qi => ROSTER.filter(r => votes[r[0]] && votes[r[0]].q[qi] === 'no').length;
// cancelled raid nights: Christmas week (Dec 23rd / 24th) and Dec 31st always; Dec 30th once 4+ raiders answer "no"
const CANCELLED = ['2026-12-23', '2026-12-24', '2026-12-31'];
const cancelled = iso => CANCELLED.includes(iso) || (iso === '2026-12-30' && noCount(0) >= 4);
const isRaid = iso => [3, 4].includes(dow(iso));
// a raider's [from, to] on a date: the panel whose dates cover it (panel n runs from the day after panel n-1's end)
// a raider who answered "no" to a third night has no availability (Taylor 2026-12-20): their saved times stay in their record
// (back if they switch to "yes") but count nowhere: calendars, 20+ outlines, "Who's free", their own stripes
const noThird = rec => !!rec && rec.q[1] === 'no';
function timesOn(rec, iso){
  if (!rec || noThird(rec)) return null;
  const k = WKEY[dow(iso)], w = rec.w.find(x => iso <= x.end);
  return w && w.d[k] || null;
}
function counts(iso){
  const c = new Array(N).fill(0);
  ROSTER.forEach(r => { const t = timesOn(votes[r[0]], iso); if (t) for (let s = t[0]; s < t[1]; s++) c[s]++; });
  return c;
}
// stretches of 1+ hours (2+ steps) with 20+ raiders free
function runs20(c){
  const out = []; let i = 0;
  while (i < N){ if (c[i] >= 20){ let j = i; while (j < N && c[j] >= 20) j++; if (j - i >= 2) out.push([i, j]); i = j; } else i++; }
  return out;
}
// hover text on a 20+ outline (Taylor 2026-12-20: "a tooltip should show the hours in which there's shared availability")
function hlTip(c, a, b){ const n = c.slice(a, b), lo = Math.min(...n), hi = Math.max(...n);
  return ` title="Shared availability: ${slotTime(a)}–${slotTime(b)} (${lo === hi ? lo : `${lo}–${hi}`} raiders free)"`; }
const shade = n => { const a = [0x26, 0x52, 0x36], b = [0x3d, 0xff, 0x7a], t = (Math.min(n, 20) - 1) / 19; return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)) + ')'; };
function remaining(){
  const now = DEMO ? {date: DEMO.today, min: 0} : eastern();
  let n = 0;
  for (let iso = now.date; iso <= LAST; iso = addDays(iso, 1)){
    if (!isRaid(iso) || cancelled(iso)) continue;
    if (iso === now.date && now.min >= 23 * 60 + 30) continue;   // tonight's raid is over
    n++;
  }
  return n;
}

// ---------- saving ----------
let saving = false, pending = false, saveTimer = 0, failTimer = 0;
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.toggle('show', !!msg); }
function commit(){
  // the draft minus half-filled days -> votes (shown at once), then sent
  const rec = {q: draft.q.slice(), w: draft.w.map(x => ({end: x.end, d: Object.fromEntries(Object.entries(x.d).filter(([, v]) => v[0] != null && v[1] != null))}))};
  const same = JSON.stringify(rec) === JSON.stringify(votes[me] ? {q: votes[me].q, w: votes[me].w} : blankRec());
  if (same) return;                                                     // e.g. only half of a day picked: nothing to save yet
  votes[me] = rec;
  renderAll(false);
  if (DEMO) return;
  clearTimeout(saveTimer); saveTimer = setTimeout(send, 120);
}
async function send(){
  if (saving){ pending = true; return; }
  saving = true; pending = false;
  const name = me, rec = votes[name];
  try {
    const r = await fetch('/api/poll/vote', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, q: rec.q, w: rec.w})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'HTTP ' + r.status);
    toast('');
    if (!pending) merge(j.votes);
  } catch (e) {
    toast(`Couldn't save (${e.message}). Trying again…`);
    clearTimeout(failTimer); failTimer = setTimeout(() => { pending = false; send(); }, 4000);
  }
  saving = false;
  if (pending) send();
}
// the server's answers, keeping the picked raider's unsent edits
function merge(server){
  const mine = votes[me];
  const keepMine = me && (saving || pending) && mine;
  const before = JSON.stringify(votes);
  votes = server || {};
  if (keepMine) votes[me] = mine;
  if (JSON.stringify(votes) !== before) renderAll(!editing());
}
const editing = () => !!(document.activeElement && document.activeElement.closest('.panel, .seg')) || $('list').classList.contains('open');
async function refresh(){
  if (DEMO || saving || pending) return;
  try {
    const r = await fetch('data/poll/votes.json?t=' + Date.now(), {cache: 'no-store'});
    if (r.status === 404) return merge({});
    if (r.ok) merge((await r.json()).votes);
  } catch (e) {}
}

// ---------- survey column ----------
function badge(r, on){
  const [n, cls, role, emo] = r, v = voted(n), rec = votes[n];
  const C = {yes: '#5cc28a', no: '#ff6b5e'}, ck = a => `<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="${C[a] || '#6f6a6e'}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7.5l3.5 3.5 6.5-8"/></svg>`;
  const end = v ? `<span class="cks" title="Dec 30th: ${rec.q[0] || 'not answered'} · third night: ${rec.q[1] || 'not answered'}">${ck(rec.q[0])}${ck(rec.q[1])}</span>` : `<span class="em">${emo}</span>`;
  return `<button type="button" class="badge${v ? ' voted' : ''}${on ? ' on' : ''}" data-n="${esc(n)}" role="option" aria-selected="${on}"><i class="ri ${role}"></i><img class="ci" src="img/poll/classicon_${cls}.jpg" alt=""><span class="bn" style="color:${COL[cls]}">${esc(n)}</span>${end}</button>`;
}
function surveyHTML(){
  return `<div class="col">
  <div class="title"><h1><a href="./"><span class="acc">T</span>A<span class="acc">Y</span>NALYSIS</a></h1><h2>End of season<br>availability poll</h2>
    <p class="count"><b data-k="count"></b> scheduled raid night<span data-k="plural">s</span> remain</p></div>
  <div class="slot-note"></div>
  <div class="sec who"><div class="row"><p class="step">who are you?</p><button type="button" class="pick" id="pick" aria-haspopup="listbox" aria-expanded="false"></button></div>
    <div class="list" id="list" role="listbox"></div></div>
  <div class="sec">
    <div class="row"><div class="q">Are you available to raid on Wednesday, December 30th, <span style="white-space:nowrap" data-k="dec30"></span>?</div><div class="seg" data-q="0"><button type="button" data-a="yes">yes</button><button type="button" data-a="no">no</button></div></div>
    <div class="res" data-res="0"></div>
    <div style="height:16px"></div>
    <div class="row"><div class="q">Are you interested in raiding a third night?</div><div class="seg" data-q="1"><button type="button" data-a="yes">yes</button><button type="button" data-a="no">no</button></div></div>
    <div class="res" data-res="1"></div>
  </div>
  <div class="sec"><p class="step avh">enter availability<span class="tzn">times in your time zone: <b>${esc(TZ)}</b></span></p>
    <div class="pw"><button type="button" class="pa l" id="pl" aria-label="Earlier dates"><svg viewBox="0 0 12 22"><path d="M10 2 2 11l8 9"/></svg></button><button type="button" class="pa r" id="pr" aria-label="Later dates"><svg viewBox="0 0 12 22"><path d="M2 2l8 9-8 9"/></svg></button>
      <div class="slide"><div class="track" id="track"></div></div></div></div>
  <div class="sec"><div class="ytv" id="ytv"></div></div>
</div>`;
}
const NOTE = `<div class="note"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#ec8ab8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v5.5l3.5 2"/></svg><span class="t"><span class="m">If your availability changes with time, <b>please update your available times!</b></span><span class="s">if you feel so inclined, I guess.</span></span></div>`;

function renderTitle(){
  const n = remaining();
  document.querySelectorAll('[data-k=count]').forEach(e => e.textContent = n);
  document.querySelectorAll('[data-k=plural]').forEach(e => e.textContent = n === 1 ? '' : 's');
  document.querySelectorAll('[data-k=dec30]').forEach(e => e.textContent = `${slotTime(RAID[0])}–${slotTime(RAID[1])}`);
}
function renderWho(){
  const p = $('pick');
  p.textContent = me || 'select your name';
  p.style.color = me ? COL[RINFO[me][1]] : '';
  const L = $('list');
  if (L.classList.contains('open')) L.innerHTML = ROSTER.map(r => badge(r, r[0] === me)).join('');
}
function renderResults(){
  document.querySelectorAll('[data-res]').forEach(el => {
    const qi = +el.dataset.res, y = ROSTER.filter(r => votes[r[0]] && votes[r[0]].q[qi] === 'yes').length, n = noCount(qi), na = T - y - n;
    el.innerHTML = `<div class="rb">${y ? `<i class="y" style="width:${y / T * 100}%"></i>` : ''}${n ? `<i class="n" style="width:${n / T * 100}%"></i>` : ''}</div>
      <div class="rl"><span><b class="yc">${y}</b> yes</span><span><b class="nc">${n}</b> no</span><span class="na">${na} of ${T} not answered</span></div>`;
  });
  const rec = me ? (draft || recOf(me)) : null;
  document.querySelectorAll('.seg[data-q]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', !!rec && rec.q[+g.dataset.q] === b.dataset.a)));
}
function renderYTV(){
  const left = ROSTER.filter(r => !voted(r[0]));
  $('ytv').innerHTML = `<p class="step">yet to vote <span class="ytc">· ${left.length}</span></p>` +
    (left.length ? left.map(([n, c]) => `<span style="color:${COL[c]}">${esc(n)}</span>`).join('') : '<span class="all">Everyone has voted</span>');
}
// availability panels: panel 0 starts Dec 29th; each later one starts the day after the one before it ends.
// Panels are whole weeks (Taylor 2026-12-20: "the date range selections should be restricted to weeks"): every end date is a
// week's last day, a Monday (Jan 4th ... Feb 15th), so each panel starts on a Tuesday and Dec 29th is never an end.
function renderPanels(){
  const rec = draft || (me ? recOf(me) : blankRec());
  panelAt = Math.min(panelAt, rec.w.length - 1);
  const off = !!me && noThird(rec), lock = !me || off;
  const weekEnd = iso => Math.round((D(iso) - D(FIRST)) / 864e5) % 7 === 6;
  const opts = (from, to, val) => { let h = ''; for (let iso = from; iso <= to; iso = addDays(iso, 1)) if (weekEnd(iso) || iso === val) h += `<option value="${iso}"${iso === val ? ' selected' : ''}>${chipDate(iso)}</option>`; return h; };
  const tsel = (pi, k, side, v, other) => {
    let h = `<option value="">--:-- --</option>`;
    for (let s = side ? 1 : 0; s <= (side ? N : N - 1); s++){
      const bad = other != null && (side ? s <= other : s >= other);
      h += `<option value="${s}"${s === v ? ' selected' : ''}${bad ? ' disabled' : ''}>${slotTime(s)}</option>`;
    }
    const need = v == null && other != null;
    return `<span class="ts"><select data-p="${pi}" data-k="${k}" data-side="${side}" class="${v != null ? 'set' : ''}${need ? ' need' : ''}"${lock ? ' disabled' : ''} aria-label="${DAYNAME[k]} ${side ? 'end' : 'start'} time">${h}</select></span>`;
  };
  $('track').innerHTML = rec.w.map((w, pi) => {
    const start = pi ? addDays(rec.w[pi - 1].end, 1) : FIRST;
    const lo = [addDays(start, 1), today()].sort().pop();
    const half = PDAYS.filter(k => w.d[k] && (w.d[k][0] == null) !== (w.d[k][1] == null));
    return `<div class="panel${lock ? ' locked' : ''}${off ? ' nothird' : ''}">
      <div class="range"><span class="chip">${chipDate(start)}</span><span class="dash">–</span><select class="chip" data-end="${pi}"${lock ? ' disabled' : ''} aria-label="Last day these times are for">${opts(lo > w.end ? w.end : lo, LAST, w.end)}</select></div>
      ${PDAYS.map(k => { const t = w.d[k] || [null, null], full = t[0] != null && t[1] != null;
        return `<div class="day"><b>${full ? '<span class="ok">✓</span>' : ''}${DAYNAME[k]}</b>${tsel(pi, k, 0, t[0], t[1])}<span class="dash">–</span>${tsel(pi, k, 1, t[1], t[0])}</div>`; }).join('')}
      <div class="hint">${off ? 'You answered "no" to a third night, so there\'s nothing to enter. Switch it to "yes" to add your times.' : lock ? 'Pick your name in "who are you?" first.' : half.length ? `Pick ${half.map(k => DAYNAME[k]).join(' and ')}'s other time to save it.` : ''}</div>
    </div>`;
  }).join('');
  $('track').style.transform = `translateX(${-panelAt * 100}%)`;
  $('pl').classList.toggle('lit', panelAt > 0);
  $('pr').classList.toggle('lit', panelAt < rec.w.length - 1);
}
function startEdit(){ if (!draft) draft = recOf(me); }
function setEnd(pi, end){
  if (!end) return;                                                     // never a blank end date
  startEdit();
  const w = draft.w;
  w[pi].end = end;
  if (end === LAST) w.length = pi + 1;                                    // runs to the end again: later panels go
  else {
    for (let j = pi + 1; j < w.length;) if (w[j].end <= addDays(w[j - 1].end, 1)) w.splice(j, 1); else j++;   // must end after it starts
    if (w[w.length - 1].end !== LAST) w.push({end: LAST, d: {}});        // a new panel from the next day to Feb 15th
  }
  commit(); renderPanels();
}
function setTime(pi, k, side, v){
  startEdit();
  const d = draft.w[pi].d, t = d[k] ? d[k].slice() : [null, null];
  if (v == null){ delete d[k]; }                                          // blank either one: the day is blank
  else { t[side] = v; if (t[0] != null && t[1] != null && t[1] <= t[0]) t[1 - side] = null; d[k] = t; }
  commit(); renderPanels();
}
function pickName(n){
  me = n; draft = null; panelAt = 0;
  if (!DEMO) localStorage.setItem('tay-poll-me', n);
  closeList(); renderAll(true);
}
function needName(){ const p = $('pick'); p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash'); p.scrollIntoView({block: 'nearest', behavior: 'smooth'}); }
function openList(){ const L = $('list'); L.classList.add('open'); $('pick').setAttribute('aria-expanded', 'true'); renderWho(); }
function closeList(){ const L = $('list'); if (!L) return; L.classList.remove('open'); $('pick').setAttribute('aria-expanded', 'false'); }

function bindSurvey(root){
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'pick'){ $('list').classList.contains('open') ? closeList() : openList(); return; }
    if (b.classList.contains('badge')) return pickName(b.dataset.n);
    if (b.closest('.seg[data-q]')){
      if (!me) return needName();
      startEdit(); draft.q[+b.closest('.seg').dataset.q] = b.dataset.a; commit(); renderPanels(); return;   // a third-night "no" locks the times
    }
    if (b.id === 'pl' && panelAt > 0){ panelAt--; renderPanels(); }
    if (b.id === 'pr' && b.classList.contains('lit')){ panelAt++; renderPanels(); }
  });
  root.addEventListener('change', e => {
    const s = e.target;
    if (s.dataset.end != null) return setEnd(+s.dataset.end, s.value);
    if (s.dataset.k) setTime(+s.dataset.p, s.dataset.k, +s.dataset.side, s.value === '' ? null : +s.value);
  });
  root.addEventListener('pointerdown', e => { if (!me && e.target.closest('.panel')) needName(); });
}
document.addEventListener('click', e => { if (!e.target.closest('.who')) closeList(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeList(); });

// ---------- calendars ----------
const XSVG = '<svg class="xx" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M4 6 96 94M96 6 4 94" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
const steps = () => Array.from({length: 20}, (_, i) => `<span><i style="background:${shade(i + 1)}"></i>${i === 19 ? '20+' : i + 1}</span>`).join('');
const myTimes = iso => me && !isRaid(iso) ? timesOn(votes[me], iso) : null;
const raidText = () => `${slotTime(RAID[0])}–${slotTime(RAID[1])}`;
function monthHTML(){
  const td = today();
  let h = `<div class="mgrid">` + ['Week', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday'].map(t => `<div class="hd${/Wed|Thu/.test(t) ? ' off' : ''}">${t}</div>`).join('');
  const ticks = [[0, 1], [3], [6, 1], [9], [12, 1], [15], [18, 1]];
  const ax = ticks.map(([hh, l]) => `${l ? `<span class="${hh === 0 || hh === 18 ? 'end' : ''}" style="top:${hh / 18 * 100}%">${slotTime(hh * 2)}</span>` : ''}<i style="top:${hh / 18 * 100}%"></i>`).join('');
  for (let w = 0; w < WEEKS; w++){
    const s = DATES[w * 7], e = DATES[w * 7 + 6];
    h += `<div class="mwk" data-week="${w}" title="Show week ${w + 1} in the weekly calendar"><span class="wn">${w + 1}</span><span class="wr">${shortDate(s)} – ${shortDate(e)}</span><div class="maxis">${ax}</div></div>`;
    for (let i = 0; i < 7; i++){
      const iso = DATES[w * 7 + i], d = D(iso), dd = d.getUTCDate(), off = isRaid(iso), cx = cancelled(iso);
      const lbl = dd === 1 ? `<b>${MON[d.getUTCMonth()].toUpperCase()}</b>1` : dd;
      let fill = '';
      const c = off ? null : counts(iso), R = c ? runs20(c) : [], edge = new Set(R.flat());
      for (let t = 2; t < N; t += 2) if (!edge.has(t)) fill += `<div class="tk" style="top:${t / N * 100}%"></div>`;
      if (c){ c.forEach((n, k) => { if (n) fill += `<div class="seg2" style="top:${k / N * 100}%;height:${100 / N}%;background:${shade(n)}"></div>`; });
        R.forEach(([a, b]) => fill += `<div class="hlo"${hlTip(c, a, b)} style="top:calc(${a / N * 100}% - 2px);height:calc(${(b - a) / N * 100}% + 4px)"></div>`); }
      if (off && !cx) fill += `<div class="mraid" style="top:${RAID[0] / N * 100}%;height:${(RAID[1] - RAID[0]) / N * 100}%"></div>`;
      if (cx) fill += XSVG;
      const mt = myTimes(iso); if (mt) fill += `<div class="mine" style="top:${mt[0] / N * 100}%;height:${(mt[1] - mt[0]) / N * 100}%"></div>`;
      h += `<div class="mday${off ? ' off' : ''}${iso < td ? ' past' : ''}" data-date="${iso}" title="${cx ? 'Cancelled raid' : 'Show this day in the weekly calendar'}"><div class="num">${lbl}</div><div class="mbar">${fill}</div></div>`;
    }
  }
  h += `</div><div class="mkey"><div class="lab">Raiders available</div><div class="steps">${steps()}</div><div class="out"><span class="sh"></span>1+ hours with 20+ raiders available</div><div class="out"><span class="rd"></span>Scheduled raid, ${raidText()}</div>${me ? `<div class="out"><span class="mk"></span>Your availability</div>` : ''}<div class="out"><svg class="kx" viewBox="0 0 17 17" stroke="#ff6b5e" stroke-width="2.6" stroke-linecap="round"><path d="M3 3l11 11M14 3 3 14"/></svg>Cancelled raid</div><div class="tz"><span class="jump">Click a week or day to jump to it in the weekly view</span><span>Times in your time zone: <b>${esc(TZ)}</b></span></div></div>`;
  return h;
}
function weekHTML(){
  const td = today(), days = DATES.slice(week * 7, week * 7 + 7);
  const order = me ? [RINFO[me], ...ROSTER.filter(r => r[0] !== me)] : ROSTER;
  let h = `<div class="wtop"><div class="wtitle"><button type="button" data-wk="-1" ${week ? '' : 'disabled'} aria-label="Previous week">‹</button><div><h2>Week ${week + 1}</h2><p>${shortDate(days[0])} – ${shortDate(days[6])}</p></div><button type="button" data-wk="1" ${week < WEEKS - 1 ? '' : 'disabled'} aria-label="Next week">›</button></div></div><div>`;
  let anyCx = false;
  for (const iso of days){
    const off = isRaid(iso), cx = cancelled(iso); anyCx ||= cx;
    let bar = '', runs = [];
    if (off) bar += `<div class="raid${cx ? ' cx' : ''}" style="left:${RAID[0] / N * 100}%;width:${(RAID[1] - RAID[0]) / N * 100}%">${cx ? 'Cancelled' : 'Scheduled raid'}</div>`;
    else { const c = counts(iso); c.forEach((n, i) => { if (n) bar += `<div class="cell${n < 10 ? ' lo' : ''}" style="left:${i / N * 100}%;width:${100 / N}%;background:${shade(n)}">${n}</div>`; }); runs = runs20(c); }
    const edge = new Set(runs.flat());
    for (let t = 1; t < N; t++) if (!edge.has(t)) bar += `<div class="tick${t % 2 ? ' half' : ''}" style="left:${t / N * 100}%"></div>`;
    let c = Array.from({length: 18}, (_, i) => `<div class="hrs${i % 3 === 0 ? ' maj' : ''}" style="grid-column:${2 * i + 2}/span 2">${slotTime(i * 2)}</div>`).join('');
    c += `<div class="wbar">${bar}</div>`;
    if (!off){
      for (let i = 0; i < N; i++) c += `<div class="guide${i % 2 ? '' : ' h'}" style="grid-row:4/${order.length + 4};grid-column:${i + 2}"></div>`;
      order.forEach(([n, cls, role], r) => {
        const row = r + 4, isMe = n === me;
        c += isMe ? `<div class="meband" style="grid-row:${row}"></div>` : r % 2 ? `<div class="stripe" style="grid-row:${row}"></div>` : '';
        c += `<div class="nm${isMe ? ' me' : ''}" style="grid-row:${row};color:${COL[cls]}"><i class="wri ${role}"></i>${esc(n)}</div>`;
        const t = timesOn(votes[n], iso);
        if (t) c += `<div class="av${isMe ? ' me' : ''}" style="grid-row:${row};grid-column:${t[0] + 2}/${t[1] + 2}" title="${esc(n)}: ${slotTime(t[0])}–${slotTime(t[1])}"></div>`;
      });
      if (runs.length) c += `<div class="hlwrap">${runs.map(([a, b]) => `<div class="hlline"${hlTip(counts(iso), a, b)} style="left:calc(${a / N * 100}% - 2px);width:calc(${(b - a) / N * 100}% + 4px)"></div>`).join('')}</div>`;
    }
    const d = D(iso);
    h += `<div class="wday${off ? ' off' : ''}${iso < td ? ' past' : ''}" id="d-${iso}"><div class="dn">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]}<small>${shortDate(iso)}</small></div>${c}</div>`;
  }
  h += `</div><div class="wkey"><div class="lab">Raiders available</div><div class="steps">${steps()}</div><div class="out"><span class="avk"></span>Free</div>${me ? `<div class="out"><span class="mek"></span>You</div>` : ''}<div class="out"><span class="sh"></span>1+ hours with 20+ raiders available</div><div class="out"><span class="rd"></span>Scheduled raid, ${raidText()}</div>${anyCx ? `<div class="out"><span class="rd cx"></span>Cancelled raid</div>` : ''}<div class="tz">Times in your time zone: <b>${esc(TZ)}</b></div></div>`;
  return h;
}

// ---------- phones ----------
function phoneMonthHTML(){
  const td = today();
  let g = `<div class="pm"><div class="dh"></div>` + ['Tu', 'We', 'Th', 'Fr', 'Sa', 'Su', 'Mo'].map(t => `<div class="dh${/We|Th/.test(t) ? ' off' : ''}">${t}</div>`).join('');
  for (let w = 0; w < WEEKS; w++){
    g += `<div class="wn2">${w + 1}</div>`;
    for (let i = 0; i < 7; i++){
      const iso = DATES[w * 7 + i], d = D(iso), dd = d.getUTCDate(), off = isRaid(iso), cx = cancelled(iso);
      let f = '';
      if (off && !cx) f += `<div class="raid2" style="top:${RAID[0] / N * 100}%;height:${(RAID[1] - RAID[0]) / N * 100}%"></div>`;
      for (let t = 2; t < N; t += 2) f += `<div class="tk" style="top:${t / N * 100}%"></div>`;
      let hl = '';
      if (!off){ const c = counts(iso); c.forEach((n, k) => { if (n) f += `<div class="seg2" style="top:${k / N * 100}%;height:${100 / N + .3}%;background:${shade(n)}"></div>`; });
        hl = runs20(c).map(([a, b]) => `<div class="hlo"${hlTip(c, a, b)} style="top:calc(${a / N * 100}% - 2px);height:calc(${(b - a) / N * 100}% + 4px)"></div>`).join(''); }
      const mt = myTimes(iso), mine = mt ? `<div class="mine" style="top:${mt[0] / N * 100}%;height:${(mt[1] - mt[0]) / N * 100}%"></div>` : '';
      g += `<div class="c${off ? ' off' : ''}${iso < td ? ' past' : ''}"><div class="n">${dd === 1 ? `${dd}<b>${MON[d.getUTCMonth()].toUpperCase()}</b>` : dd}</div><div class="bar"><div class="in">${f}</div>${hl}${mine}${cx ? XSVG : ''}</div></div>`;
    }
  }
  return `<div class="hd2"><h2>Month</h2><p>${shortDate(FIRST)} – ${shortDate(LAST)}</p></div><div class="ptz">Times in your time zone: <b>${esc(TZ)}</b></div>${g}</div>
    <p class="pnote">Each bar runs ${slotTime(0)} (top) to ${slotTime(N)} (bottom)</p>
    <div class="pkey"><div class="steps">${steps().replace(/>(\d+)</g, (m, n) => +n === 1 || +n % 5 === 0 ? m : '><')}</div><div class="out"><span class="sh"></span>1+ hours, 20+ free</div><div class="out"><span class="rd"></span>Scheduled raid</div>${me ? `<div class="out"><span class="mek" style="width:4px;height:13px"></span>You</div>` : ''}<div class="out"><svg width="14" height="14" viewBox="0 0 14 14" stroke="#ff6b5e" stroke-width="2.4" stroke-linecap="round"><path d="M2 2l10 10M12 2 2 12"/></svg>Cancelled</div></div>`;
}
function phoneWeekHTML(w){
  const td = today(), days = DATES.slice(w * 7, w * 7 + 7);
  const ax = [0, 6, 12, 18, 24, 30, 36].map(s => `<span style="left:${s / N * 100}%">${slotTime(s, true)}</span>`).join('');
  const seg = t => t ? `<i style="left:${t[0] / N * 100}%;width:${(t[1] - t[0]) / N * 100}%"></i>` : '';
  const row = (n, iso, cls = '') => { const [, c, role] = RINFO[n]; return `<div class="prow${cls}"><div class="pnm" style="color:${COL[c]}"><i class="pri ${role}"></i>${esc(n)}</div><div class="ptr">${seg(timesOn(votes[n], iso))}</div></div>`; };
  let h = '', anyCx = false;
  for (const iso of days){
    const d = D(iso), name = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()], past = iso < td ? ' past' : '';
    if (isRaid(iso)){
      const cx = cancelled(iso); anyCx ||= cx;
      h += `<div class="pd off${past}"><div class="pdh"><b>${name}</b><small>${shortDate(iso)}</small><span class="sum${cx ? ' cx' : ''}">${cx ? 'Cancelled' : 'Scheduled raid ' + raidText()}</span></div><div class="g2"><div></div><div class="pbar"><div class="rb2${cx ? ' cx' : ''}" style="left:${RAID[0] / N * 100}%;width:${(RAID[1] - RAID[0]) / N * 100}%"></div></div></div></div>`;
      continue;
    }
    const c = counts(iso), R = runs20(c), mx = Math.max(...c);
    let sum;
    if (R.length){ const [a, b] = R.reduce((p, q) => q[1] - q[0] > p[1] - p[0] ? q : p); sum = `<span class="sum hi">20+ free ${slotTime(a)}–${slotTime(b)}</span>`; }
    else if (mx){ const a = c.indexOf(mx); let b = a; while (b < N && c[b] === mx) b++; sum = `<span class="sum">Most: ${mx} free ${slotTime(a)}–${slotTime(b)}</span>`; }
    else sum = `<span class="sum">No times yet</span>`;
    let bar = ''; c.forEach((n, s) => { if (n) bar += `<div class="cl" style="left:${s / N * 100}%;width:${100 / N + .05}%;background:${shade(n)}"></div>`; });
    for (let s = 2; s < N; s += 2) bar += `<div class="tk2" style="left:${s / N * 100}%"></div>`;
    const hl = R.map(([a, b]) => `<div class="hl"${hlTip(c, a, b)} style="left:calc(${a / N * 100}% - 2px);width:calc(${(b - a) / N * 100}% + 4px)"></div>`).join('');
    let extra = me ? row(me, iso, ' me') : '';
    // "Who's free (N)": N counts everyone free that day, you included (it matched "20+ free" only without you; Taylor
    // 2026-12-20). Opened, it lists the others who are free, then everyone else: not free that day, then not voted yet.
    const names = ROSTER.map(r => r[0]), free = names.filter(n => timesOn(votes[n], iso));
    const others = free.filter(n => n !== me), notFree = names.filter(n => n !== me && !free.includes(n) && voted(n)), notVoted = names.filter(n => n !== me && !voted(n));
    const chips = (title, list) => list.length ? `<div class="psub">${title} <span>(${list.length})</span></div><div class="pchips">${list.map(n => `<span style="color:${COL[RINFO[n][1]]}"><i class="pri ${RINFO[n][2]}"></i>${esc(n)}</span>`).join('')}</div>` : '';
    const open = openDays.has(iso);
    extra += `<button type="button" class="tog" data-day="${iso}" aria-expanded="${open}">${open ? '▾' : '▸'} <b>Who's free</b> (${free.length})</button>`;
    if (open) extra += `<div class="plist">${others.map(n => row(n, iso)).join('')}${chips('Not free', notFree)}${chips("Hasn't voted", notVoted)}</div>`;
    h += `<div class="pd${past}"><div class="pdh"><b>${name}</b><small>${shortDate(iso)}</small>${sum}</div><div class="g2"><div></div><div class="axis">${ax}</div><div class="lab2">All raiders</div><div class="pbar"><div class="in">${bar}</div>${hl}</div></div>${extra}</div>`;
  }
  return `<div class="hd2"><h2>Week ${w + 1}</h2><p>${shortDate(days[0])} – ${shortDate(days[6])}</p></div><div class="ptz">Times in your time zone: <b>${esc(TZ)}</b></div>${h}
    <div class="pkey"><div class="steps">${steps().replace(/>(\d+)</g, (m, n) => +n === 1 || +n % 5 === 0 ? m : '><')}</div><div class="out"><span class="sh"></span>1+ hours, 20+ free</div>${me ? `<div class="out"><span class="mek" style="width:22px;height:9px"></span>You</div>` : ''}<div class="out"><span class="rd"></span>Scheduled raid</div>${anyCx ? `<div class="out"><span class="rd cx"></span>Cancelled</div>` : ''}</div>`;
}
let phoneScreens = [];   // [label, key]
function buildPhone(){
  const first = weekOf(today());
  phoneScreens = [['Survey', 's'], ['Month', 'm'], ...Array.from({length: WEEKS - first}, (_, i) => [`Week ${first + i + 1}`, 'w' + (first + i)])];
  $('tabs').innerHTML = phoneScreens.map(([l], i) => `<button type="button" data-i="${i}">${l}</button>`).join('');
  $('dots').innerHTML = phoneScreens.map(() => '<i></i>').join('');
  $('swipe').innerHTML = phoneScreens.map(([, k]) => `<section class="screen" data-s="${k}"></section>`).join('');
}

// ---------- drawing ----------
const isPhone = () => matchMedia('(max-width: 800px)').matches;
let mode = '';
function layout(){
  const want = isPhone() ? 'phone' : 'desk';
  if (want === mode) return;
  mode = want;
  document.body.classList.toggle('phone', mode === 'phone');
  // the survey lives in one place at a time, so its ids stay unique
  $('deskSurvey').innerHTML = ''; document.querySelectorAll('.screen[data-s=s]').forEach(x => x.innerHTML = '');
  if (mode === 'phone'){ buildPhone(); const s = document.querySelector('.screen[data-s=s]'); s.innerHTML = surveyHTML(); s.querySelector('.slot-note').innerHTML = NOTE; bindSurvey(s); syncTabs(0); }
  else { $('deskSurvey').innerHTML = surveyHTML(); bindSurvey($('deskSurvey')); }
  renderAll(true);
}
function renderAll(form){
  document.body.style.setProperty('--mc', me ? COL[RINFO[me][1]] : '#F48CBA');
  renderTitle(); renderWho(); renderResults(); renderYTV();
  if (form) renderPanels();
  if (mode === 'desk'){
    $('month').innerHTML = monthHTML();
    $('weekly').innerHTML = weekHTML();
  } else {
    document.querySelector('.screen[data-s=m]').innerHTML = phoneMonthHTML();
    phoneScreens.filter(([, k]) => k[0] === 'w').forEach(([, k]) => document.querySelector(`.screen[data-s=${k}]`).innerHTML = phoneWeekHTML(+k.slice(1)));
  }
}

// desktop: changing weeks pans the weekly calendar (Taylor 2026-12-20: "add in some animations for panning between the
// different weeks"): the old week slides out one way while the new one slides in from the other (later weeks from the right).
// A copy of the old week (ids and buttons stripped) slides out on top; reduced-motion settings get no animation.
function showWeek(next){
  const el = $('weekly'), from = week;
  week = next;
  if (next === from || matchMedia('(prefers-reduced-motion: reduce)').matches || !el.animate){ el.innerHTML = weekHTML(); return; }
  el.querySelectorAll('.wghost').forEach(g => g.remove());
  const ghost = document.createElement('div');
  ghost.className = 'wghost'; ghost.setAttribute('aria-hidden', 'true');
  ghost.innerHTML = el.innerHTML;
  ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  el.innerHTML = weekHTML();
  const fresh = [...el.children];
  el.appendChild(ghost);
  const dir = next > from ? 1 : -1, opt = {duration: 420, easing: 'cubic-bezier(.22,.7,.2,1)'};
  ghost.animate([{transform: 'translateX(0)', opacity: 1}, {transform: `translateX(${-dir * 40}%)`, opacity: 0}], opt).finished.then(() => ghost.remove(), () => ghost.remove());
  fresh.forEach(n => n.animate([{transform: `translateX(${dir * 40}%)`, opacity: 0}, {transform: 'translateX(0)', opacity: 1}], opt));
}
// desktop: the week arrows, and a click on the month shows that week / day in the weekly calendar
document.addEventListener('click', e => {
  const wb = e.target.closest('#weekly [data-wk]');
  if (wb){ showWeek(Math.max(0, Math.min(WEEKS - 1, week + +wb.dataset.wk))); return; }
  const mw = e.target.closest('.mwk[data-week]'), md = e.target.closest('.mday[data-date]');
  if (mw || md){
    showWeek(mw ? +mw.dataset.week : weekOf(md.dataset.date));
    const target = md ? $('d-' + md.dataset.date) : $('weekly');
    target.scrollIntoView({behavior: 'smooth', block: 'start'});
    if (md){ target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
    return;
  }
  const tg = e.target.closest('.tog[data-day]');
  if (tg){ const d = tg.dataset.day; openDays.has(d) ? openDays.delete(d) : openDays.add(d);
    const sc = tg.closest('.screen'); sc.innerHTML = phoneWeekHTML(+sc.dataset.s.slice(1)); return; }
  const tb = e.target.closest('#tabs button');
  if (tb){ const sw = $('swipe'); sw.scrollTo({left: +tb.dataset.i * sw.clientWidth, behavior: 'smooth'}); }
});
function syncTabs(i){
  document.querySelectorAll('#tabs button').forEach((b, j) => b.classList.toggle('on', i === j));
  document.querySelectorAll('#dots i').forEach((d, j) => d.classList.toggle('on', i === j));
  const b = document.querySelectorAll('#tabs button')[i]; if (b) b.scrollIntoView({inline: 'nearest', block: 'nearest'});
}
let lastTab = 0;
$('swipe').addEventListener('scroll', () => { const sw = $('swipe'), i = Math.round(sw.scrollLeft / Math.max(1, sw.clientWidth)); if (i !== lastTab){ lastTab = i; syncTabs(i); closeList(); } }, {passive: true});
addEventListener('resize', layout);

if (DEMO) document.querySelectorAll('.demo-note').forEach(x => x.hidden = false);
layout();
if (!DEMO){ refresh(); setInterval(refresh, 5000); }
setInterval(() => { renderTitle(); }, 60000);
