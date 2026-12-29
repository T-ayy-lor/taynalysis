// The 3rd raid night availability poll, week by week (Taylor 2026-12-28): each raider marks every day of every week left as can or
// can't, at the standard raid time; each week's third night is the day the most can make. poll.html = the real one, saved on the server
// without a sign-in (PUT /api/poll/vote). poll-demo-3.html = the same page with made-up answers (window.POLL_DEMO), saves nothing.
'use strict';
const DEMO = window.POLL_DEMO || null;
const COL = {deathknight: '#C41E3A', demonhunter: '#A330C9', druid: '#FF7C0A', evoker: '#33937F', hunter: '#AAD372', mage: '#3FC7EB',
  monk: '#00FF98', paladin: '#F48CBA', priest: '#FFFFFF', rogue: '#FFF468', shaman: '#0070DD', warlock: '#8788EE', warrior: '#C69B6D'};
// the 23 raiders (the server's POLL_ROSTER must match): name, class, role, emoji
const ROSTER = [['Integralgrip', 'deathknight', 'tank', '💪'], ['Phurry', 'warrior', 'tank', '🦊'], ['Roychi', 'monk', 'heal', '🐼'],
  ['Skwup', 'paladin', 'heal', '😇'], ['Snakespeare', 'priest', 'heal', '🐍'], ['Zynzii', 'shaman', 'heal', '🌊'],
  ['Cydk', 'deathknight', 'dps', '☠️'], ['Jeckw', 'rogue', 'dps', '🗡️'], ['Sueldh', 'demonhunter', 'dps', '🦇'], ['Tayluor', 'paladin', 'dps', '☀️'],
  ['Waynegry', 'warrior', 'dps', '😤'], ['Whispersix', 'warrior', 'dps', '🍆'], ['Agilitÿ', 'hunter', 'dps', '👾'], ['Aktapewpew', 'hunter', 'dps', '🏹'],
  ['Bowbot', 'hunter', 'dps', '🤖'], ['Calexanich', 'priest', 'dps', '👻'], ['Daragnos', 'warlock', 'dps', '🐉'], ['Kiirelan', 'druid', 'dps', '🦉'],
  ['Monostereo', 'warlock', 'dps', '🎧'], ['Neineimuu', 'mage', 'dps', '❄️'], ['Progenesis', 'demonhunter', 'dps', '🧬'], ['Spellrift', 'mage', 'dps', '🌀'],
  ['Yuña', 'priest', 'dps', '💜']];
const RINFO = Object.fromEntries(ROSTER.map(r => [r[0], r])), T = ROSTER.length;
const PDAYS = ['tue', 'fri', 'sat', 'sun', 'mon'], DAYNAME = {tue: 'Tuesday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday', mon: 'Monday'};
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
// the standard raid time, 8:30 PM - 11:30 PM Eastern (EST all season), shown in the viewer's own time zone like poll.js
const REF = new Date('2027-01-15T17:00:00Z'), DELTA = -REF.getTimezoneOffset() + 300;
const TZ = (() => { try { return new Intl.DateTimeFormat('en-US', {timeZoneName: 'short'}).formatToParts(REF).find(x => x.type === 'timeZoneName').value; } catch (e) { return 'local time'; } })();
const clock = min => { min = ((min % 1440) + 1440) % 1440; const h = Math.floor(min / 60), m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`; };
const RAIDTIME = `${clock(20 * 60 + 30 + DELTA)}–${clock(23 * 60 + 30 + DELTA)}`;


let votes = {};            // {raider: {d: {'2026-12-29': 1 = can, 0 = can't, ...}}}, only the days answered
let me = (() => { try { return localStorage.getItem('tay-poll-me') || ''; } catch (e) { return ''; } })();
if (DEMO) me = 'Tayluor';
if (!RINFO[me]) me = '';
// a random ID for this browser, sent with every save and kept only in the server's private log: shows when one browser voted under
// another raider's name (Taylor 2026-12-28). Not in votes.json; no name, no address.
const TAG = (() => {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  try { let t = localStorage.getItem('tay-poll-tag'); if (!/^[0-9a-f]{16}$/.test(t || '')) localStorage.setItem('tay-poll-tag', t = make()); return t; } catch (e) { return make(); }
})();
let wk = '';               // the week on screen, by its Tuesday

// ---------- dates: raid weeks run Tuesday to Monday (the server's POLL_DATES must match) ----------
const FIRST = '2026-12-29', LAST = '2027-02-15', OFFSET = {tue: 0, fri: 3, sat: 4, sun: 5, mon: 6};
const D = iso => new Date(iso + 'T12:00:00Z');
const isoOf = d => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = D(iso); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const dow = iso => D(iso).getUTCDay();
const cancelled = iso => ['2026-12-23', '2026-12-24', '2026-12-31'].includes(iso);
const today = () => DEMO ? DEMO.today : new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());   // Eastern, YYYY-MM-DD
function remaining(){ let n = 0; for (let iso = today(); iso <= LAST; iso = addDays(iso, 1)) if ([3, 4].includes(dow(iso)) && !cancelled(iso)) n++; return n; }
const ALLWEEKS = []; for (let iso = FIRST; iso <= LAST; iso = addDays(iso, 7)) ALLWEEKS.push(iso);
const weeks = () => { const t = today(), L = ALLWEEKS.filter(w => addDays(w, 6) >= t); return L.length ? L : ALLWEEKS.slice(-1); };   // a week that's over goes away
const dateOf = (w, k) => addDays(w, OFFSET[k]);
const past = iso => iso < today();
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = iso => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}`;
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const long = iso => `${MON[+iso.slice(5, 7) - 1]} ${nth(+iso.slice(8))}`;

// ---------- answers ----------
const blank = () => ({d: {}});
const ans = (n, iso) => { const v = votes[n]; return v && v.d[iso] != null ? v.d[iso] : null; };
const asked = w => PDAYS.map(k => dateOf(w, k)).filter(iso => !past(iso));       // days of a week still ahead
const voted = n => !!votes[n] && Object.keys(votes[n].d).length > 0;
const weekLeft = (n, w) => asked(w).filter(iso => ans(n, iso) == null).length;    // days they haven't answered
const done = n => weeks().every(w => !weekLeft(n, w));
const who = (iso, a) => ROSTER.filter(r => ans(r[0], iso) === a);
// a week's days, most raiders first; open = someone hasn't answered all of it, so the top day is only leading
function standings(w){
  const can = Object.fromEntries(PDAYS.map(k => [k, who(dateOf(w, k), 1).length]));
  const order = PDAYS.slice().sort((a, b) => can[b] - can[a] || PDAYS.indexOf(a) - PDAYS.indexOf(b)), top = can[order[0]];
  return {can, order, top, best: top ? order.filter(k => can[k] === top) : [], open: ROSTER.some(r => weekLeft(r[0], w))};
}

// ---------- saving: every tap saves; everyone's answers come back every 5 s ----------
let saving = false, pending = false, unsent = '', saveTimer = 0, failTimer = 0;
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.toggle('show', !!msg); }
function commit(){ if (DEMO) return render(); unsent = me; clearTimeout(saveTimer); saveTimer = setTimeout(send, 250); render(); }
async function send(){
  clearTimeout(failTimer);
  if (saving){ pending = true; return; }
  saving = true; pending = false;
  const name = unsent, rec = votes[name] || blank(), sent = JSON.stringify(rec);
  try {
    const r = await fetch('/api/poll/vote', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, d: rec.d, tag: TAG})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'HTTP ' + r.status);
    toast('');
    if (!pending && sent === JSON.stringify(votes[name] || blank())) unsent = '';
    merge(j.votes);
  } catch (e) {
    toast(`Couldn't save (${e.message}). Trying again…`);
    failTimer = setTimeout(send, 4000);
  }
  saving = false;
  if (pending) send();
}
// the server's answers, keeping the ones not sent yet
function merge(server){
  const mine = unsent && votes[unsent], before = JSON.stringify(votes);
  votes = Object.fromEntries(Object.entries(server || {}).filter(([n, v]) => RINFO[n] && v && v.d).map(([n, v]) => [n, {d: v.d}]));
  Object.keys(votes).forEach(n => { if (!voted(n)) delete votes[n]; });
  if (unsent){ if (mine) votes[unsent] = mine; else delete votes[unsent]; }
  if (JSON.stringify(votes) !== before) render();
}
async function refresh(){
  if (saving || pending || unsent) return;
  try {
    const r = await fetch('data/poll/votes.json?t=' + Date.now(), {cache: 'no-store'});
    if (saving || pending || unsent) return;                             // something was picked meanwhile: its save brings the answers back
    if (r.status === 404) return merge({});
    if (r.ok) merge((await r.json()).votes);
  } catch (e) {}
}

// ---------- editing ----------
function setDay(iso, a){
  const d = (votes[me] || (votes[me] = blank())).d;
  if (d[iso] === a) delete d[iso]; else d[iso] = a;                      // tap your answer again: not answered
  if (!voted(me)) delete votes[me];
  commit();
}
// this week's answers into every day of the other weeks that's still blank; never over an answer already given
function fillWeeks(){
  const d = votes[me].d;
  weeks().forEach(w => PDAYS.forEach(k => { const iso = dateOf(w, k), a = d[dateOf(wk, k)]; if (!past(iso) && d[iso] == null && a != null) d[iso] = a; }));
  commit();
}

// ---------- drawing ----------
const roleIcon = role => `<i class="wri ${role}"></i>`;
const nameSpan = ([n, c]) => `<span style="color:${COL[c]}">${esc(n)}</span>`;
const CK = '<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7.5l3.5 3.5 6.5-8"/></svg>';
const XX = '<svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M2.5 2.5l9 9M11.5 2.5l-9 9"/></svg>';

function badge(r){
  const [n, cls, role, emo] = r, v = voted(n), on = n === me, W = weeks(), c = W.filter(w => !weekLeft(n, w)).length;
  const end = v ? `<span class="cks" style="font:600 13px var(--f-display);color:#6f6a6e">${c} of ${W.length} week${W.length === 1 ? '' : 's'}</span>` : `<span class="em">${emo}</span>`;
  return `<button type="button" class="badge${v ? ' voted' : ''}${on ? ' on' : ''}" data-n="${esc(n)}" role="option" aria-selected="${on}"><i class="ri ${role}"></i><img class="ci" src="img/poll/classicon_${cls}.jpg" alt=""><span class="bn" style="color:${COL[cls]}">${esc(n)}</span>${end}</button>`;
}
function surveyHTML(){
  const n = remaining(), lock = !me, W = weeks(), ytv = ROSTER.filter(r => !done(r[0]));
  const left = me ? W.filter(w => weekLeft(me, w)) : [];
  const canFill = me && !weekLeft(me, wk) && left.some(w => PDAYS.some(k => !past(dateOf(w, k)) && ans(me, dateOf(w, k)) == null && ans(me, dateOf(wk, k)) != null));
  const hint = lock ? 'Pick your name in "who are you?" first.' : left.length && voted(me) ? `Still to answer: ${left.map(w => `<button type="button" class="lk" data-w="${w}">${short(w)}</button>`).join(', ')}` : '';
  return `<div class="title"><h1><a href="./"><span class="acc">T</span>A<span class="acc">Y</span>NALYSIS</a></h1><h2>3rd raid night<br>availability poll</h2>
      <p class="count"><b>${n}</b> scheduled raid night${n === 1 ? '' : 's'} remain</p></div>
    <div class="sec who"><div class="row"><p class="step">who are you?</p><button type="button" class="pick" id="pick" aria-haspopup="listbox" aria-expanded="false" style="${me ? `color:${COL[RINFO[me][1]]}` : ''}">${me ? esc(me) : 'select your name'}</button></div>
      <div class="list" id="list" role="listbox"></div></div>
    <div class="sec rk${lock ? ' locked' : ''}"><p class="step">which days could you do a third night?</p>
      <div class="rtime"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ec8ab8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v5.5l3.5 2"/></svg><span>Same as a standard raid: <b>${RAIDTIME}</b> <small>${esc(TZ)}</small></span></div>
      <p class="rhow">Mark every day you can or can't make, for each week.</p>
      <div class="wks" style="--n:${W.length}">${W.map(w => { const l = me ? weekLeft(me, w) : 5, ok = me && !l;
        return `<button type="button" data-w="${w}" class="${w === wk ? 'on' : ''}${ok ? ' wkdone' : ''}" aria-pressed="${w === wk}" aria-label="Week of ${long(w)}${ok ? ', answered' : ''}"><small>${short(w).split(' ')[0]}</small>${+w.slice(8)}<i>${ok ? CK : ''}</i></button>`; }).join('')}</div>
      ${PDAYS.map(k => { const iso = dateOf(wk, k), v = me ? ans(me, iso) : null, off = lock || past(iso) ? ' disabled' : '';
        return `<div class="rrow${past(iso) ? ' gone' : ''}"><span class="dname">${DAYNAME[k]} <small>${long(iso)}</small></span><span class="rseg" data-iso="${iso}"><button type="button" data-v="1" class="y${v === 1 ? ' on' : ''}"${off} aria-label="${DAYNAME[k]} ${long(iso)}: can make it">${CK}can</button><button type="button" data-v="0" class="n${v === 0 ? ' on' : ''}"${off} aria-label="${DAYNAME[k]} ${long(iso)}: can't make it">${XX}can't</button></span></div>`; }).join('')}
      ${canFill ? '<button type="button" class="fill" id="fill">Same for my other weeks</button>' : ''}
      ${hint ? `<div class="hint">${hint}</div>` : ''}
    </div>
    <div class="sec"><div class="ytv"><p class="step">yet to vote <span class="ytc">· ${ytv.length}</span></p>${ytv.length ? ytv.map(nameSpan).join('') : '<span class="all">Everyone has voted</span>'}</div></div>`;
}

// every week on one card: how many can make each day, and the day the most can
function weeksHTML(){
  const W = weeks();
  let h = `<h3>third night · week by week</h3><div class="wg"><div class="wr hr"><span>Week of</span>${PDAYS.map(k => `<span>${DAYNAME[k].slice(0, 3)}</span>`).join('')}<span class="r">Most free</span></div>`;
  W.forEach(w => {
    const S = standings(w), any = S.top > 0;
    const tie = S.best.length > 1, best = !any ? '<em>–</em>' : tie ? S.best.map(k => DAYNAME[k].slice(0, 3)).join(' / ') : DAYNAME[S.best[0]];
    h += `<button type="button" class="wr${w === wk ? ' on' : ''}" data-w="${w}" aria-pressed="${w === wk}"><span class="wd">${long(w)}</span>${PDAYS.map(k => { const c = S.can[k], iso = dateOf(w, k);
      return `<span title="${DAYNAME[k]} ${long(iso)}: ${c} of ${T} can make it, ${who(iso, 0).length} can't"><b class="${S.best.includes(k) ? 'top' : ''}${c >= 20 ? ' hi' : ''}${past(iso) ? ' gone' : ''}">${c}</b></span>`; }).join('')}<span class="r bd">${best}${any && (tie || S.open) ? `<small>${tie ? 'tie' : ''}${tie && S.open ? ', ' : ''}${S.open ? 'leading' : ''}</small>` : ''}</span></button>`;
  });
  return h + `</div><div class="rkey"><span class="o"><span class="sh"></span>20+ can make it</span><span class="o"><span class="sw" style="background:var(--accent)"></span>Most that week</span></div>`;
}
function resultHTML(){
  const S = standings(wk);
  let h = `<h3>week of ${long(wk)}</h3>`;
  h += !S.top ? `<div class="win"><span>No answers yet</span></div>`
    : S.best.length > 1 ? `<div class="win"><b>Tie</b><span>${S.best.map(k => DAYNAME[k]).join(', ').replace(/, ([^,]*)$/, ' and $1')}: ${S.top} of ${T} can make each${S.open ? ' so far' : ''}</span></div>`
    : `<div class="win"><b>${DAYNAME[S.best[0]]}</b><span>${S.open ? `is leading, ${S.top} of ${T} can make it so far` : `${S.top} of ${T} can make it`}</span></div>`;
  h += `<div class="dt"><div class="dr hr"><div class="h a-day">Day</div><div class="h a-can">Can make it</div><div class="h a-who">Can't make it</div><div class="h r a-res">Result</div></div>`;
  let place = 0, prev = -1;
  S.order.forEach((k, i) => {
    const iso = dateOf(wk, k), cm = S.can[k], no = who(iso, 0), un = who(iso, null), hi = cm >= 20;
    if (cm !== prev){ place = i + 1; prev = cm; }
    const res = !cm ? `<span class="res2">${un.length ? '–' : 'Nobody can'}</span>` : S.best.includes(k) ? `<span class="res2 w">${S.best.length > 1 ? 'Tied 1st' : S.open ? 'Leading' : 'Most free'}</span>` : `<span class="res2">${ORD[place]}</span>`;
    const names = (no.length ? `<span class="lb">${no.length} ✕</span>${no.map(nameSpan).join('')}` : un.length === T ? '' : `<span class="none">Everyone who answered can</span>`)
      + (un.length ? `<span class="na" title="${un.map(r => esc(r[0])).join(', ')}">${un.length} not answered</span>` : '');
    h += `<div class="dr"><div class="c dn2 a-day">${DAYNAME[k]}<small>${long(iso)}</small></div>
      <div class="c a-can"><div class="cm" title="${cm} of ${T} raiders can make ${DAYNAME[k]}, ${no.length} can't"><div class="tr${hi ? ' hi' : ''}"><i class="y" style="width:${cm / T * 100}%"></i><i class="n" style="width:${no.length / T * 100}%"></i></div><b class="${hi ? 'hi' : ''}">${cm}</b></div></div>
      <div class="c a-who"><div class="nos">${names}</div></div>
      <div class="c r a-res">${res}</div></div>`;
  });
  return h + `</div><div class="rkey"><span class="o"><span class="sh"></span>20+ can make it</span><span class="o"><span class="sw" style="background:#2f9e58"></span>Can</span><span class="o"><span class="sw" style="background:var(--crit)"></span>Can't</span><span class="o"><span class="sw" style="background:#232125"></span>Not answered</span></div>`;
}
// every raider on every day of the weeks left: green can, red can't, dark not answered (Taylor 2026-12-28, last card on the right)
function everyDayHTML(){
  const W = weeks(), S = W.map(standings), gap = '<span></span>', sel = w => w === wk ? ' sel' : '';
  // each week = a small gap, then its five days
  const row = (f, c = '') => W.map((w, j) => `<span class="${c}"></span>` + PDAYS.map(k => f(w, k, dateOf(w, k), S[j])).join('')).join('');
  let h = `<h3>everyone · all ${W.length * 5} days</h3><div class="g35" style="--n:${W.length}">${gap}`
    + W.map(w => `${gap}<button type="button" class="g-wk${sel(w)}" data-w="${w}" aria-pressed="${w === wk}" title="Show the week of ${long(w)}">${short(w)}</button>`).join('')
    + '<span class="g-day"></span>' + row((w, k, iso) => `<span class="g-day${sel(w)}${past(iso) ? ' old' : ''}" title="${DAYNAME[k]} ${long(iso)}">${DAYNAME[k][0]}<b>${+iso.slice(8)}</b></span>`, 'g-day');
  ROSTER.forEach(([n, cls, role]) => {
    h += `<span class="g-nm${n === me ? ' me' : ''}${voted(n) ? '' : ' nv'}" style="color:${COL[cls]}">${roleIcon(role)}${esc(n)}</span>`
      + row((w, k, iso) => { const x = ans(n, iso); return `<span class="g-c${sel(w)}${x == null ? '' : x ? ' can' : ' cant'}${past(iso) ? ' old' : ''}" title="${esc(n)} · ${DAYNAME[k]} ${long(iso)}: ${x == null ? 'not answered' : x ? 'can make it' : "can't make it"}"><i></i></span>`; });
  });
  h += `<span class="g-lb">Can make it</span>` + row((w, k, iso, s) => `<span class="g-n${sel(w)}${past(iso) ? ' old' : ''}" title="${DAYNAME[k]} ${long(iso)}: ${s.can[k]} of ${T} can make it"><b class="${s.best.includes(k) ? 'top' : ''}${s.can[k] >= 20 ? ' hi' : ''}">${s.can[k]}</b></span>`, 'g-n');
  return h + `</div><div class="rkey"><span class="o"><span class="sw" style="background:#2f9e58"></span>Can</span><span class="o"><span class="sw g-red"></span>Can't</span><span class="o"><span class="sw" style="background:#232125"></span>Not answered</span><span class="o wide"><span class="sw" style="background:var(--accent)"></span>Most that week</span><span class="o wide"><span class="sh"></span>20+ can make it</span></div>`;
}
function render(){
  const listOpen = $('list') && $('list').classList.contains('open');
  if (!weeks().includes(wk)) wk = weeks()[0];
  $('survey').innerHTML = surveyHTML();
  if (listOpen) openList();
  $('weeks').innerHTML = weeksHTML();
  $('result').innerHTML = resultHTML();
  $('everyday').innerHTML = everyDayHTML();
}
function openList(){ $('list').classList.add('open'); $('pick').setAttribute('aria-expanded', 'true'); $('list').innerHTML = ROSTER.map(badge).join(''); }
function closeList(){ const L = $('list'); if (L){ L.classList.remove('open'); $('pick').setAttribute('aria-expanded', 'false'); } }


document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b && b.id === 'pick'){ $('list').classList.contains('open') ? closeList() : openList(); return; }
  if (b && b.classList.contains('badge')){ if (unsent && unsent !== b.dataset.n){ clearTimeout(saveTimer); toast('Saving…'); return send(); }   // the last raider's answers go first
    me = b.dataset.n; if (!DEMO) try { localStorage.setItem('tay-poll-me', me); } catch (e) {} closeList(); render(); return; }
  if (!e.target.closest('.who')) closeList();
  if (b && b.dataset.w){ wk = b.dataset.w; render(); return; }
  if (b && b.id === 'fill'){ fillWeeks(); return; }
  if (b && b.closest('.rseg') && !b.disabled){ setDay(b.closest('.rseg').dataset.iso, +b.dataset.v); return; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeList(); });
if (DEMO) votes = DEMO.votes(ALLWEEKS, dateOf, PDAYS);
render(); if (!DEMO){ refresh(); setInterval(refresh, 5000); }
new ResizeObserver(() => $('survey').style.setProperty('--sh', $('survey').offsetHeight + 'px')).observe($('survey'));   // for its sticky spot
