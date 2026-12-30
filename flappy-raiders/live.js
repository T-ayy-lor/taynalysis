// the race runs on the server (server/flappy_server.py); this page only shows it. it asks once a second for the latest pictures,
// 20 for every second of the race, and shows them a moment later so there's always a next one to move toward
const STEPS_PER_SECOND = 60;
const DELAY = 1.7 * STEPS_PER_SECOND;

const live = {
  frames: [],        // [step, state number, pipe speed, [pipe x, top, ...], [bird, y, ...], [birds that jumped]]
  states: {},        // generation, score, wins... by number
  ahead: null,       // the server's step minus this browser's clock
  heard: -Infinity,  // when the last answer came
  eager: false,      // the admin's page asks every second between races too, so the button answers right away
  rest: null,        // between races: { next: when the next one starts, tables }

  clock() {
    return performance.now() * STEPS_PER_SECOND / 1000;
  },

  async listen() {
    let stop = new AbortController();
    let timer = setTimeout(() => stop.abort(), 5000);
    try {
      let newest = this.frames.length ? this.frames[this.frames.length - 1][0] : 0;
      let answer = await fetch('/api/flappy?after=' + newest, { cache: 'no-store', signal: stop.signal });
      if (answer.ok) {
        this.take(await answer.json());
      }
    } catch (e) {
      // the next try is a second away
    }
    clearTimeout(timer);
    // between races there's nothing to miss, except the start
    let wait = this.rest && this.left() > 15 && !this.eager ? 5000 : 1000;
    setTimeout(() => this.listen(), wait);
  },

  take(news) {
    this.heard = performance.now();
    this.rest = 'next' in news ? { next: news.next, tables: news.tables } : null;
    // the quickest answer so far tells the time best. a big jump means the computer slept or the server restarted
    let ahead = news.step - this.clock();
    if (this.ahead === null || ahead > this.ahead || ahead < this.ahead - 5 * STEPS_PER_SECOND) {
      this.ahead = ahead;
    }
    Object.assign(this.states, news.states);
    this.frames.push(...news.frames);
    let old = this.now() - 2 * STEPS_PER_SECOND;
    this.frames = this.frames.filter(frame => frame[0] > old);
    for (let number of Object.keys(this.states)) {
      if (this.frames.length && number < this.frames[0][1]) {
        delete this.states[number];
      }
    }
  },

  // seconds until the next race, by the server's clock
  left() {
    return this.rest.next - (this.clock() + this.ahead) / STEPS_PER_SECOND;
  },

  // the race is over, and its last pictures have been shown
  resting() {
    return this.rest && (!this.frames.length || this.now() > this.frames[this.frames.length - 1][0]);
  },

  // the step on screen
  now() {
    return this.clock() + this.ahead - DELAY;
  },

  // the picture for this moment, or null when there's nothing live to show
  picture() {
    if (!this.frames.length || performance.now() - this.heard > 6000) {
      return null;
    }
    let now = this.now();
    let i = this.frames.length - 1;
    while (i > 0 && this.frames[i][0] > now) {
      i--;
    }
    let [step, number, speed, pipes, birds] = this.frames[i];
    let next = this.frames[i + 1];
    // after a gap (the server restarted) there's nothing in between to show
    if (next && next[0] - step > 3) {
      next = undefined;
    }
    let state = this.states[number];
    if (!state) {
      return null;
    }

    // in between two pictures: pipes move at their speed, birds go straight to where they are next
    let passed = next ? constrain(now - step, 0, next[0] - step) : 0;
    let then = {};
    if (next && this.states[next[1]] && this.states[next[1]].generation === state.generation) {
      for (let k = 0; k < next[4].length; k += 2) {
        then[next[4][k]] = next[4][k + 1];
      }
    }
    let picture = { step, state, speed, pipes: [], birds: new Map(), jumps: new Set() };
    for (let k = 0; k < pipes.length; k += 2) {
      picture.pipes.push({ x: pipes[k] - speed * passed, top: pipes[k + 1] });
    }
    for (let k = 0; k < birds.length; k += 2) {
      let y = birds[k + 1];
      picture.birds.set(birds[k], birds[k] in then ? lerp(y, then[birds[k]], passed / (next[0] - step)) : y);
    }
    // who pressed jump in the last fifth of a second
    for (let j = i; j >= 0 && this.frames[j][0] > now - 12; j--) {
      let then = this.states[this.frames[j][1]];
      if (then && then.generation === state.generation) {
        (this.frames[j][5] || []).forEach(bird => picture.jumps.add(bird));
      }
    }
    return picture;
  }
};
