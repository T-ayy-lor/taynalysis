#!/usr/bin/env python3
"""Flappy raiders: runs the one race everybody watches, and tells the page what's happening. Python standard library only.

The game is Taylor's (p5 + ml5, 2025): birds with small neural networks that learn from the ones that last longest. Nobody is
ever out: all 23 raiders have one bird in every generation. The last one flying wins it, if it got past a pipe. The best bird keeps its
brain, everyone else gets a slightly changed copy of one of the best birds' brains. Every point makes the pipes faster, until the
next generation, so every generation ends.

It never stops: one race, day and night, with one table that counts everything since generation 1. It runs at double speed: two of the
game's steps every 60th of a second.

GET /api/flappy                      the last 3 seconds, to tune in
GET /api/flappy?after=STEP&have=GEN  everything since that step (the page asks once a second), and the table when a generation newer
                                     than the page has begun

The brains and the table are saved once a minute and when the service stops, so a restart goes on with the same generation.
"""
import json, os, random, signal, sys, threading, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

STATE_FILE = os.environ.get('TAYNALYSIS_FLAPPY_STATE', '')
PORT = int(os.environ.get('TAYNALYSIS_FLAPPY_PORT', '8788'))
SAVE_EVERY = 60                            # seconds
clock = time.time
WIDTH, HEIGHT = 800, 325
RATE = 60                                  # ticks a second
PACE = 2                                   # the game's steps in every tick: double speed
FRAME = 2                                  # a picture every 2 ticks, 30 a second; the page fills in between
KEEP = 10 * RATE // FRAME                  # pictures kept: 10 seconds
RAIDERS = 23                               # one bird each (the page's RAIDERS has the names)
PARENTS = 5                                # the best birds of a generation, whose brains the next one gets
MUTATION, CHANGE = .05, .3                 # how many of a copy's weights change, and by how much
FRESH = 6                                  # brand-new brains while a generation can't get past 3 pipes
SPEED, FASTER = 2, .05                     # pixels a step, and how much faster every point makes it
APART = 200                                # pixels between pipes
INPUTS, HIDDEN = 5, 16


class Brain:
    """5 inputs, 16 hidden (relu), 2 outputs: flap or no flap. Same starting weights as ml5's."""
    def __init__(self, rnd, weights=None):
        self.weights = weights or self.random_weights(rnd)
        self.ready = None

    @staticmethod
    def random_weights(rnd):
        out = []
        for fan_in, fan_out in ((INPUTS, HIDDEN), (HIDDEN, 2)):
            spread = (2 / (fan_in + fan_out)) ** .5 / .8796
            for _ in range(fan_out):
                out.append(0.0)                                   # bias
                for _ in range(fan_in):
                    v = rnd.gauss(0, 1)
                    while abs(v) > 2: v = rnd.gauss(0, 1)
                    out.append(v * spread)
        return out

    def prepare(self):
        """The same sums with less work: flapping wins when (flap - no flap) isn't negative."""
        w, n = self.weights, INPUTS + 1
        flap, no = n * HIDDEN, n * HIDDEN + HIDDEN + 1
        self.bias = w[flap] - w[no]
        self.ready = [(*w[k * n:k * n + n], w[flap + 1 + k] - w[no + 1 + k]) for k in range(HIDDEN)]

    def aim(self, top, speed):
        """The gap and the speed stay the same for a whole pipe, so their part is only worked out once."""
        if self.ready is None: self.prepare()
        c, e = top / HEIGHT, speed / 10
        self.aimed = [(bias + c * wc + e * we, wa / HEIGHT, wb / HEIGHT, wd / WIDTH, out) for bias, wa, wb, wc, wd, we, out in self.ready]

    def decide(self, y, velocity, distance):
        total = self.bias
        for bias, wa, wb, wd, out in self.aimed:
            h = bias + y * wa + velocity * wb + distance * wd
            if h > 0: total += h * out
        return total >= 0

    def child(self, rnd):
        """A copy with a few weights changed a little, always at least one."""
        weights = list(self.weights)
        sure = rnd.randrange(len(weights))
        for i in range(len(weights)):
            if i == sure or rnd.random() < MUTATION: weights[i] += rnd.gauss(0, CHANGE)
        return Brain(rnd, weights)


class Bird:
    SIZE = 8                                                      # half as wide as the dot on the page
    BACK, NEXT = 90, 7                                            # the flock: every bird has its own place, 7 pixels apart

    def __init__(self, brain, place):
        self.brain, self.x = brain, self.BACK + place * self.NEXT
        self.y, self.velocity = HEIGHT / 2, 0.0
        self.flown, self.points, self.alive = 0, 0, True
        self.jumped = False                                       # since the last picture
        self.jumps, self.high = 0, False                          # how often it jumped, and whether it hit the top pipe
        self.ahead = None                                         # the pipe it's flying at
        self.speed, self.brain_pipe = 0, None                     # what its brain has aimed for

    def move(self, pipe):
        if self.brain.decide(self.y, self.velocity, pipe.x - self.x):
            self.velocity -= 10
            self.jumps += 1
            self.jumped = True
        self.velocity += .5                                       # gravity
        self.y += self.velocity
        self.velocity *= .95
        if self.y > HEIGHT: self.y, self.velocity = HEIGHT, 0.0   # the floor


class Pipe:
    WIDE, GAP = 20, 100

    def __init__(self, rnd, x):
        self.x, self.top = x, rnd.random() * (HEIGHT - self.GAP)

    def hits(self, b):
        """Does any part of the dot touch the pipe?"""
        beside = max(self.x - b.x, b.x - self.x - self.WIDE, 0)
        if beside >= b.SIZE: return False
        reach = (b.SIZE ** 2 - beside ** 2) ** .5
        return b.y - reach < self.top or b.y + reach > self.top + self.GAP


COUNTS = ('wins', 'best', 'firsts', 'pipes', 'zeros', 'jumps', 'highs', 'streak', 'streaks', 'taught')


class Game:
    def __init__(self, saved=None, seed=None):
        self.rnd = random.Random(seed)
        saved = saved or {}
        self.generation = saved.get('generation', 1)
        # one number per raider: generations died last in (wins), the most pipes in one, generations died first in, all pipes passed,
        # generations without a single pipe, jumps, crashes into the top pipe, wins in a row now and at most, copies others got of its brain
        self.stats = saved.get('stats') or {name: [0] * RAIDERS for name in COUNTS}
        self.lessons = saved.get('lessons') or [[0] * RAIDERS for _ in range(RAIDERS)]     # how often each raider got a copy of each other one's brain
        self.teacher = saved.get('teacher') or [None] * RAIDERS   # the one each raider got most copies from
        self.last = saved.get('last')                             # who won the last generation
        self.pipes = [Pipe(self.rnd, WIDTH)]
        self.leader = []
        self.start([Brain(self.rnd, b) for b in saved.get('brains') or [None] * RAIDERS])

    def saved(self):
        """Everything a restart needs. The brains are the ones this generation started with."""
        return {'generation': self.generation, 'stats': self.stats, 'lessons': self.lessons, 'teacher': self.teacher, 'last': self.last,
                'brains': [b.brain.weights for b in self.birds]}

    def table(self):
        """What the page's table needs, but the bests: those go up during a generation."""
        return {'generations': self.generation - 1, 'teacher': self.teacher,
                **{name: self.stats[name] for name in COUNTS if name not in ('best', 'streak')}}

    def start(self, brains):
        places = list(range(RAIDERS))
        self.rnd.shuffle(places)                                  # a new place in the flock every generation
        self.birds = [Bird(b, p) for b, p in zip(brains, places)]
        self.living = list(self.birds)
        self.first = None                                         # the first one to die
        self.score, self.speed, self.scrolled = 0, SPEED, 0.0
        self.changed = True

    def next(self):
        """One step. True when a new generation starts."""
        speed = self.speed
        self.scrolled += speed
        for p in self.pipes: p.x -= speed
        if self.pipes[0].x < -Pipe.WIDE: self.pipes.pop(0)
        if self.pipes[-1].x <= WIDTH - APART: self.pipes.append(Pipe(self.rnd, self.pipes[-1].x + APART))
        died = False
        for b in self.living:
            for p in self.pipes:
                if p.x + Pipe.WIDE + b.SIZE > b.x: break
            if p is not b.ahead:
                if b.ahead: self.passed(b)
                b.ahead = p
                if b.points > self.score:
                    self.score, self.changed = b.points, True
                    self.speed = SPEED + FASTER * self.score
            if b.speed != speed or b.brain_pipe is not p:
                b.brain.aim(p.top, speed)
                b.speed, b.brain_pipe = speed, p
            b.move(p)
            if p.hits(b):
                b.alive, died = False, True
                b.flown = self.scrolled + b.x                     # so a place further back is no help
                b.high = b.y < p.top + p.GAP / 2
        if died:
            if self.first is None:                                # a few in the same moment: whoever got least far
                self.first = min((b for b in self.living if not b.alive), key=lambda b: b.flown)
            self.living = [b for b in self.living if b.alive]
        if self.living: self.leader = self.living
        else:
            self.end()
            return True

    def passed(self, b):
        """One more pipe. The bests go up right away, not when the generation ends."""
        b.points += 1
        raider = self.birds.index(b)
        best = self.stats['best']
        if b.points > best[raider]: best[raider], self.changed = b.points, True

    def end(self):
        # the last one flying; if the last few died in the same moment, whoever got furthest
        winner = max(self.leader, key=lambda b: b.flown)
        raider = self.birds.index(winner)
        s = self.stats
        for i, b in enumerate(self.birds):
            s['pipes'][i] += b.points
            s['zeros'][i] += not b.points
            s['jumps'][i] += b.jumps
            s['highs'][i] += b.high
            won = b is winner and self.score > 0                  # nobody wins when everyone crashed into the first pipe
            s['wins'][i] += won
            s['streak'][i] = s['streak'][i] + 1 if won else 0
            s['streaks'][i] = max(s['streaks'][i], s['streak'][i])
        s['firsts'][self.birds.index(self.first)] += 1
        self.last = [raider, self.score] if self.score else None
        top = sorted(self.birds, key=lambda b: -b.flown)[:PARENTS]
        parents, brains = [], []
        for b in self.birds:
            parents.append(b if b is top[0] else self.rnd.choice(top))
            brains.append(b.brain if b is top[0] else parents[-1].brain.child(self.rnd))
        if self.score < 3:                                        # nobody's any good yet: some try something completely new
            others = [i for i, b in enumerate(self.birds) if b is not top[0]]
            for i in self.rnd.sample(others, FRESH): brains[i], parents[i] = Brain(self.rnd), None
        for i, parent in enumerate(parents):
            if parent in (None, self.birds[i]): continue
            j = self.birds.index(parent)
            s['taught'][j] += 1
            self.lessons[i][j] += 1
            if self.teacher[i] is None or self.lessons[i][j] > self.lessons[i][self.teacher[i]]: self.teacher[i] = j
        self.generation += 1
        self.pipes = self.pipes[-1:]
        self.start(brains)


class Broadcast:
    """The last seconds of the race, ready to send."""
    def __init__(self):
        self.lock = threading.Lock()
        self.frames = deque(maxlen=KEEP)                          # (step, state number, generation, text)
        self.states, self.tables = {}, {}                         # by number, and by generation
        self.version = int(time.time()) * 1000                    # higher than before a restart, so open pages carry on

    def add(self, game, step):
        """One picture."""
        state = table = None
        if game.changed:
            game.changed = False
            state = json.dumps({'generation': game.generation, 'score': game.score, 'best': game.stats['best'], 'last': game.last,
                                'x': [b.x for b in game.birds]}, separators=(',', ':'))
            if game.generation not in self.tables: table = json.dumps(game.table(), separators=(',', ':'))
        pipes = ','.join(f'{p.x:.1f},{p.top:.0f}' for p in game.pipes)
        birds = ','.join(f'{i},{b.y:.0f}' for i, b in enumerate(game.birds) if b.alive)
        jumps = ','.join(str(i) for i, b in enumerate(game.birds) if b.jumped)
        for b in game.birds: b.jumped = False
        with self.lock:
            if state:
                self.version += 1
                self.states[self.version] = state
            if table: self.tables[game.generation] = table
            self.frames.append((step, self.version, game.generation, f'[{step},{self.version},{game.speed * PACE:.2f},[{pipes}],[{birds}],[{jumps}]]'))
            if state:
                _, number, generation, _ = self.frames[0]
                for v in [v for v in self.states if v < number]: del self.states[v]
                for g in [g for g in self.tables if g < generation]: del self.tables[g]

    def since(self, after, have):
        with self.lock:
            if not self.frames: return None
            newest = self.frames[-1][0]
            if not self.frames[0][0] <= after <= newest: after = newest - 3 * RATE
            frames = [f for f in self.frames if f[0] > after]
            states = sorted({f[1] for f in frames})
            tables = sorted({f[2] for f in frames} - {have})
            return ('{"step":%d,"states":{%s},"tables":{%s},"frames":[%s]}' % (
                newest, ','.join(f'"{v}":{self.states[v]}' for v in states), ','.join(f'"{g}":{self.tables[g]}' for g in tables),
                ','.join(f[3] for f in frames))).encode()


BROADCAST = Broadcast()


def load(path):
    """The saved game, or None for a new one. A file that can't be used is kept for a look, never written over."""
    try:
        with open(path) as f: saved = json.load(f)
        if 'night' in saved or 'wins' in saved:                   # from when there were raid nights: everything starts at 0
            os.replace(path, path + '.before-infinite')
            return None
        size = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * 2
        counts = [saved['stats'][name] for name in COUNTS] + saved['lessons']
        good = (len(saved['brains']) == len(saved['lessons']) == len(saved['teacher']) == RAIDERS
                and all(len(b) == size and all(isinstance(w, (int, float)) for w in b) for b in saved['brains'])
                and all(len(c) == RAIDERS and all(isinstance(n, int) for n in c) for c in counts)
                and all(t is None or t in range(RAIDERS) for t in saved['teacher'])
                and isinstance(saved['generation'], int)
                and (saved['last'] is None or len(saved['last']) == 2 and saved['last'][0] in range(RAIDERS)))
        if not good: raise ValueError('not a saved game')
        return saved
    except FileNotFoundError: return None
    except (OSError, ValueError, KeyError, TypeError) as e:
        print('saved game not read:', e, file=sys.stderr, flush=True)
        try: os.replace(path, f'{path}.bad-{int(time.time())}')
        except OSError: pass


class Saver:
    """The game as it was when the generation started, written once a minute and when the service stops."""
    def __init__(self):
        self.lock, self.text, self.written = threading.Lock(), None, 0

    def keep(self, game):
        text = json.dumps(game.saved(), separators=(',', ':'))
        with self.lock: self.text = text
        if time.monotonic() - self.written >= SAVE_EVERY: self.write()

    def write(self):
        with self.lock:
            if not STATE_FILE or self.text is None: return
            try:
                with open(STATE_FILE + '.new', 'w') as f: f.write(self.text)
                os.replace(STATE_FILE + '.new', STATE_FILE)
            except OSError as e: print('game not saved:', e, file=sys.stderr, flush=True)
            self.text, self.written = None, time.monotonic()


SAVER = Saver()


def run():
    game = Game(load(STATE_FILE) if STATE_FILE else None)
    SAVER.keep(game)
    step = int(clock() * RATE)
    while True:
        behind = int(clock() * RATE) - step
        if not -RATE < behind < 2 * RATE: step, behind = step + behind, 0      # a hiccup, or the clock jumped: go on from now
        if behind < FRAME:
            time.sleep((FRAME - behind) / RATE)
            continue
        for _ in range(FRAME * PACE):
            if game.next(): SAVER.keep(game)
        step += FRAME
        BROADCAST.add(game, step)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 30

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != '/api/flappy': return self.reply(404, b'{"error":"not found"}')
        query = parse_qs(url.query)
        try: after, have = (int(query.get(name, ['0'])[0][:20]) for name in ('after', 'have'))
        except ValueError: after = have = 0
        body = BROADCAST.since(after, have)
        self.reply(200 if body else 503, body or b'{"error":"starting"}')

    def reply(self, code, body):
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args): pass


def play():
    """The race in its own thread. If it ever breaks, the whole service stops, and systemd starts it again."""
    try: run()
    except BaseException:
        import traceback
        traceback.print_exc()
        sys.stderr.flush()
        os._exit(1)


if __name__ == '__main__':
    def stop(*_):
        SAVER.write()
        os._exit(0)
    signal.signal(signal.SIGTERM, stop)
    threading.Thread(target=play, daemon=True).start()
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
