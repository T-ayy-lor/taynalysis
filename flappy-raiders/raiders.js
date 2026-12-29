// the raid team (the poll's ROSTER), in the order the server counts them, in their class colors
const RAIDERS = [
  { name: 'Integralgrip', color: '#c41e3a' },   // deathknight
  { name: 'Phurry', color: '#c69b6d' },   // warrior
  { name: 'Roychi', color: '#00ff98' },   // monk
  { name: 'Skwup', color: '#f48cba' },   // paladin
  { name: 'Snakespeare', color: '#ffffff' },   // priest
  { name: 'Zynzii', color: '#0070dd' },   // shaman
  { name: 'Cydk', color: '#c41e3a' },   // deathknight
  { name: 'Jeckw', color: '#fff468' },   // rogue
  { name: 'Sueldh', color: '#a330c9' },   // demonhunter
  { name: 'Tayluor', color: '#f48cba' },   // paladin
  { name: 'Waynegry', color: '#c69b6d' },   // warrior
  { name: 'Whispersix', color: '#c69b6d' },   // warrior
  { name: 'Agilitÿ', color: '#aad372' },   // hunter
  { name: 'Aktapewpew', color: '#aad372' },   // hunter
  { name: 'Bowbot', color: '#aad372' },   // hunter
  { name: 'Calexanich', color: '#ffffff' },   // priest
  { name: 'Daragnos', color: '#8788ee' },   // warlock
  { name: 'Kiirelan', color: '#ff7c0a' },   // druid
  { name: 'Monostereo', color: '#8788ee' },   // warlock
  { name: 'Neineimuu', color: '#3fc7eb' },   // mage
  { name: 'Progenesis', color: '#a330c9' },   // demonhunter
  { name: 'Spellrift', color: '#3fc7eb' },   // mage
  { name: 'Yuña', color: '#ffffff' },   // priest
];

// a win for the last one flying in a generation, and the most pipes a raider ever got past in one
class Scoreboard {
  constructor(list) {
    this.teams = RAIDERS.map(({ name, color }) => {
      let row = document.createElement('li');
      row.innerHTML = `<i style="background:${color}"></i><span style="color:${color}">${name}</span><small></small><b></b>`;
      list.append(row);
      return { row, best: row.querySelector('small'), wins: row.querySelector('b') };
    });
  }

  // writes only what changed. most wins first, a tie goes to the better best
  show({ wins, best }) {
    if (this.shown === wins + ' ' + best) {
      return;
    }
    this.shown = wins + ' ' + best;
    RAIDERS.map((_, i) => i)
      .sort((a, b) => wins[b] - wins[a] || best[b] - best[a] || a - b)
      .forEach((i, rank) => {
        this.teams[i].row.style.order = rank;
        this.teams[i].best.innerText = best[i];
        this.teams[i].wins.innerText = wins[i];
      });
  }
}

// names beside the birds, one per raider, where there's room. a name goes up once its place has been free for a moment, and only
// comes down when its bird dies or it's been on top of another name for a while, so names never blink
class NameTags {
  constructor() {
    this.tags = new Map();    // raider -> when it started to overlap an older name, 0 if it doesn't
    this.free = new Map();    // raider -> since when there's been room
  }

  clear() {
    this.tags.clear();
    this.free.clear();
  }

  y(bird) {
    return constrain(bird.y, 8, height - 8);
  }

  overlap(a, b, room) {
    let [left, right] = a.x < b.x ? [a, b] : [b, a];
    return abs(this.y(a) - this.y(b)) < room && right.x - textWidth(RAIDERS[right.team].name) < left.x + 4;
  }

  show(birds) {
    textFont('Source Sans 3');
    textStyle(BOLD);
    textSize(13);
    textAlign(RIGHT, CENTER);
    let now = millis();

    let older = [];
    for (let [team, since] of this.tags) {
      let bird = birds[team];
      let crowded = older.some(b => this.overlap(b, bird, 9));
      if (!bird.alive || (crowded && since && now - since > 800)) {
        this.tags.delete(team);
        this.free.delete(team);
        continue;
      }
      this.tags.set(team, crowded ? since || now : 0);
      older.push(bird);
    }

    for (let bird of birds) {
      if (!bird.alive || this.tags.has(bird.team)) {
        continue;
      }
      if (older.some(b => this.overlap(b, bird, 14))) {
        this.free.delete(bird.team);
      } else if (!this.free.has(bird.team)) {
        this.free.set(bird.team, now);
      } else if (now - this.free.get(bird.team) > 400) {
        this.tags.set(bird.team, 0);
        older.push(bird);
      }
    }

    // a dark edge keeps names readable over pipes
    stroke(0);
    strokeWeight(3);
    for (let bird of older) {
      fill(RAIDERS[bird.team].color);
      text(RAIDERS[bird.team].name, bird.x - 13, this.y(bird));
    }
    noStroke();
  }
}
