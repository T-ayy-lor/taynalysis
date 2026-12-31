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

// every number counts since generation 1: [key, title, hover text, value for sorting, how it's shown]. bests go up during a
// generation, everything else when it ends
const per = (all, n) => n ? all / n : null;
const COLUMNS = [
  ['iq', 'iq', "average pipes, scored like a real iq: 100 is the middle of the raid, and most raiders are between 85 and 115", (t, i) => iq(t, i)],
  ['firsts', 'died first', 'generations this raider was the first to die in', (t, i) => t.firsts[i]],
  ['wins', 'died last', 'generations this raider was the last one flying in', (t, i) => t.wins[i]],
  ['best', 'best', 'the most pipes this raider got past in one generation', (t, i, best) => best[i]],
  ['average', 'average', 'pipes in an average generation', (t, i) => per(t.pipes[i], t.generations), v => v.toFixed(1)],
  ['streaks', 'streak', 'the most generations in a row this raider died last in', (t, i) => t.streaks[i]],
  ['zeros', '0 pipes', 'generations without getting past a single pipe', (t, i) => t.zeros[i]],
  ['highs', 'hit top', 'how many of the crashes were into the top pipe. the rest were into the bottom one', (t, i) => per(100 * t.highs[i], t.generations), v => Math.round(v) + '%'],
  ['jumps', 'jumps/pipe', 'jumps for every pipe this raider got past', (t, i) => per(t.jumps[i], t.pipes[i]), v => v.toFixed(1)],
  ['taught', 'taught', "how many times another raider got a changed copy of this one's neural network", (t, i) => t.taught[i]],
  ['teacher', 'learned from', 'whose neural network this raider got a changed copy of most often', (t, i) => t.teacher[i]],
];

// the raid's average is 100, one standard deviation is 15
function iq({ pipes, generations }, i) {
  if (!generations) {
    return null;
  }
  let middle = pipes.reduce((a, b) => a + b) / pipes.length;
  let spread = Math.sqrt(pipes.reduce((sum, p) => sum + (p - middle) ** 2, 0) / pipes.length);
  return spread ? Math.round(100 + 15 * (pipes[i] - middle) / spread) : 100;
}

// a click on a column title sorts by it, another click turns it around
class Scoreboard {
  constructor(table) {
    // a refresh keeps the sorting
    this.sort = { by: 'wins', up: false };
    try {
      let kept = JSON.parse(sessionStorage.getItem('flappy-sort'));
      if (kept.by === 'name' || COLUMNS.some(([key]) => key === kept.by)) {
        this.sort = kept;
      }
    } catch (e) {}

    let titles = table.createTHead().insertRow();
    this.titles = [['name', 'raider', ''], ...COLUMNS].map(([key, words, tip]) => {
      let title = document.createElement('th');
      title.scope = 'col';
      title.innerHTML = `<button type="button">${words}</button>`;
      title.title = tip;
      title.firstChild.onclick = () => {
        // numbers start with the highest, names with a
        this.sort = { by: key, up: this.sort.by === key ? !this.sort.up : key === 'name' || key === 'teacher' };
        try {
          sessionStorage.setItem('flappy-sort', JSON.stringify(this.sort));
        } catch (e) {}
        this.order();
      };
      titles.append(title);
      return { key, title };
    });

    this.body = table.createTBody();
    this.rows = RAIDERS.map(({ name, color }) => {
      let row = this.body.insertRow();
      row.innerHTML = `<th scope="row"><i style="background:${color}"></i><span style="color:${color}">${name}</span></th>` + '<td>–</td>'.repeat(COLUMNS.length);
      return row;
    });
    this.values = RAIDERS.map(() => COLUMNS.map(() => null));
    this.order();
  }

  // writes only what changed
  show(best, table) {
    if (!table || this.best === best && this.table === table) {
      return;
    }
    this.best = best;
    this.table = table;
    this.rows.forEach((row, i) => {
      COLUMNS.forEach(([key, , , value, write], c) => {
        let v = value(table, i, best);
        if (v === this.values[i][c]) {
          return;
        }
        this.values[i][c] = v;
        let cell = row.cells[c + 1];
        cell.textContent = v === null ? '–' : key === 'teacher' ? RAIDERS[v].name : write ? write(v) : v;
        cell.style.color = key === 'teacher' && v !== null ? RAIDERS[v].color : '';
      });
    });
    this.order();
  }

  // raiders without a number go last. a tie goes to whoever died last more often, then the better best
  order() {
    let { by, up } = this.sort;
    let column = key => COLUMNS.findIndex(c => c[0] === key);
    let number = (i, key) => this.values[i][column(key)] ?? -1;
    let compare = (a, b) => {
      if (by === 'name') {
        return RAIDERS[a].name.localeCompare(RAIDERS[b].name);
      }
      let [x, y] = [this.values[a][column(by)], this.values[b][column(by)]];
      if (x === null || y === null) {
        return ((x === null) - (y === null)) * (up ? 1 : -1);
      }
      return by === 'teacher' ? RAIDERS[x].name.localeCompare(RAIDERS[y].name) : x - y;
    };
    let order = RAIDERS.map((_, i) => i)
      .sort((a, b) => (up ? 1 : -1) * compare(a, b) || number(b, 'wins') - number(a, 'wins') || number(b, 'best') - number(a, 'best') || a - b);
    if (String(order) !== this.shown) {
      this.shown = String(order);
      this.body.append(...order.map(i => this.rows[i]));
    }
    for (let { key, title } of this.titles) {
      title.setAttribute('aria-sort', key !== by ? 'none' : up ? 'ascending' : 'descending');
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
