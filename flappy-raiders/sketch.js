let birds = [];
let generationShown = '';
let scoreboard;
let winnersShown;
let nameTags;
let elem = {};

function setup() {
  let canvas = createCanvas(800, 325);
  canvas.parent('stage');
  for (let id of ['round', 'generation', 'score', 'clock', 'clock-label', 'winners', 'wins', 'last-name', 'last-time']) {
    elem[id] = document.getElementById(id);
  }
  scoreboard = new Scoreboard(document.getElementById('board'));
  nameTags = new NameTags();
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
  let { state, step } = picture;

  // a new generation is a new flock
  let flock = Math.floor(step / (ROUNDS * ROUND_STEPS)) + ' ' + state.round + ' ' + state.generation;
  if (flock !== generationShown) {
    generationShown = flock;
    birds = state.born.map(team => new Bird(team));
    nameTags.clear();
  }
  birds.forEach((bird, i) => {
    bird.alive = picture.birds.has(i);
    if (bird.alive) {
      bird.y = picture.birds.get(i);
    }
  });

  for (let { x, top } of picture.pipes) {
    new Pipe(x, top).show();
  }
  for (let bird of birds) {
    if (bird.alive) {
      bird.show();
    }
  }
  nameTags.show(birds);

  // the winner is called out for the first 10 seconds of the next knockout
  let into = step % (ROUNDS * ROUND_STEPS);
  let last = state.winners.last;
  if (last && last[0] === Math.floor(step / (ROUNDS * ROUND_STEPS)) - 1 && into < 10 * STEPS_PER_SECOND) {
    showWinner(RAIDERS[last[1]]);
  }
  showNumbers(state, into);
  showWins(state.winners);
}

function showNumbers(state, into) {
  let final = state.round === ROUNDS - 1;
  let seconds = Math.ceil((ROUND_STEPS - into % ROUND_STEPS) / STEPS_PER_SECOND);
  write('round', final ? 'final' : `${state.round + 1} of ${ROUNDS}`);
  write('generation', state.generation);
  write('score', state.score);
  write('clock-label', final ? 'winner in' : 'next cut');
  write('clock', Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
  scoreboard.show(birds, state);
}

// everyone who ever won a knockout, most wins first. a tie stays in roster order
function showWins({ wins, last }) {
  if (winnersShown === String(last)) {
    return;
  }
  winnersShown = String(last);
  elem.winners.hidden = !last;
  if (!last) {
    return;
  }
  let [, raider, time] = last;
  write('last-name', RAIDERS[raider].name);
  elem['last-name'].style.color = RAIDERS[raider].nameColor;
  // the viewer's own time
  write('last-time', new Date(time * 1000).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' }));
  elem.wins.innerHTML = wins.map((count, i) => ({ count, ...RAIDERS[i] }))
    .filter(row => row.count > 0)
    .sort((a, b) => b.count - a.count)
    .map(row => `<li><i style="background:${row.color}"></i><span style="color:${row.nameColor}">${row.name}</span><b>${row.count}</b></li>`)
    .join('');
}

function write(id, text) {
  if (elem[id].innerText !== String(text)) {
    elem[id].innerText = text;
  }
}

// right of the birds, in the part a phone shows too
function showWinner(raider) {
  noStroke();
  fill(0, 190);
  rect(125, 85, 290, 150, 10);
  textFont('Barlow Semi Condensed');
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  fill(raider.nameColor);
  textSize(54);
  text(raider.name, 270, 140);
  fill('#ebe8ea');
  textSize(26);
  text('wins the knockout!', 270, 193);
}

function message(words) {
  noStroke();
  fill('#a19ba0');
  textFont('Source Sans 3');
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  textSize(18);
  text(words, 210, height / 2);
}
