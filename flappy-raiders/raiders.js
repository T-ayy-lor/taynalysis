// the raid team (the poll's ROSTER), in the order the server counts them. nameColor = class color, color = their birds: 23 colors that are easy to tell apart, from
// Green-Armytage's 26-color alphabet (2010) without the three too dark for a black background, close to the class color where one was free
const RAIDERS = [
  { name: 'Integralgrip', nameColor: '#c41e3a', color: '#ff0010' },   // deathknight, red
  { name: 'Phurry', nameColor: '#c69b6d', color: '#993f00' },   // warrior, caramel
  { name: 'Roychi', nameColor: '#00ff98', color: '#94ffb5' },   // monk, jade
  { name: 'Skwup', nameColor: '#f48cba', color: '#c20088' },   // paladin, mallow
  { name: 'Snakespeare', nameColor: '#ffffff', color: '#ffff80' },   // priest, xanthin
  { name: 'Zynzii', nameColor: '#0070dd', color: '#0075dc' },   // shaman, blue
  { name: 'Cydk', nameColor: '#c41e3a', color: '#990000' },   // deathknight, wine
  { name: 'Jeckw', nameColor: '#fff468', color: '#ffe100' },   // rogue, yellow
  { name: 'Sueldh', nameColor: '#a330c9', color: '#740aff' },   // demonhunter, violet
  { name: 'Tayluor', nameColor: '#f48cba', color: '#ffa8bb' },   // paladin, pink
  { name: 'Waynegry', nameColor: '#c69b6d', color: '#ff5005' },   // warrior, zinnia
  { name: 'Whispersix', nameColor: '#c69b6d', color: '#ffcc99' },   // warrior, honeydew
  { name: 'Agilitÿ', nameColor: '#aad372', color: '#9dcc00' },   // hunter, lime
  { name: 'Aktapewpew', nameColor: '#aad372', color: '#426600' },   // hunter, quagmire
  { name: 'Bowbot', nameColor: '#aad372', color: '#8f7c00' },   // hunter, khaki
  { name: 'Calexanich', nameColor: '#ffffff', color: '#808080' },   // priest, iron
  { name: 'Daragnos', nameColor: '#8788ee', color: '#2bce48' },   // warlock, green
  { name: 'Kiirelan', nameColor: '#ff7c0a', color: '#ffa405' },   // druid, orpiment
  { name: 'Monostereo', nameColor: '#8788ee', color: '#005c31' },   // warlock, forest
  { name: 'Neineimuu', nameColor: '#3fc7eb', color: '#5ef1f2' },   // mage, sky
  { name: 'Progenesis', nameColor: '#a330c9', color: '#e0ff66' },   // demonhunter, uranium
  { name: 'Spellrift', nameColor: '#3fc7eb', color: '#00998f' },   // mage, turquoise
  { name: 'Yuña', nameColor: '#ffffff', color: '#f0a3ff' },   // priest, amethyst
];

// a raider's points: one for every pipe one of their birds gets past, in this round
class Scoreboard {
  constructor(list) {
    this.teams = RAIDERS.map(({ name, nameColor, color }) => {
      let row = document.createElement('li');
      row.innerHTML = `<i style="background:${color}"></i><span style="color:${nameColor}">${name}</span><small></small><b></b>`;
      list.append(row);
      return { row, count: row.querySelector('small'), number: row.querySelector('b') };
    });
  }

  // writes only what changed. the server sends the order: the raiders still in, then those out, best first
  show(birds, state) {
    let alive = this.teams.map(() => 0);
    for (let bird of birds) {
      if (bird.alive) {
        alive[bird.team]++;
      }
    }
    let through = FIELD[state.round + 1];
    state.order.forEach((i, rank) => {
      let team = this.teams[i];
      let outIn = state.outIn[i];
      let extinct = !outIn && !state.born.includes(i);
      let now = [rank, outIn, state.points[i], alive[i], extinct, rank < through].join();
      if (now === team.shown) {
        return;
      }
      team.shown = now;
      team.row.style.order = rank;
      team.row.classList.toggle('out', outIn > 0);
      team.row.classList.toggle('extinct', extinct);
      team.row.classList.toggle('through', !outIn && rank < through);
      team.count.innerText = outIn ? 'round ' + outIn : '×' + alive[i];
      team.number.innerText = outIn ? '' : state.points[i];
    });
  }
}

// names beside the birds: one per raider, only where there's room. a name that's up stays up until another one really gets in its way
class NameTags {
  constructor() {
    this.tags = new Map();   // raider -> the bird that carries the name
  }

  clear() {
    this.tags.clear();
  }

  y(bird) {
    return constrain(bird.y, 8, height - 8);
  }

  show(birds) {
    for (let [team, bird] of this.tags) {
      let blocked = [...this.tags].some(([other, b]) => other < team && abs(this.y(b) - this.y(bird)) < 12);
      if (!bird.alive || blocked) {
        this.tags.delete(team);
      }
    }
    for (let bird of birds) {
      if (bird.alive && !this.tags.has(bird.team) && [...this.tags.values()].every(b => abs(this.y(b) - this.y(bird)) > 14)) {
        this.tags.set(bird.team, bird);
      }
    }

    // named birds go on top, so a name never points at someone else's bird
    for (let bird of this.tags.values()) {
      bird.show();
    }

    textFont('Source Sans 3');
    textStyle(BOLD);
    textSize(13);
    textAlign(RIGHT, CENTER);
    // a dark edge keeps names readable over pipes
    stroke(0);
    strokeWeight(3);
    for (let [team, bird] of this.tags) {
      fill(RAIDERS[team].nameColor);
      text(RAIDERS[team].name, bird.x - 13, this.y(bird));
    }
    noStroke();
  }
}
