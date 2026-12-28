// The 3rd raid night availability poll (poll.html): ranked days, saved on the server without a sign-in (PUT /api/poll/vote).
'use strict';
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

const LAST = '2027-02-15';
let votes = {};            // {raider: {r: {tue: 1-5 = place, 0 = can't, null = not ranked, ...}}}
let me = (() => { try { return localStorage.getItem('tay-poll-me') || ''; } catch (e) { return ''; } })();
if (!RINFO[me]) me = '';
// a random ID for this browser, sent with every save and kept only in the server's private log: shows when one browser voted under
// another raider's name (Taylor 2026-12-28). Not in votes.json; no name, no address.
const TAG = (() => {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  try { let t = localStorage.getItem('tay-poll-tag'); if (!/^[0-9a-f]{16}$/.test(t || '')) localStorage.setItem('tay-poll-tag', t = make()); return t; } catch (e) { return make(); }
})();
let sortDay = '';          // everyone's ranks: sorted by this day ('' = roster order)

// ---------- dates (only for "N scheduled raid nights remain") ----------
const D = iso => new Date(iso + 'T12:00:00Z');
const isoOf = d => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = D(iso); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const dow = iso => D(iso).getUTCDay();
const cancelled = iso => ['2026-12-23', '2026-12-24', '2026-12-31'].includes(iso);
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());   // Eastern, YYYY-MM-DD
function remaining(){ let n = 0; for (let iso = today(); iso <= LAST; iso = addDays(iso, 1)) if ([3, 4].includes(dow(iso)) && !cancelled(iso)) n++; return n; }

// ---------- ballots ----------
const blank = () => ({r: Object.fromEntries(PDAYS.map(k => [k, null]))});
const voted = n => { const v = votes[n]; return !!v && PDAYS.some(k => v.r[k] != null); };
const done = n => { const v = votes[n]; return !!v && PDAYS.every(k => v.r[k] != null); };   // all five days answered
const allDone = () => ROSTER.every(r => done(r[0]));
const order = v => PDAYS.filter(k => v.r[k] >= 1).sort((a, b) => v.r[a] - v.r[b]);   // their ranked days, first choice first
const canMake = k => ROSTER.filter(r => votes[r[0]] && votes[r[0]].r[k] >= 1).length;
const cant = k => ROSTER.filter(r => votes[r[0]] && votes[r[0]].r[k] === 0).length;
const firsts = k => ROSTER.filter(r => votes[r[0]] && votes[r[0]].r[k] === 1).length;
const points = k => ROSTER.reduce((s, r) => s + (votes[r[0]] && votes[r[0]].r[k] >= 1 ? 6 - votes[r[0]].r[k] : 0), 0);
function avgRank(k){ const a = ROSTER.map(r => votes[r[0]] && votes[r[0]].r[k]).filter(x => x >= 1); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }

// until every raider has answered all five days there's no winner and no rounds, only who's leading (Taylor 2026-12-27; a half-done
// last ballot used to name a winner on its first tap)
// instant runoff: each round every ballot counts for its top day still in the running; a day with more than half of the
// counted ballots wins, else the day with the fewest is dropped (ties: fewer ranking points, then fewer who can make it)
function runoff(){
  const ballots = ROSTER.map(r => votes[r[0]]).filter(v => v && PDAYS.some(k => v.r[k] != null)).map(order);
  const alive = new Set(PDAYS.filter(k => canMake(k) > 0)), rounds = [];
  let winner = null;
  while (alive.size){
    const tally = Object.fromEntries([...alive].map(k => [k, 0])); let ex = 0;
    ballots.forEach(b => { const top = b.find(k => alive.has(k)); top ? tally[top]++ : ex++; });
    const total = Object.values(tally).reduce((s, x) => s + x, 0), round = {tally, ex, total, out: null};
    rounds.push(round);
    const best = [...alive].sort((a, b) => tally[b] - tally[a] || points(b) - points(a))[0];
    if (alive.size === 1 || tally[best] * 2 > total){ winner = best; break; }
    const out = [...alive].sort((a, b) => tally[a] - tally[b] || points(a) - points(b) || canMake(a) - canMake(b) || PDAYS.indexOf(b) - PDAYS.indexOf(a))[0];
    round.out = out; alive.delete(out);
  }
  return {winner, rounds, counted: ballots.length};
}

// ---------- saving: every tap saves; everyone's answers come back every 5 s ----------
let saving = false, pending = false, unsent = '', saveTimer = 0, failTimer = 0;
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.toggle('show', !!msg); }
function commit(){ unsent = me; clearTimeout(saveTimer); saveTimer = setTimeout(send, 250); render(); }
async function send(){
  clearTimeout(failTimer);
  if (saving){ pending = true; return; }
  saving = true; pending = false;
  const name = unsent, rec = votes[name] || blank(), sent = JSON.stringify(rec);
  try {
    const r = await fetch('/api/poll/vote', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, d30: null, r: rec.r, tag: TAG})});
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
  votes = Object.fromEntries(Object.entries(server || {}).filter(([n, v]) => RINFO[n] && v && v.r).map(([n, v]) => [n, {r: Object.fromEntries(PDAYS.map(k => [k, v.r[k] ?? null]))}]));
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
function setRank(k, v){
  const rec = votes[me] || (votes[me] = blank()), r = rec.r;
  if (v === 'x') r[k] = r[k] === 0 ? null : 0;
  else if (r[k] === v) r[k] = null;                                     // tap your rank again: unranked
  else { const L = order(rec).filter(d => d !== k); L.splice(v - 1, 0, k); r[k] = v; L.forEach((d, i) => r[d] = i + 1); }   // goes in at that place, the rest move down
  order(rec).forEach((d, i) => r[d] = i + 1);                           // no gaps: 1, 2, 3 ...
  if (!voted(me)) delete votes[me];
  commit();
}

// ---------- drawing ----------
const RSH = ['', '#ec8ab8', '#c5779b', '#9b627d', '#744d5f', '#553c48'];   // 1st ... 5th choice
const pill = x => x == null ? '<span class="pill na">–</span>' : x === 0 ? '<span class="pill x">✕</span>'
  : `<span class="pill" style="background:${RSH[x]};color:${x <= 2 ? '#121113' : '#f1dbe5'}">${x}</span>`;
const roleIcon = role => `<i class="wri ${role}"></i>`;

function badge(r){
  const [n, cls, role, emo] = r, v = voted(n), on = n === me;
  const top = v ? order(votes[n])[0] : null;
  const end = v ? `<span class="cks" style="font:600 13px var(--f-display);color:#6f6a6e">${top ? '1st: ' + DAYNAME[top].slice(0, 3) : 'no days'}</span>` : `<span class="em">${emo}</span>`;
  return `<button type="button" class="badge${v ? ' voted' : ''}${on ? ' on' : ''}" data-n="${esc(n)}" role="option" aria-selected="${on}"><i class="ri ${role}"></i><img class="ci" src="img/poll/classicon_${cls}.jpg" alt=""><span class="bn" style="color:${COL[cls]}">${esc(n)}</span>${end}</button>`;
}
function surveyHTML(){
  const n = remaining(), rec = me ? (votes[me] || blank()) : blank(), lock = !me;
  const unset = me ? PDAYS.filter(k => rec.r[k] == null) : [];
  const hint = lock ? 'Pick your name in "who are you?" first.'
    : unset.length === 5 ? ''
    : unset.length ? `Still to rank: ${unset.map(k => DAYNAME[k]).join(', ')}` : '';
  const ytv = ROSTER.filter(r => !done(r[0]));
  return `<div class="title"><h1><a href="./"><span class="acc">T</span>A<span class="acc">Y</span>NALYSIS</a></h1><h2>3rd raid night<br>availability poll</h2>
      <p class="count"><b>${n}</b> scheduled raid night${n === 1 ? '' : 's'} remain</p></div>
    <div class="sec who"><div class="row"><p class="step">who are you?</p><button type="button" class="pick" id="pick" aria-haspopup="listbox" aria-expanded="false" style="${me ? `color:${COL[RINFO[me][1]]}` : ''}">${me ? esc(me) : 'select your name'}</button></div>
      <div class="list" id="list" role="listbox"></div></div>
    <div class="sec rk${lock ? ' locked' : ''}"><p class="step">rank the days for a third night</p>
      <div class="rtime"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ec8ab8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v5.5l3.5 2"/></svg><span>Same as a standard raid: <b>${RAIDTIME}</b> <small>${esc(TZ)}</small></span></div>
      <p class="rhow"><b>1</b> = your first choice, <b>2</b> = second… <b style="color:var(--crit)">✕</b> = can't make it.</p>
      ${PDAYS.map(k => { const v = rec.r[k], others = PDAYS.filter(d => d !== k && rec.r[d] >= 1).length;
        return `<div class="rrow"><span class="dname">${DAYNAME[k]}</span><span class="rseg" data-k="${k}">${[1, 2, 3, 4, 5].map(i =>
          `<button type="button" data-v="${i}" class="${v === i ? 'on' : ''}"${lock || i > others + 1 ? ' disabled' : ''} aria-label="${DAYNAME[k]}: ${ORD[i]} choice">${i}</button>`).join('')}<button type="button" data-v="x" class="x${v === 0 ? ' on' : ''}"${lock ? ' disabled' : ''} aria-label="${DAYNAME[k]}: can't make it">✕</button></span></div>`; }).join('')}
      ${hint ? `<div class="hint">${hint}</div>` : ''}
    </div>
    <div class="sec"><div class="ytv"><p class="step">yet to vote <span class="ytc">· ${ytv.length}</span></p>${ytv.length ? ytv.map(([n, c]) => `<span style="color:${COL[c]}">${esc(n)}</span>`).join('') : '<span class="all">Everyone has voted</span>'}</div></div>`;
}

function resultHTML(R){
  const open = !allDone(), lead = open ? R.winner : null; if (open) R = {winner: null, rounds: [], counted: R.counted};
  const fin = [];                                                        // finishing order: winner, then last dropped first
  if (R.winner) fin.push(R.winner);
  const last = R.rounds[R.rounds.length - 1];
  if (last) Object.keys(last.tally).filter(k => k !== R.winner).sort((a, b) => last.tally[b] - last.tally[a]).forEach(k => fin.push(k));
  for (let i = R.rounds.length - 1; i >= 0; i--) if (R.rounds[i].out && !fin.includes(R.rounds[i].out)) fin.push(R.rounds[i].out);
  PDAYS.forEach(k => { if (!fin.includes(k)) fin.push(k); });
  const outIn = Object.fromEntries(R.rounds.map((r, i) => [r.out, i + 1]));
  const wr = R.rounds.length, wt = last && R.winner ? last.tally[R.winner] : 0;
  let h = `<h3>third night · ranked choice</h3>`;
  h += R.winner ? `<div class="win"><b>${DAYNAME[R.winner]}</b><span>wins${wr > 1 ? ` in round ${wr}` : ''} with ${wt} of ${last.total} votes</span></div>`
    : lead ? `<div class="win"><b>${DAYNAME[lead]}</b><span>is leading</span></div>` : '';
  h += `<div class="dt"><div class="dr hr"><div class="h a-day">Day</div><div class="h a-can">Can make it</div><div class="h a-dist">Rankings</div><div class="h r a-first">1st choice</div><div class="h r a-avg">Avg rank</div><div class="h r a-res">Ranked choice</div></div>`;
  fin.forEach(k => {
    const cm = canMake(k), hi = cm >= 20, a = avgRank(k);
    const segs = [1, 2, 3, 4, 5].map(i => { const c = ROSTER.filter(r => votes[r[0]] && votes[r[0]].r[k] === i).length;
      return c ? `<i style="width:${c / T * 100}%;background:${RSH[i]}" title="${DAYNAME[k]}: ${c} ranked it ${ORD[i]}"></i>` : ''; }).join('')
      + (cant(k) ? `<i style="width:${cant(k) / T * 100}%;background:var(--crit)" title="${DAYNAME[k]}: ${cant(k)} can't make it"></i>` : '');
    const res = k === R.winner ? `<span class="res2 w">Winner</span>` : outIn[k] ? `<span class="res2">Out in round ${outIn[k]}</span>` : k === lead ? `<span class="res2 w">Leading</span>` : open ? `<span class="res2">–</span>` : cm ? `<span class="res2">Runner-up</span>` : `<span class="res2">${cant(k) ? 'Nobody can' : '–'}</span>`;
    h += `<div class="dr"><div class="c dn2 a-day${sortDay === k ? ' sel' : ''}" data-sort="${k}" title="Sort everyone's ranks by ${DAYNAME[k]}">${DAYNAME[k]}</div>
      <div class="c a-can"><div class="cm" title="${cm} of ${T} raiders can make ${DAYNAME[k]}"><div class="tr${hi ? ' hi' : ''}"><i style="width:${cm / T * 100}%"></i></div><b class="${hi ? 'hi' : ''}">${cm}</b></div></div>
      <div class="c a-dist"><div class="dist">${segs}</div></div>
      <div class="c r num2 a-first">${firsts(k)}</div><div class="c r num2 a-avg">${a == null ? '–' : a.toFixed(1)}</div><div class="c r a-res">${res}</div></div>`;
  });
  h += `</div><div class="rkey"><span class="o"><span class="sh"></span>20+ can make it</span>${[1, 2, 3, 4, 5].map(i => `<span class="o"><span class="sw" style="background:${RSH[i]}"></span>${ORD[i]}</span>`).join('')}<span class="o"><span class="sw" style="background:var(--crit)"></span>Can't make it</span></div>`;
  return h;
}
function roundsHTML(R){
  $('rounds').hidden = !allDone(); if (!allDone()) return '';
  const seen = PDAYS.filter(k => k in R.rounds[0].tally);
  let h = `<h3>rounds</h3><table class="rt"><thead><tr><th>Day</th>${R.rounds.map((_, i) => `<th>Round ${i + 1}</th>`).join('')}</tr></thead><tbody>`;
  seen.forEach(k => {
    h += `<tr><td>${DAYNAME[k]}</td>` + R.rounds.map((r, i) => {
      if (!(k in r.tally)) return `<td class="gone">—</td>`;
      if (r.out === k) return `<td class="cut" title="Fewest votes: dropped, its votes go to their next choice">${r.tally[k]}<small>out</small></td>`;
      if (k === R.winner && i === R.rounds.length - 1) return `<td class="won" title="More than half">${r.tally[k]}</td>`;
      return `<td>${r.tally[k]}</td>`;
    }).join('') + `</tr>`;
  });
  h += `<tr class="ex"><td>No day left</td>${R.rounds.map(r => `<td title="Ballots whose days are all out or ✕">${r.ex}</td>`).join('')}</tr></tbody></table>`;
  h += `<p class="sub">Each round counts every raider's top day still in the running. With no day over half, the day with the fewest is dropped and its votes move to their next choice. Days nobody can make never run.</p>`;
  return h;
}
function everyoneHTML(){
  let rows = ROSTER.slice();
  if (sortDay){ const key = r => { const v = votes[r[0]]; const x = v ? v.r[sortDay] : null; return x >= 1 ? x : x === 0 ? 7 : 8; };
    rows = rows.map((r, i) => [r, i]).sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1]).map(x => x[0]); }
  let h = `<h3>everyone's ranks</h3><div class="mx"><div class="mh first">${sortDay ? `Sorted by ${DAYNAME[sortDay]}` : 'Tap a day to sort'}</div>${PDAYS.map(k => `<div class="mh${sortDay === k ? ' sel' : ''}" data-sort="${k}">${DAYNAME[k].slice(0, 3)}</div>`).join('')}`;
  rows.forEach(([n, cls, role], i) => {
    const v = votes[n], isMe = n === me;
    const gr = i + 2;
    h += `<div class="rowbg${isMe ? ' me' : i % 2 ? ' alt' : ''}" style="grid-row:${gr}"></div><div class="nm2${isMe ? ' me' : ''}${v ? '' : ' nv'}" style="grid-row:${gr};grid-column:1;color:${COL[cls]}">${roleIcon(role)}${esc(n)}</div>`
      + PDAYS.map((k, j) => `<div class="cl2" style="grid-row:${gr};grid-column:${j + 2}" title="${esc(n)} · ${DAYNAME[k]}: ${!v ? "hasn't voted" : v.r[k] == null ? 'not ranked' : v.r[k] === 0 ? "can't make it" : ORD[v.r[k]] + ' choice'}">${pill(v ? v.r[k] : null)}</div>`).join('');
  });
  return h + `</div>`;
}
function render(){
  const listOpen = $('list') && $('list').classList.contains('open');
  $('survey').innerHTML = surveyHTML();
  if (listOpen) openList();
  const R = runoff();
  $('result').innerHTML = resultHTML(R);
  $('rounds').innerHTML = roundsHTML(R);
  const home = document.querySelector(allDone() ? '.ecol' : '.rcol');      // until there's a winner it sits where the rounds go
  if ($('everyone').parentNode !== home) home.appendChild($('everyone'));
  $('everyone').innerHTML = everyoneHTML();
}
function openList(){ $('list').classList.add('open'); $('pick').setAttribute('aria-expanded', 'true'); $('list').innerHTML = ROSTER.map(badge).join(''); }
function closeList(){ const L = $('list'); if (L){ L.classList.remove('open'); $('pick').setAttribute('aria-expanded', 'false'); } }

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b && b.id === 'pick'){ $('list').classList.contains('open') ? closeList() : openList(); return; }
  if (b && b.classList.contains('badge')){ if (unsent && unsent !== b.dataset.n){ clearTimeout(saveTimer); toast('Saving…'); return send(); }   // the last raider's answers go first
    me = b.dataset.n; try { localStorage.setItem('tay-poll-me', me); } catch (e) {} closeList(); render(); return; }
  if (!e.target.closest('.who')) closeList();
  if (b && b.closest('.rseg') && !b.disabled){ const v = b.dataset.v; setRank(b.closest('.rseg').dataset.k, v === 'x' ? 'x' : +v); return; }
  const s = e.target.closest('[data-sort]');
  if (s){ sortDay = sortDay === s.dataset.sort ? '' : s.dataset.sort; render(); if (s.closest('#result')) $('everyone').scrollIntoView({behavior: 'smooth', block: 'start'}); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeList(); });
render(); refresh(); setInterval(refresh, 5000);
new ResizeObserver(() => $('survey').style.setProperty('--sh', $('survey').offsetHeight + 'px')).observe($('survey'));   // for its sticky spot
