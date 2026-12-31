let birds = [];
let generationShown;
let generationStart;
let scoreboard;
let elem = {};

function setup() {
  let canvas = createCanvas(800, 325);
  canvas.parent('stage');
  for (let id of ['generation', 'score', 'flying', 'speed', 'record']) {
    elem[id] = document.getElementById(id);
  }
  scoreboard = new Scoreboard(document.getElementById('board'));
  hood.setup();
  live.listen();
}

function draw() {
  background(0);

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
  // 2 is the double speed every generation starts at. two decimals, so it goes up with every pipe
  write('speed', (speed / 2).toFixed(2) + '×');
  write('record', Math.max(...state.best));
  scoreboard.show(state.best, live.tables[state.generation]);
}

function write(id, text) {
  if (elem[id].innerText !== String(text)) {
    elem[id].innerText = text;
  }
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
  text(pipes === 1 ? 'died last with 1 pipe' : `died last with ${pipes} pipes`, 335, 174);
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
