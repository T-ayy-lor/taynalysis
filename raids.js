// The raids page (Taylor's Tayboard design, 2026-12-27): every boss with its pulls per difficulty, then the season's stats.
// Boss rows and the chart come from each boss's nights.json; the stats from season/nights.json, one record per log written by the
// uploader's SeasonParser: pulls [UTC start, length, encounter, boss, difficulty, kill, raiders, deaths, last one up, pull number],
// who {player: {kicks, res, dispels, last, kills, stone, health, rune, gate}}, potions, hits [[amount, player, ability, target, UTC], ...] (each player's best that night), specs {player: spec id}.
const $ = id => document.getElementById(id), esc = tlEsc;
const ENC = {nekzali: '3470', 'entombed-sentinels': '3445', vashnik: '3455', 'lost-explorers': '3497', sszorak: '3420', 'twin-fangs': '3421', 'coiled-altar': '3429', ulatek: '3492'};   // the raid's 8 bosses (Kith'ix is its own raid)
const QUIT = ['Phypherion', 'Shènròn'];   // left the raid: never in the shout-outs (Taylor 2026-12-27)
// spec id -> class -> its color, for the names in the shout-outs (same lists as boss.js)
const SPECS = {250:'Death Knight',251:'Death Knight',252:'Death Knight',577:'Demon Hunter',581:'Demon Hunter',1480:'Demon Hunter',102:'Druid',103:'Druid',104:'Druid',105:'Druid',
  1467:'Evoker',1468:'Evoker',1473:'Evoker',253:'Hunter',254:'Hunter',255:'Hunter',62:'Mage',63:'Mage',64:'Mage',268:'Monk',269:'Monk',270:'Monk',65:'Paladin',66:'Paladin',70:'Paladin',
  256:'Priest',257:'Priest',258:'Priest',259:'Rogue',260:'Rogue',261:'Rogue',262:'Shaman',263:'Shaman',264:'Shaman',265:'Warlock',266:'Warlock',267:'Warlock',71:'Warrior',72:'Warrior',73:'Warrior'};
const CLASS_COLOR = {'Death Knight':'#C41E3A','Demon Hunter':'#A330C9','Druid':'#FF7C0A','Evoker':'#33937F','Hunter':'#AAD372','Mage':'#3FC7EB','Monk':'#00FF98','Paladin':'#F48CBA','Priest':'#FFFFFF','Rogue':'#FFF468','Shaman':'#0070DD','Warlock':'#8788EE','Warrior':'#C69B6D'};
const CHART = {boss: 'coiled-altar', diff: 16, name: 'mythic Coiled Altar'};
const base = `data/${TEAM.id}/${TIER}/`, bust = () => '?t=' + Date.now();
const getJson = async u => { try { const r = await fetch(u + bust(), {cache: 'no-store'}); return r.ok ? await r.json() : null; } catch (e) { return null; } };
const canOpen = b => b.page && (!b.test || SHOW_UNTESTED);
let IDX = {}, SEA = [], hiddenPulls = new Set();

// pulls flagged as bad data (a boss page's flag button) are left out: their night's counts are made again without them
async function dropFlagged(boss){
  const flags = ((await getJson(`${base}${boss}/groups-flags.json`)) || {}).flags || {}, hidden = isEditor() ? [] : Object.keys(flags);   // the editor sees them, like on the boss pages
  hidden.forEach(k => hiddenPulls.add(k));
  await Promise.all(IDX[boss].filter(e => hidden.some(fk => fk.startsWith(e.log + '#'))).map(async e => {
    const D = await getJson(e.file); if (!D) return; const by = {};
    (D.pulls || []).filter(p => !hidden.includes(flagKey(D, p))).forEach(p => { const s = (by[p.diff] ||= {pulls: 0, kills: 0, best: null}); s.pulls++; if (p.kill) s.kills++;
      const g = pullProgress(p); if (!p.kill && (g.phase || g.hp != null) && further(g, s.best == null && !s.phase ? null : {phase: s.phase, hp: s.best})){ s.best = g.hp; s.phase = g.phase; } });
    e.byDiff = by; }));
}
// one night on one difficulty (nights from before byDiff hold one difficulty each)
const nightStat = (e, d) => e.byDiff ? e.byDiff[d] : e.diff === d ? {pulls: e.pulls, kills: e.kill ? 1 : 0, best: e.best, phase: e.phase} : null;
const prog = s => s && (s.phase || s.best != null) ? {phase: s.phase, hp: s.best} : null;
function stats(boss, d){
  const o = {pulls: 0, kills: 0, best: null, night: null};
  (IDX[boss] || []).forEach(e => { const s = nightStat(e, d); if (!s) return; o.pulls += s.pulls; o.kills += s.kills;
    const g = prog(s); if (g && further(g, o.best)){ o.best = g; o.night = e; } });
  return o;
}

function drawBosses(){
  $('bosses').innerHTML = BOSSES.map(b => {
    const st = Object.fromEntries([14, 15, 16].map(d => [d, stats(b.id, d)])), has = d => st[d].pulls || openDiff(d, b.id);
    const to = canOpen(b) && (URL_DIFF && has(URL_DIFF) ? URL_DIFF : [16, 15, 14].find(has)), url = d => esc(bossUrl(b.page, TEAM.id, d));
    const cells = [14, 15, 16].map(d => { const s = st[d]; if (!s.pulls) return '<span class="d none">–</span>';
      const top = s.kills ? '<span class="k">Killed</span>' : `<span>${s.best ? progressText(s.best) : 'no kill'}</span>`, inner = `${top}<small>${s.pulls} pull${s.pulls === 1 ? '' : 's'}</small>`;
      return canOpen(b) ? `<a class="d${s.kills ? '' : ' p'}" href="${url(d)}" aria-label="${esc(b.name)}, ${DIFF_NAME[d]}: ${s.kills ? 'killed' : s.best ? progressText(s.best) : 'no kill'}, ${s.pulls} pulls">${inner}</a>` : `<span class="d">${inner}</span>`; }).join('');
    const main = `<span class="pic"><img src="img/bosses/${b.id}.webp" alt=""></span><span class="nm">${esc(b.name).replace(' the ', ' the&nbsp;')}</span>`;
    return `<li class="row" data-b="${b.id}">${to ? `<a class="main" href="${url(to)}">${main}</a>` : `<span class="main">${main}</span>`}${cells}</li>`;
  }).join('');
}

// ---- the season's stats ----
const isoOf = date => { const [m, d, y] = date.split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
const dayText = date => new Date(isoOf(date) + 'T12:00:00Z').toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'});
const pullTip = p => `${dayText(p.date)} · pull #${p.n}\n${DIFF_NAME[p.diff]} ${p.boss}`;
const num = n => n.toLocaleString('en-US');
const span = s => s < 60 ? `${Math.round(s)} sec` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
const hm = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
const big = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
const tile = (v, label, sub, tip, fun) => `<div class="tile${fun ? ' fun' : ''}" tabindex="0"${tip ? ` data-tip="${esc(tip)}"` : ''}><b>${v}</b><span>${label}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

// how far into the raid night's end (Eastern) a pull began, in minutes; null on a day the team doesn't raid
function pastEnd(utc, date){
  const day = new Date(isoOf(date) + 'T12:00:00Z').getUTCDay(), w = [TEAM, ...(TEAM.extra || [])].find(x => x.days.includes(day)); if (!w) return null;
  const [h, m] = w.end.split(':').map(Number);
  return (utc * 1000 - (wallToUtc(date, '12:00:00', null) + ((h - 12) * 60 + m) * 60000)) / 60000;
}
// the lowest a boss has been without dying (a boss with phases counts only in its last one; a night's 0.0% isn't a wipe but a
// fight the game reset with the bosses dead: Normal Coiled Altar, Sep 7)
async function heartbreaker(){
  let top = null;
  BOSSES.filter(canOpen).forEach(b => (IDX[b.id] || []).forEach(e => [14, 15, 16].forEach(d => { const g = prog(nightStat(e, d));
    if (g && g.hp >= .0005 && (!g.phase || g.phase === 3) && (!top || g.hp < top.best.hp)) top = {best: g, night: e, b, d}; })));
  if (!top) return null;
  const D = await getJson(top.night.file), mine = ((D && D.pulls) || []).filter(p => p.diff === top.d);
  const i = mine.findIndex(p => !p.kill && !hiddenPulls.has(flagKey(D, p)) && pullProgress(p).hp === top.best.hp);
  return {hp: top.best.hp, sub: `${DIFF_NAME[top.d].toLowerCase()} ${top.b.name.replace(/^The /, '')}`, tip: pullTip({date: top.night.date, n: i < 0 ? '?' : i + 1, diff: top.d, boss: top.b.name})};
}

// how much of the fight a pull beat: its three phases count a third each (P3 starts with Zul'jan back at about 40%)
const beaten = g => g.phase === 3 ? (2 + (g.hp == null ? 0 : Math.max(0, 1 - g.hp / .4))) / 3 : g.phase === 2 ? (1 + 1 - (g.hp ?? 1)) / 3 : g.phase === 1 ? (1 - (g.hp ?? 1)) / 3 : 1 - (g.hp ?? 1);
// drawn at the card's real width, so its text keeps its size
const chartW = () => { const el = document.querySelector('.wrap'), out = innerWidth >= 1580; return Math.max(230, Math.round(out ? Math.min(550, innerWidth / 2 - 410) : el.clientWidth) - (innerWidth > 800 ? 36 : 34)); };
function chart(){
  const wk = {};
  (IDX[CHART.boss] || []).forEach(e => { const s = nightStat(e, CHART.diff); if (!s || !s.pulls || !e.date) return; const w = seasonWeek(isoOf(e.date)), o = wk[w] ||= {pulls: 0, kill: false, best: null};
    o.pulls += s.pulls; o.kill ||= s.kills > 0; const g = prog(s); if (g && further(g, o.best)) o.best = g; });
  const ws = Object.keys(wk).map(Number).sort((a, b) => a - b); if (!ws.length) return '';
  const first = ws[0], last = Math.max(ws[ws.length - 1], first), pts = []; let v = 0, best = null, dead = false;
  for (let w = first; w <= last; w++){ const o = wk[w];
    if (o){ dead ||= o.kill; if (o.best && further(o.best, best)) best = o.best; v = dead ? 1 : Math.max(v, best ? beaten(best) : 0); }
    pts.push({w, v, tip: `week ${w}: ${o ? `${o.pulls} pull${o.pulls === 1 ? '' : 's'}, best ${o.kill ? 'a kill' : o.best ? progressText(o.best) : 'unknown'}` : 'no pulls'}`}); }
  const W = chartW(), L = 40, R = W - 40, T = 8, B = W < 400 ? 122 : 112, x = i => pts.length < 2 ? R : L + (R - L) * i / (pts.length - 1), y = q => B - (B - T) * q;
  const line = pts.length < 2 ? `M${L} ${y(pts[0].v)}H${R}` : pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(''), end = pts[pts.length - 1], mid = Math.floor((pts.length - 1) / 2);
  const lab = (i, a) => `<text x="${x(i)}" y="${B + 20}" text-anchor="${a}">week ${pts[i].w}</text>`, step = pts.length < 2 ? R - L : (R - L) / (pts.length - 1);
  return `<div class="card closer"><h3>closer every week: ${CHART.name}</h3><p>how much of the fight we've beaten, best pull so far</p>
    <svg viewBox="0 0 ${W} ${B + 26}" role="img" aria-label="${CHART.name}: ${Math.round(end.v * 100)}% of the fight beaten by week ${end.w}">
    <path d="M${L} ${B}H${R}M${L} ${y(.5)}H${R}" stroke="var(--line)"/><path d="M${L} ${T}H${R}" stroke="var(--good)" stroke-width="1.5" stroke-dasharray="6 4"/>
    <text class="mono" x="${L - 7}" y="${B + 4}" text-anchor="end">0%</text><text class="mono" x="${L - 7}" y="${y(.5) + 4}" text-anchor="end">50%</text><text x="${L - 7}" y="${T + 4}" text-anchor="end" style="font-weight:700;font-size:14px;fill:var(--good)">kill</text>
    <path d="${line}V${B}H${L}Z" fill="var(--accent)" opacity=".13"/><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="${R}" cy="${y(end.v)}" r="5" fill="var(--accent)" stroke="var(--panel)"/><text x="${R + 9}" y="${y(end.v) + 6}" style="font-weight:700;font-size:18px;fill:var(--ink)">${dead ? '✓' : Math.round(end.v * 100) + '%'}</text>
    ${pts.length > 1 ? lab(0, 'middle') : ''}${pts.length > 3 ? lab(mid, 'middle') : ''}${lab(pts.length - 1, 'middle')}
    ${pts.map((p, i) => `<g class="pt"><circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="var(--accent)"/><rect class="hit" x="${x(i) - step / 2}" y="0" width="${step}" height="${B}"><title>${esc(p.tip)}</title></rect></g>`).join('')}</svg></div>`;
}

async function drawStats(){
  if (!SEA.length){ $('stats').hidden = true; return; }
  const P = SEA.flatMap(n => n.pulls.map(p => ({t: p[0], dur: p[1], enc: p[2], boss: p[3], diff: p[4], kill: p[5], n: p[9], raid: p[6], dead: p[7], date: n.date, began: Math.min(p[0], n.began || p[0])}))).filter(p => p.dur != null);
  const nights = {}; P.forEach(p => (nights[p.date] ||= []).push(p));
  const kills = P.filter(p => p.kill).length, tier = Object.keys(ENC), down = tier.filter(b => stats(b, 16).kills).length;
  const secs = Object.values(nights).reduce((a, ps) => a + Math.max(...ps.map(p => p.t + p.dur)) - Math.min(...ps.map(p => p.began)), 0);
  // a night with all 8 bosses killed on Heroic: from its first Heroic pull to the last of the 8 kills
  let clear = null;
  Object.entries(nights).forEach(([date, ps]) => { const h = ps.filter(p => p.diff === 15 && Object.values(ENC).includes(p.enc)), k = {};
    h.filter(p => p.kill).forEach(p => { k[p.enc] = Math.min(k[p.enc] || Infinity, p.t + p.dur); });
    if (Object.keys(k).length < 8) return; const s = Math.max(...Object.values(k)) - Math.min(...h.map(p => p.t)); if (!clear || s < clear.s) clear = {s, date}; });
  // shout-outs: each stat's top player
  const spec = Object.assign({}, ...SEA.map(n => n.specs || {})), sum = {}; SEA.forEach(n => Object.entries(n.who || {}).filter(([w]) => !QUIT.includes(w)).forEach(([w, c]) => Object.entries(c).forEach(([k, v]) => { (sum[k] ||= {})[w] = (sum[k][w] || 0) + v; })));
  const top = k => { const e = Object.entries(sum[k] || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); if (!e.length) return null; return {who: e.filter(x => x[1] === e[0][1]).slice(0, 2).map(x => x[0]), n: num(e[0][1])}; };
  const hit = SEA.flatMap(n => n.hits || (n.big ? [n.big] : [])).filter(h => !QUIT.includes(h[1])).sort((a, b) => b[0] - a[0])[0], hitOn = hit && P.find(p => hit[4] >= p.t - 2 && hit[4] <= p.t + p.dur + 2);
  const rows = [['most interrupts', '', top('kicks')], ['most battle resses', '', top('res')], ['most dispels', '', top('dispels')], ['last one standing', '', top('last'), 'Wipes where they were the last one alive'],
    ['most kills attended', '', top('kills')], ['most healthstones eaten', 'most healthstones', top('stone'), 'Healthstones and Demonic Healthstones'], ['most health potions drank', 'most health potions', top('health')], ['most augment runes used', 'augment runes used', top('rune'), 'Void-Touched Augment Runes'],
    ['biggest hit', '', hit && {who: [hit[1]], n: big(hit[0])}, hit && `${hit[2]} on ${hit[3]}${hitOn ? ' · ' + pullTip(hitOn).replace('\n', ' · ') : ''}`], ['most demonic gateways taken', 'frequent flyer', top('gate'), 'Demonic Gateways taken during boss pulls']].filter(r => r[2]);
  // the bottom tiles
  const late = P.map(p => ({...p, m: pastEnd(p.t, p.date)})).filter(p => p.m != null).sort((a, b) => b.m - a.m)[0];
  const quick = P.filter(p => !p.kill && p.raid >= 10 && p.dead >= p.raid && p.dur > 0).sort((a, b) => a.dur - b.dur)[0], hb = await heartbreaker();
  const mins = late && Math.floor(Math.abs(late.m)), potions = SEA.reduce((a, n) => a + (n.potions || 0), 0);
  $('stats').innerHTML = `<h2>season stats</h2>` +
    tile(num(kills), 'boss kills this season', '', 'Every difficulty') + tile(`${down} of ${tier.length}`, 'mythic bosses down') +
    (clear ? tile(hm(clear.s), 'fastest heroic clear', '', `${dayText(clear.date)}\nall 8 bosses, first pull to last kill`) : tile('–', 'fastest heroic clear')) +
    tile(num(Math.round(secs / 3600)), 'hours raided together', '', `${Object.keys(nights).length} raid nights, first trash to last pull`) + chart() +
    `<div class="card shout"><h3>shout-outs</h3><table><thead><tr><th>for</th><th>who</th><th>record</th></tr></thead><tbody>${rows.map(([l, ph, s, tip]) =>
      `<tr${tip ? ` title="${esc(tip)}"` : ''}><td>${ph ? `<span class="wide">${l}</span><span class="ph">${ph}</span>` : l}</td><td>${s.who.map(w => `<span style="color:${CLASS_COLOR[SPECS[spec[w]]] || 'var(--ink)'}">${esc(w)}</span>`).join(', ')}</td><td>${s.n}</td></tr>`).join('')}</tbody></table></div>` +
    (hb ? tile((hb.hp * 100).toFixed(1) + '%', 'closest heartbreaker', hb.sub, hb.tip, 1) : '') +
    (late ? tile(tlTime.format(new Date(late.t * 1000)).toLowerCase(), 'one more pull', `${mins} min ${late.m >= 0 ? 'past' : 'before'} raid end`, pullTip(late), 1) : '') +
    (quick ? tile(span(quick.dur), 'quickest wipe', `all ${quick.raid} of us`, pullTip(quick), 1) : '') +
    tile(num(potions), 'potions drunk', '', `Combat, healing and mana potions\n${Object.keys(nights).length} raid nights, every difficulty`, 1);
  $('stats').hidden = false; placeChart();
}
// beside the column (wide screens) the chart starts level with the sixth boss, like the design
function placeChart(){ const r = document.querySelectorAll('.row')[5]; if (r) document.documentElement.style.setProperty('--ctop', Math.round(r.offsetTop) + 'px'); }
let drawnW = 0;
addEventListener('resize', () => { const c = document.querySelector('.closer'); if (c && chartW() !== drawnW){ drawnW = chartW(); c.outerHTML = chart(); } placeChart(); });

let sig = '';
async function load(){
  const ids = BOSSES.filter(b => b.page).map(b => b.id);
  const [sea, votes, ...ns] = await Promise.all([getJson(`${base}season/nights.json`), getJson('data/poll/votes.json'), ...ids.map(id => getJson(`${base}${id}/nights.json`))]);
  pollButton();
  $('week').innerHTML = `week <b>${seasonWeek(easternDate())}</b>`;
  const left = raidNightsLeft(votes && votes.votes); $('left').innerHTML = `<b>${left}</b> raid night${left === 1 ? ' remains' : 's remain'}`;
  const now = JSON.stringify([sea, ns]); if (now === sig) return;   // nothing new: leave the page alone
  sig = now;
  ids.forEach((id, i) => { IDX[id] = (ns[i] && ns[i].nights) || []; }); SEA = (sea && sea.nights) || [];
  await Promise.all(ids.map(dropFlagged));
  drawBosses(); await drawStats();
}
drawBosses(); load(); setInterval(load, 15000);
addEventListener('pageshow', e => { if (e.persisted) load(); });
