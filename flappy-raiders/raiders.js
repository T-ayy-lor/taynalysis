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

// a win for the last one flying in a generation, and the most pipes a raider ever got past in one. a click on a column title sorts
// by it, another click turns it around
class Scoreboard {
  constructor(list) {
    this.list = list;
    this.teams = RAIDERS.map(({ name, color }) => {
      let row = document.createElement('li');
      row.innerHTML = `<i style="background:${color}"></i><span style="color:${color}">${name}</span><small></small><b></b>`;
      list.append(row);
      return { row, best: row.querySelector('small'), wins: row.querySelector('b') };
    });

    // a refresh keeps the sorting
    this.sort = { by: 'wins', up: false };
    try {
      this.sort = JSON.parse(sessionStorage.getItem('flappy-sort-' + list.id)) || this.sort;
    } catch (e) {}
    this.titles = [...list.parentElement.querySelectorAll('button')];
    for (let title of this.titles) {
      title.onclick = () => {
        let by = title.dataset.by;
        // numbers start with the highest, names with a
        this.sort = { by, up: this.sort.by === by ? !this.sort.up : by === 'name' };
        try {
          sessionStorage.setItem('flappy-sort-' + list.id, JSON.stringify(this.sort));
        } catch (e) {}
        this.order();
      };
    }
    this.show({ wins: RAIDERS.map(() => 0), best: RAIDERS.map(() => 0) });
  }

  // writes only what changed
  show({ wins, best }) {
    if (this.shown === wins + ' ' + best) {
      return;
    }
    this.shown = wins + ' ' + best;
    this.numbers = { wins, best };
    this.teams.forEach((team, i) => {
      team.best.innerText = best[i];
      team.wins.innerText = wins[i];
    });
    this.order();
  }

  // a tie goes to more wins, then the better best
  order() {
    let { wins, best } = this.numbers;
    let { by, up } = this.sort;
    let name = (a, b) => RAIDERS[a].name.localeCompare(RAIDERS[b].name);
    let compare = by === 'name' ? name : (a, b) => this.numbers[by][a] - this.numbers[by][b];
    RAIDERS.map((_, i) => i)
      .sort((a, b) => (up ? 1 : -1) * compare(a, b) || wins[b] - wins[a] || best[b] - best[a] || a - b)
      .forEach((i, rank) => {
        this.teams[i].row.style.order = rank;
      });
    for (let title of this.titles) {
      title.dataset.sorted = title.dataset.by !== by ? '' : up ? 'up' : 'down';
    }
  }
}

// every flying bird's name, always, right beside its bird
function showNames(birds) {
  textFont('Source Sans 3');
  textStyle(BOLD);
  textSize(13);
  textAlign(RIGHT, CENTER);
  // a dark edge keeps names readable over pipes
  stroke(0);
  strokeWeight(3);
  for (let bird of birds) {
    if (bird.alive) {
      fill(RAIDERS[bird.team].color);
      text(RAIDERS[bird.team].name, bird.x - 13, constrain(bird.y, 8, height - 8));
    }
  }
  noStroke();
}
