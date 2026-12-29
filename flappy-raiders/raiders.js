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

// every bird's name, always. names that would end up on top of each other push each other up and down, with a thin line to the bird
class NameTags {
  constructor() {
    this.y = RAIDERS.map(() => height / 2);
  }

  show(birds) {
    textFont('Source Sans 3');
    textStyle(BOLD);
    textSize(13);
    textAlign(RIGHT, CENTER);
    let tags = birds.filter(bird => bird.alive).map(bird => {
      let right = bird.x - 13;
      let goal = constrain(bird.y, 8, height - 8);
      return { bird, right, left: right - textWidth(RAIDERS[bird.team].name), y: lerp(this.y[bird.team], goal, 0.25) };
    });
    const ROOM = 13;
    for (let round = 0; round < 40; round++) {
      let moved = false;
      tags.sort((a, b) => a.y - b.y || a.bird.team - b.bird.team);
      for (let i = 0; i < tags.length; i++) {
        for (let j = i + 1; j < tags.length && tags[j].y - tags[i].y < ROOM - 0.1; j++) {
          let [a, b] = [tags[i], tags[j]];
          if (a.left < b.right + 4 && b.left < a.right + 4) {
            let push = (ROOM - (b.y - a.y)) / 2;
            a.y -= push;
            b.y += push;
            moved = true;
          }
        }
      }
      for (let tag of tags) {
        tag.y = constrain(tag.y, 8, height - 8);
      }
      if (!moved) {
        break;
      }
    }

    for (let { bird, right, y } of tags) {
      let color = RAIDERS[bird.team].color;
      this.y[bird.team] = y;
      let there = constrain(bird.y, 0, height);
      if (abs(there - y) > 6) {
        stroke(color + '99');
        strokeWeight(1);
        line(right + 2, y, bird.x, there);
      }
    }
    for (let bird of birds) {
      if (bird.alive) {
        bird.show();
      }
    }
    // a dark edge keeps names readable over pipes
    stroke(0);
    strokeWeight(3);
    for (let { bird, right, y } of tags) {
      fill(RAIDERS[bird.team].color);
      text(RAIDERS[bird.team].name, right, y);
    }
    noStroke();
  }
}
