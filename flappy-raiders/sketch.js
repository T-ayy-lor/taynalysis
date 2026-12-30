let birds = [];
let generationShown;
let generationStart;
let scoreboard;
let overall;
let elem = {};

function setup() {
  let canvas = createCanvas(800, 325);
  canvas.parent('stage');
  for (let id of ['generation', 'score', 'flying', 'speed', 'record']) {
    elem[id] = document.getElementById(id);
  }
  scoreboard = new Scoreboard(document.getElementById('board'));
  overall = new Scoreboard(document.getElementById('overall'));
  hood.setup();
  live.listen();
}

function draw() {
  background(0);

  if (live.resting()) {
    showCountdown();
    return;
  }

  let picture = live.picture();
  if (!picture) {
    // the first moment says nothing, it's usually over before anyone can read it
    if (millis() > 3000) {
      message("can't reach the race, trying again");
    }
    return;
  }
  let { state, step, speed } = picture;

  // a new generation is a new flock: a bird for every raider
  if (state.generation !== generationShown) {
    generationShown = state.generation;
    generationStart = step;
    birds = RAIDERS.map((_, raider) => new Bird(raider));
  }
  birds.forEach((bird, i) => {
    bird.x = state.x[i];
    bird.alive = picture.birds.has(i);
    if (bird.alive) {
      bird.y = picture.birds.get(i);
    }
  });

  for (let { x, top } of picture.pipes) {
    new Pipe(x, top).show();
  }
  if (hood.on) {
    hood.show(birds, picture.pipes);
  }
  for (let bird of birds) {
    if (bird.alive) {
      bird.show();
    }
  }
  if (hood.on) {
    hood.showJumps(birds, picture.jumps);
  }
  showNames(birds);

  // the last one flying is called out at the start of the next generation
  if (state.last && step - generationStart < 2 * STEPS_PER_SECOND) {
    showWinner(RAIDERS[state.last[0]], state.last[1]);
  }

  write('generation', state.generation);
  write('score', state.score);
  write('flying', birds.filter(bird => bird.alive).length);
  // how many times faster than a generation starts. two decimals, so it goes up with every pipe
  write('speed', (speed / 2).toFixed(2) + '×');
  write('record', Math.max(state.score, state.record ?? Math.max(...state.best)));
  scoreboard.show(state);
  overall.show(state.overall);
}

function write(id, text) {
  if (elem[id].innerText !== String(text)) {
    elem[id].innerText = text;
  }
}

// between races: how long until the next one, and tonight's and the season's tables
function showCountdown() {
  let { next, tables } = live.rest;
  generationShown = undefined;
  for (let id of ['generation', 'flying', 'score', 'speed', 'record']) {
    write(id, '–');
  }
  // where the next race goes on, and tonight's record until midnight
  if (tables.generation > 1) {
    write('generation', tables.generation);
  }
  if (Math.max(...tables.best)) {
    write('record', Math.max(...tables.best));
  }
  scoreboard.show(tables);
  overall.show(tables.overall);
  if (!next) {
    return message('no race planned');
  }

  let left = Math.max(0, Math.ceil(live.left()));
  let two = n => String(n).padStart(2, '0');
  let days = Math.floor(left / 86400);
  let time = `${two(Math.floor(left / 3600) % 24)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
  let when = new Date(next * 1000).toLocaleString('en-US', { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  noStroke();
  textAlign(CENTER, CENTER);
  textFont('Source Sans 3');
  textStyle(BOLD);
  textSize(20);
  fill('#a19ba0');
  text('next race in', middle(), 92);
  text(when.replace(/^\w+, \w+/, day => day.toLowerCase()), middle(), 238);
  fill('#ebe8ea');
  textFont('Barlow Semi Condensed');
  let words = (days ? days + 'd ' : '') + time;
  textSize(84);
  // smaller when it wouldn't fit a phone
  textSize(Math.min(84, 84 * middle() * 1.7 / textWidth(words)));
  steady(words, middle(), 164);
}

// every digit gets the same room, so a ticking clock doesn't wobble
function steady(words, x, y) {
  let digit = Math.max(...[...'0123456789'].map(d => textWidth(d)));
  let widths = [...words].map(c => /\d/.test(c) ? digit : textWidth(c));
  x -= widths.reduce((a, b) => a + b) / 2;
  [...words].forEach((c, i) => {
    text(c, x + widths[i] / 2, y);
    x += widths[i];
  });
}

// the middle of what's in view: a phone shows only the left side
function middle() {
  let stage = document.getElementById('stage');
  return Math.min(width, height * stage.clientWidth / stage.clientHeight) / 2;
}

// right of the birds, in the part a phone shows too
function showWinner(raider, pipes) {
  textFont('Barlow Semi Condensed');
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  stroke(0);
  strokeWeight(6);
  fill(raider.color);
  textSize(32);
  text(raider.name, 335, 145);
  fill('#ebe8ea');
  textSize(18);
  text(pipes === 1 ? 'wins with 1 pipe' : `wins with ${pipes} pipes`, 335, 174);
  noStroke();
}

function message(words) {
  noStroke();
  fill('#a19ba0');
  textFont('Source Sans 3');
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  textSize(18);
  text(words, middle(), height / 2);
}
