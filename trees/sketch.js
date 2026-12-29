// Settings the sliders change; Tree, Branch and Attractor read these
const branchLength = 3;   // how far a branch grows in each step
let pointCount, attractionDistance, killDistance, fromCenter = false, leafy = true,
  region = null;   // where the points go, once painted (a Region)

const $ = id => document.getElementById(id);
const SETTINGS = [
  {id: 'points', label: 'points', min: 50, max: 2000, step: 10, start: 1600, tip: 'How many points the tree grows toward', set: v => pointCount = v},
  {id: 'attraction', label: 'attraction distance', min: 10, max: 360, step: 5, start: 40, tip: 'How far away a point can pull on a branch', set: v => attractionDistance = v},
  {id: 'kill', label: 'kill distance', min: 2, max: 32, step: 1, start: 4, tip: 'How close a branch gets before the point disappears', set: v => killDistance = v},
];

let tree = null, seed = 0, growing = true, showing = false, recording = false,
  planted = 0, wait = 0, fade = 1, leftover = 1, most = 1, regrow = 0, hurry = false,
  painting = false, erasing = false, brush = 90, brushAt = null, dots = [], stroking = null, scattering = 0,
  held = false, peek = 0, peekAt = '';   // a slider being dragged, and how strongly the picture shows what it means

/* ---------- sliders ---------- */
const BRUSH = {id: 'size', label: 'brush size', min: 20, max: 240, step: 10, start: 90, tip: 'How wide the brush is', set: v => brush = v};
function slider(s, where) {
  const el = document.createElement('label');
  el.className = 'set'; el.title = s.tip;
  el.innerHTML = `<span>${s.label}</span><output></output><input type="range" autocomplete="off" id="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}">`;
  where.append(el);
  s.input = el.querySelector('input'); s.out = el.querySelector('output');
}
slider(BRUSH, $('brush-size'));
for (const s of SETTINGS) {
  slider(s, $('sets'));
  s.input.addEventListener('input', () => {
    read(s);
    if (painting) return scatter();
    held = true; peek = 1; peekAt = s.id;
    cancelAnimationFrame(regrow); regrow = requestAnimationFrame(() => { plant(true); growFor(40); paint(); });   // the same tree again, with the new setting, already grown
  });
  s.input.addEventListener('change', letGo);
}
// a slider dragged back to where it began sends no change, so watch the pointer too
for (const e of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(e, letGo);
function letGo() {
  if (!held) return;
  held = false;
  if (showing) return plant();   // play it from the first point
  peek = 1.6;   // a moment more, then it fades
  loop();
}
function read(s) {
  const v = +s.input.value;
  s.set(v); s.out.textContent = v;
  s.input.style.setProperty('--f', (s.input.value - s.input.min) / (s.input.max - s.input.min));
}
function write(s, v) { s.input.value = v; read(s); }
// how the page opens, every time: nothing is remembered, whatever the browser would put back
function defaults() {
  [...SETTINGS, BRUSH].forEach(s => write(s, s.start));
  region = null;
  $('grow').checked = $('leaves').checked = $('show').checked = growing = leafy = showing = true;
  $('center').checked = fromCenter = false;
}
defaults();

/* ---------- the tree ---------- */
// as many canvas pixels as the screen shows, so thin lines stay sharp
let shown = 480;   // the picture's width on the page
function fit() {
  const c = document.querySelector('#stage canvas');
  c.removeAttribute('style');   // p5 sets its own size there; the page's applies
  shown = c.clientWidth || shown;
  const d = Math.min(3, shown * (window.devicePixelRatio || 1) / 800);
  if (Math.abs(d - pixelDensity()) > .001) pixelDensity(d);
  c.removeAttribute('style');
}
window.addEventListener('resize', () => { if (tree && !recording) { fit(); paint(); } });

function setup() {
  const cnv = createCanvas(800, 800);
  cnv.parent('stage'); cnv.elt.removeAttribute('style');   // the page sizes it
  cnv.elt.setAttribute('role', 'img'); cnv.elt.setAttribute('aria-label', 'A tree growing from the bottom of the picture');
  fit();
  newTree();
}

// Plant the tree of this seed. With the points and quads showing, they come first: one point at a time, squares splitting as they fill
function plant(quick) {
  cancelAnimationFrame(regrow);
  hurry = false; wait = 0; fade = leftover = 1; $('note').textContent = '';
  randomSeed(seed); noiseSeed(seed);
  tree = new Tree();
  if (!quick) { held = false; peek = 0; }
  planted = tree.points.length;
  most = tree.qt.leaves().length;
  if (showing && !quick) {
    planted = 0;
    tree.qt = new QuadTree(tree.qt.boundary, tree.qt.capacity);   // the same quadtree, filled again as we watch
  }
  loop();
}

function newTree() { seed = Math.floor(Math.random() * 1e9); plant(); }

function draw() {
  if (!tree) return;
  if (painting) { noLoop(); return paint(); }
  const all = tree.points.length;
  if (planted < all) {
    const frames = constrain(all * .3, 45, 105);   // 0.75 to 1.75 seconds for all of them
    const next = Math.min(all, planted + all / frames);
    for (let i = Math.ceil(planted); i < Math.ceil(next); i++) tree.qt.insert(tree.points[i]);
    planted = next;
    if (planted === all) wait = 10;
  } else if (wait > 0) {
    if (!held) wait--;
    if (!wait && tree.finished) { if (growing) newTree(); else noLoop(); }
  } else if (!tree.finished) growFor(hurry ? 25 : 0);
  fade += (fadeTo() - fade) * .15;   // eased, so a collapse doesn't make them jump
  if (fade < .01) fade = 0;
  if (tree.finished) leftover = Math.max(0, leftover - 1 / 25);   // points it never reached go too
  if (!held) peek = Math.max(0, peek - 1 / 40);
  paint();
}

// one step, or as many as fit in that many milliseconds
function growFor(ms) {
  hurry = ms > 0;
  const end = performance.now() + ms;
  do tree.grow(); while (!tree.finished && performance.now() < end);
  if (tree.finished) {
    wait = 200;   // a bit over 3 seconds of just the tree
    const n = tree.points.filter(a => !a.reached).length;
    $('note').textContent = n ? `${n} ${n === 1 ? 'point' : 'points'} out of reach` : '';
  }
  if (hurry) { fade = fadeTo(); leftover = tree.finished ? 0 : 1; }
}

// How strongly the squares show: full until the first collapse, weaker with each one, nothing once a single square is left.
// The square root keeps the last few collapses visible
function fadeTo() {
  if (tree.finished) return 0;
  return planted < tree.points.length ? 1 : Math.sqrt((tree.qt.leaves().length - 1) / Math.max(1, most - 1));
}

function paint() {
  if (painting) return paintRegion();
  blendMode(BLEND);
  background(0);
  const px = width / shown;   // one pixel on the screen
  if (showing) {
    colorQuads();
    if (fade > 0) tree.qt.show(1.5 * px, fade);
    const left = tree.points.slice(0, Math.ceil(planted)).filter(a => !a.reached);
    drawingContext.globalAlpha = leftover;
    for (const a of left) a.showRing();
    for (const a of left) a.show();
    drawingContext.globalAlpha = 1;
  }
  const k = Math.min(1, peek);
  if (planted === tree.points.length) tree.show();
  if (k) explain(k);
}

// What the slider being dragged means: every point the tree starts with, and how far they reach
function explain(k) {
  blendMode(BLEND);
  const ctx = drawingContext, all = tree.points, px = width / shown;
  const circle = (a, r) => { ctx.moveTo(a.position.x + r, a.position.y); ctx.arc(a.position.x, a.position.y, r, 0, TWO_PI); };
  ctx.save();   // p5 keeps its own note of the colors, so put them back after
  ctx.fillStyle = `rgba(0, 0, 0, ${.65 * k})`; ctx.fillRect(0, 0, width, height);   // the tree steps back
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = k;
  if (peekAt === 'kill') {   // the area around each point that counts as reaching it
    ctx.beginPath();
    for (const a of all) circle(a, killDistance);
    ctx.fillStyle = 'rgba(236, 138, 184, .45)'; ctx.fill();
  }
  for (const a of all) a.showRing();
  for (const a of all) a.show();
  if (peekAt === 'attraction') {   // how far one point pulls: the one nearest the middle
    const far = a => Math.hypot(a.position.x - width / 2, a.position.y - height / 2);
    const mid = all.reduce((a, b) => far(b) < far(a) ? b : a);
    ctx.beginPath(); circle(mid, attractionDistance);
    ctx.fillStyle = 'rgba(236, 138, 184, .18)'; ctx.fill();
    ctx.strokeStyle = 'rgb(236, 138, 184)'; ctx.lineWidth = 2 * px; ctx.stroke();
  }
  ctx.restore();
}


/* ---------- quad colors ---------- */
// From the color alphabet in Paul Green-Armytage, "A Colour Alphabet and the Limits of Colour Coding" (2010), figure 13.
// Left out: its greens (the points are green), yellow and sky (dimmed on black they turn olive and teal), and the ones too dark to see on black
const COLORS = [[240, 163, 255], [0, 117, 220], [153, 63, 0], [255, 204, 153], [128, 128, 128], [194, 0, 136], [255, 164, 5],
  [255, 168, 187], [255, 0, 16], [116, 10, 255], [255, 80, 5]];
// How different two colors look: their distance in CIE L*u*v*, the measure the paper goes by
const LUV = COLORS.map(rgb => {
  const [r, g, b] = rgb.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const x = .4124 * r + .3576 * g + .1805 * b, y = .2126 * r + .7152 * g + .0722 * b, z = .0193 * r + .1192 * g + .9505 * b;
  const d = x + 15 * y + 3 * z, L = y > .008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
  return [L, 13 * L * (4 * x / d - .1978), 13 * L * (9 * y / d - .4683)];
});
const APART = LUV.map(a => LUV.map(b => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
const touch = (a, b) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

// Every new square (from a split, or from four merging) gets a color unlike the squares it touches, the least used one first
function colorQuads() {
  const quads = tree.qt.leaves(), used = COLORS.map(() => 0);
  for (const q of quads) if (q.color) used[q.hue]++;
  for (const q of quads) {
    if (!q.color) {
      const near = quads.filter(o => o !== q && o.color && touch(o.boundary, q.boundary));
      const gap = COLORS.map((c, i) => Math.min(80, ...near.map(o => APART[i][o.hue])));   // 80 is plenty
      const best = Math.max(...gap);
      let pick = -1;
      for (let i = 0; i < COLORS.length; i++) if (gap[i] >= Math.min(best, 60) && (pick < 0 || used[i] < used[pick])) pick = i;
      q.hue = pick; q.color = COLORS[pick]; q.fresh = 1; used[pick]++;
    } else q.fresh = Math.max(0, q.fresh - .06);   // new squares light up, then settle
  }
  forgetSplit(tree.qt);
}
// a split square gives its color up: if its four merge again, it counts as new
function forgetSplit(q) {
  if (!q.divided) return;
  q.color = null;
  for (const c of [q.northwest, q.northeast, q.southwest, q.southeast]) forgetSplit(c);
}

/* ---------- painting where the points go ---------- */
let canvasRegion = null;   // the paint itself, kept while the page is open so it can be changed later
$('paint').onclick = () => {
  canvasRegion = canvasRegion || new Region(width);
  if (!region) canvasRegion.clear();
  region = canvasRegion;
  painting = true; erasing = $('erase').checked = false; brushAt = null;
  cancelAnimationFrame(regrow); held = false; peek = 0; $('note').textContent = '';
  $('tool').classList.add('painting');
  $('stage').title = '';
  noLoop(); scatter();
  $('done').focus({preventScroll: true});
};
// the tree grows into the painted shape, from the very points on screen. Nothing painted: back to the crown
$('done').onclick = () => {
  if (!painting) return;
  endStroke();
  cancelAnimationFrame(scattering); scattering = 0;
  region.read();
  if (region.empty) region = null;
  painting = false; dots = [];
  $('tool').classList.remove('painting');
  $('stage').title = STAGE_TITLE;
  plant();
  $('paint').focus({preventScroll: true});
};
$('clear').onclick = () => { region.clear(); scatter(); };
$('erase').onchange = e => { erasing = e.target.checked; };
const STAGE_TITLE = $('stage').title;
window.addEventListener('keydown', e => { if (painting && e.key === 'Escape') $('done').click(); });

// the ring shows the brush in the middle of the picture while its size changes
BRUSH.input.addEventListener('input', () => { read(BRUSH); brushAt = {x: width / 2, y: height / 2}; paint(); });
BRUSH.input.addEventListener('change', () => { brushAt = null; if (painting) paint(); });

function spot(e) {
  const r = document.querySelector('#stage canvas').getBoundingClientRect();
  return {x: (e.clientX - r.left) / r.width * width, y: (e.clientY - r.top) / r.height * height};
}
const stage = $('stage');
stage.addEventListener('pointerdown', e => {
  if (!painting || e.button || stroking) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  stroking = {id: e.pointerId, at: spot(e)};
  region.stroke(stroking.at, stroking.at, brush, erasing);
  brushAt = stroking.at; later();
});
stage.addEventListener('pointermove', e => {
  if (!painting || (stroking && stroking.id !== e.pointerId)) return;
  brushAt = spot(e);
  if (stroking) {
    const steps = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const s of steps.length ? steps : [e]) {
      const to = spot(s);
      region.stroke(stroking.at, to, brush, erasing);
      stroking.at = to;
    }
  }
  later();
});
function endStroke(e) {
  if (e && stroking && e.pointerId !== stroking.id) return;
  stroking = null;
}
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(t, e => {
  endStroke(e);
  if (painting && e.pointerType !== 'mouse') { brushAt = null; later(); }
});
stage.addEventListener('pointerleave', () => { if (painting && !stroking) { brushAt = null; later(); } });

// put the points in the paint again, once a frame at most
function later() { if (!scattering) scattering = requestAnimationFrame(() => { scattering = 0; if (painting) scatter(); }); }
function scatter() {
  region.read();
  $('stage').classList.toggle('blank', region.empty);
  randomSeed(seed); noiseSeed(seed);   // the same seed as the tree's, so these are the points it will grow to
  dots = region.empty ? [] : Array.from({length: pointCount}, () => new Attractor());
  paint();
}
function paintRegion() {
  const ctx = drawingContext, px = width / shown;
  blendMode(BLEND);
  background(0);
  ctx.save();
  ctx.globalAlpha = .2;
  ctx.drawImage(region.canvas, 0, 0, width, height);
  ctx.restore();
  for (const a of dots) a.showRing();
  for (const a of dots) a.show();
  if (!brushAt) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(brushAt.x, brushAt.y, brush / 2, 0, TWO_PI);
  ctx.strokeStyle = erasing ? 'rgb(236, 138, 184)' : 'rgb(255, 255, 255)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
  ctx.restore();
}

/* ---------- toggles and save ---------- */
// off: the tree on screen finishes and stays. on again: the next one starts
$('grow').onchange = e => {
  growing = e.target.checked;
  if (growing && tree.finished) { wait = 1; loop(); }
};
// on a finished tree the points are gone and the quads have merged, so switching them on plays it again
$('show').onchange = e => {
  showing = e.target.checked;
  if (showing && tree.finished) plant(); else paint();
};
// the same tree again, with the settings the page opens with
$('reset').onclick = () => { defaults(); plant(); };
// the same points, with the trunk starting somewhere else
$('center').onchange = e => { fromCenter = e.target.checked; plant(); };
// the same tree. Leaves switched on open on it as it stands
$('leaves').onchange = e => {
  leafy = e.target.checked;
  if (leafy && tree.finished) wait = Math.max(wait, 60);   // time enough to open
  if (leafy) loop(); else paint();
};
// clicking the picture is the same as the grow switch
$('stage').onclick = () => { if (!recording && !painting) $('grow').click(); };

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('png').onclick = () => {
  pixelDensity(4); paint();   // 3200 x 3200
  document.querySelector('#stage canvas').toBlob(b => download(b, 'emergent-tree.png'), 'image/png');
  fit(); paint();
};

// Play the tree on screen again from the start, as fast as it can be drawn, and keep every other frame: 30 a second, 600 x 600
$('gif').onclick = async () => {
  const button = $('gif'), inputs = document.querySelectorAll('#controls input, #controls button'), size = 600;
  recording = true;
  inputs.forEach(e => e.disabled = true);
  button.textContent = 'saving gif';
  plant(); noLoop();
  shown = size; pixelDensity(size / width);
  const c = document.querySelector('#stage canvas'), gif = new GifWriter(size, size);
  c.removeAttribute('style');
  const frame = delay => gif.add(drawingContext.getImageData(0, 0, size, size).data, delay);
  for (let i = 0; !(tree.finished && !fade && !leftover && !tree.opening()); i++) {
    draw();
    if (i % 2) continue;
    frame(i % 6 === 4 ? 4 : 3);   // hundredths of a second, so 3, 3, 4 makes 30 a second
    if (i % 12 === 0) await new Promise(done => setTimeout(done));   // let the page breathe
  }
  frame(300);   // 3 seconds of the finished tree
  download(gif.finish(), 'emergent-tree.gif');
  button.textContent = 'save gif';
  inputs.forEach(e => e.disabled = false);
  recording = false;
  wait = 200;
  fit(); loop();
};
