#!/usr/bin/env python3
"""Flappy raiders: runs the one race everybody watches, and tells the page what's happening. Python standard library only.

The game is Taylor's (p5 + ml5, 2025): birds with small neural networks that learn from the ones that last longest. Nobody is
ever out: all 23 raiders have one bird in every generation. The last one flying wins it, if it got past a pipe. The best bird keeps its
brain, everyone else gets a slightly changed copy of one of the best birds' brains. Every point makes the pipes faster, until the
next generation, so every generation ends.

It runs on raid nights only, Wednesday and Thursday 8:15 to 11:45 PM Eastern, and every Tuesday they
start over from generation 1. Tonight's wins and bests stay up until midnight, the season's until the season ends. Outside those hours the page counts down to the next race.

GET /api/flappy              the last 3 seconds, to tune in
GET /api/flappy?after=STEP   everything since that step (the page asks once a second)
                             between races: when the next one starts, and the wins and bests
PUT /api/flappy              the admin starts or stops a simulation between races, {"on": true or false}, with the site's editor key.
                             it never counts for the tables, and stops 30 minutes before a race

The brains, wins and bests are saved after every generation, so a restart during a race goes on with the next one.
"""
import datetime, hmac, json, os, random, sys, threading, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

STATE_FILE = os.environ.get('TAYNALYSIS_FLAPPY_STATE', '')
PORT = int(os.environ.get('TAYNALYSIS_FLAPPY_PORT', '8788'))
EDITOR_FILE = os.environ.get('TAYNALYSIS_EDITOR_FILE', '/etc/taynalysis/editor-key')
EASTERN = ZoneInfo('America/New_York')
RAID_DAYS = (2, 3)                         # Wednesday and Thursday
NEW_WEEK = 1                               # Tuesday: everybody forgets everything, back to generation 1
STARTS, ENDS = datetime.time(20, 15), datetime.time(23, 45)
COUNTDOWN = 30 * 60                        # seconds before a race when an admin's simulation is stopped
NO_RAID = {'2026-12-31'}                   # cancelled raid nights (the poll's list)
NEW_SEASONS = ['2027-02-17']               # the season's wins and bests start over at midnight going into these dates
clock = time.time
WIDTH, HEIGHT = 800, 325
RATE = 60                                  # steps a second
FRAME = 3                                  # a picture every 3 steps, 20 a second; the page fills in between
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

    def decide(self, a, b, c, d, e):
        if self.ready is None: self.prepare()
        total = self.bias
        for bias, wa, wb, wc, wd, we, out in self.ready:
            h = bias + a * wa + b * wb + c * wc + d * wd + e * we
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
        self.ahead = None                                         # the pipe it's flying at

    def move(self, pipe, speed):
        if self.brain.decide(self.y / HEIGHT, self.velocity / HEIGHT, pipe.top / HEIGHT, (pipe.x - self.x) / WIDTH, speed / 10):
            self.velocity -= 10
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


class Game:
    def __init__(self, saved=None, seed=None):
        self.rnd = random.Random(seed)
        saved = saved or {}
        brains = saved.get('brains') or [None] * RAIDERS
        self.generation = saved.get('generation', 1)
        self.wins = saved.get('wins') or [0] * RAIDERS
        self.best = saved.get('best') or [0] * RAIDERS            # each raider's most pipes in one generation
        self.overall = saved.get('overall') or {'wins': [0] * RAIDERS, 'best': [0] * RAIDERS}      # the same two, all season
        self.night, self.season, self.week = saved.get('night'), saved.get('season'), saved.get('week')
        self.last = saved.get('last')                             # who won the last generation
        self.pipes = [Pipe(self.rnd, WIDTH)]
        self.leader = []
        self.start([Brain(self.rnd, b) for b in brains])

    def saved(self):
        """Everything a restart needs. The brains are the ones this generation started with."""
        return {'night': self.night, 'season': self.season, 'week': self.week, 'generation': self.generation, 'wins': self.wins, 'best': self.best, 'last': self.last,
                'overall': self.overall, 'brains': [b.brain.weights for b in self.birds]}

    def start(self, brains):
        places = list(range(RAIDERS))
        self.rnd.shuffle(places)                                  # a new place in the flock every generation
        self.birds = [Bird(b, p) for b, p in zip(brains, places)]
        self.living = list(self.birds)
        self.score, self.speed, self.scrolled = 0, SPEED, 0.0
        self.changed = True

    def next(self):
        """One 60th of a second. True when a new generation starts."""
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
            b.move(p, speed)
            if p.hits(b):
                b.alive, died = False, True
                b.flown = self.scrolled + b.x                     # so a place further back is no help
        if died: self.living = [b for b in self.living if b.alive]
        if self.living: self.leader = self.living
        else:
            self.end()
            return True

    def passed(self, b):
        """One more pipe. The bests go up right away, not when the generation ends."""
        b.points += 1
        raider = self.birds.index(b)
        for best in (self.best, self.overall['best']):
            if b.points > best[raider]: best[raider], self.changed = b.points, True

    def end(self):
        # the last one flying; if the last few died in the same moment, whoever got furthest
        winner = max(self.leader, key=lambda b: b.flown)
        raider = self.birds.index(winner)
        if self.score:                                            # nobody wins when everyone crashed into the first pipe
            self.wins[raider] += 1
            self.overall['wins'][raider] += 1
        self.last = [raider, self.score] if self.score else None
        top = sorted(self.birds, key=lambda b: -b.flown)[:PARENTS]
        brains = [b.brain if b is top[0] else self.rnd.choice(top).brain.child(self.rnd) for b in self.birds]
        if self.score < 3:                                        # nobody's any good yet: some try something completely new
            others = [i for i, b in enumerate(self.birds) if b is not top[0]]
            for i in self.rnd.sample(others, FRESH): brains[i] = Brain(self.rnd)
        self.generation += 1
        self.pipes = self.pipes[-1:]
        self.start(brains)


class Broadcast:
    """The last seconds of the race, ready to send."""
    def __init__(self):
        self.lock = threading.Lock()
        self.frames = deque(maxlen=KEEP)                          # (step, state number, text)
        self.states = {}
        self.resting = None                                       # between races: when the next one starts, and the tables
        self.version = int(time.time()) * 1000                    # higher than before a restart, so open pages carry on

    def rest(self, game, starts):
        text = json.dumps({'next': starts, 'tables': {'generation': game.generation, 'wins': game.wins, 'best': game.best,
                                                      'overall': game.overall}}, separators=(',', ':'))[1:]
        with self.lock:
            if self.resting is None:
                self.frames.clear()
                self.states.clear()
                game.changed = True                               # the first picture of the next race needs its state
            self.resting = text

    def add(self, game, step, tables):
        """One picture. The wins and bests are always the real ones, also under a simulation."""
        state = None
        if game.changed:
            game.changed = False
            state = json.dumps({'generation': game.generation, 'score': game.score, 'wins': tables.wins, 'best': tables.best,
                                'overall': tables.overall, 'simulation': game is not tables, 'record': max(game.best), 'last': game.last, 'x': [b.x for b in game.birds]}, separators=(',', ':'))
        pipes = ','.join(f'{p.x:.1f},{p.top:.0f}' for p in game.pipes)
        birds = ','.join(f'{i},{b.y:.0f}' for i, b in enumerate(game.birds) if b.alive)
        jumps = ','.join(str(i) for i, b in enumerate(game.birds) if b.jumped)
        for b in game.birds: b.jumped = False
        with self.lock:
            self.resting = None
            if state:
                self.version += 1
                self.states[self.version] = state
            self.frames.append((step, self.version, f'[{step},{self.version},{game.speed:.2f},[{pipes}],[{birds}],[{jumps}]]'))
            first = self.frames[0][1]
            for v in [v for v in self.states if v < first]: del self.states[v]

    def since(self, after):
        with self.lock:
            if self.resting: return ('{"step":%d,"states":{},"frames":[],%s' % (clock() * RATE, self.resting)).encode()
            if not self.frames: return None
            newest = self.frames[-1][0]
            if not self.frames[0][0] <= after <= newest: after = newest - 3 * RATE
            frames = [f for f in self.frames if f[0] > after]
            states = {f[1] for f in frames}
            return ('{"step":%d,"states":{%s},"frames":[%s]}' % (newest, ','.join(f'"{v}":{self.states[v]}' for v in sorted(states)),
                                                                  ','.join(f[2] for f in frames))).encode()


BROADCAST = Broadcast()


def load(path):
    """The saved game, or None for a new one. A file that can't be used is kept for a look, never written over."""
    try:
        with open(path) as f: saved = json.load(f)
        size = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * 2
        overall = saved.get('overall') or {'wins': saved['wins'], 'best': saved['best']}      # games saved before there was one
        good = (len(saved['brains']) == len(saved['wins']) == len(saved['best']) == len(overall['wins']) == len(overall['best']) == RAIDERS
                and all(len(b) == size and all(isinstance(w, (int, float)) for w in b) for b in saved['brains'])
                and all(isinstance(n, int) for n in [*saved['wins'], *saved['best'], *overall['wins'], *overall['best'], saved['generation']])
                and (saved['last'] is None or len(saved['last']) == 2 and 0 <= saved['last'][0] < RAIDERS))
        if not good: raise ValueError('not a saved game')
        return saved
    except FileNotFoundError: return None
    except (OSError, ValueError, KeyError, TypeError) as e:
        print('saved game not read:', e, file=sys.stderr, flush=True)
        try: os.replace(path, f'{path}.bad-{int(time.time())}')
        except OSError: pass


def save(path, saved):
    try:
        with open(path + '.new', 'w') as f: json.dump(saved, f)
        os.replace(path + '.new', path)
    except OSError as e: print('game not saved:', e, file=sys.stderr, flush=True)


def night(date):
    """When this date's race starts and ends, or None when there isn't one."""
    if date.weekday() not in RAID_DAYS or date.isoformat() in NO_RAID: return None
    return tuple(datetime.datetime.combine(date, t, EASTERN).timestamp() for t in (STARTS, ENDS))


def schedule(now):
    """Today's date (Eastern), whether a race is on, and when the next one starts."""
    today = datetime.datetime.fromtimestamp(now, EASTERN).date()
    times = night(today)
    on = bool(times and times[0] <= now < times[1])
    for ahead in range(60):
        times = night(today + datetime.timedelta(days=ahead))
        if times and times[0] > now: return today, on, times[0]
    return today, on, None


SIMULATE = threading.Event()               # the admin wants a simulation between races


def waiting(now, starts):
    """The last half hour before a race belongs to the countdown."""
    return starts is not None and starts - now <= COUNTDOWN


def run():
    saved = load(STATE_FILE) if STATE_FILE else None
    if saved and 'night' not in saved:                            # from before there were raid nights: everything starts at 0
        save(STATE_FILE + '.before-raid-nights', saved)
        saved = None
    step, game, playing = None, None, None
    while True:
        now = clock()
        today, on, starts = schedule(now)
        week = (today - datetime.timedelta(days=(today.weekday() - NEW_WEEK) % 7)).isoformat()
        date, season = today.isoformat(), sum(d <= today.isoformat() for d in NEW_SEASONS)
        if saved is None or saved['season'] != season or saved['night'] != date:
            if game: saved = game.saved()
            fresh = {'night': date, 'season': season, 'week': week}
            if saved and saved['season'] == season: fresh['overall'] = saved['overall']
            if saved and saved.get('week') == week: fresh.update(brains=saved['brains'], generation=saved['generation'])
            game = Game(fresh)                                    # tonight's wins and bests start at 0
            saved = game.saved()
            if STATE_FILE: save(STATE_FILE, saved)
            if playing: playing.changed = True                    # the tables under a simulation just started over
        elif game is None: game = Game(saved)                     # the service started again
        if on or waiting(now, starts): SIMULATE.clear()           # a simulation makes way for the countdown

        before = playing
        if on: playing = game
        elif not SIMULATE.is_set(): playing = None
        elif playing is None or playing is before is game: playing = Game()        # the admin's: its own birds, nothing saved
        if playing is not before:
            step = None
            if before and before.night and STATE_FILE: save(STATE_FILE, game.saved())      # the race just ended
        if not playing:
            BROADCAST.rest(game, starts)
            time.sleep(.2)
            continue
        if step is None: step = int(now * RATE)
        behind = int(now * RATE) - step
        if not -RATE < behind < 2 * RATE: step, behind = step + behind, 0      # a hiccup, or the clock jumped: go on from now
        if behind < FRAME:
            time.sleep((FRAME - behind) / RATE)
            continue
        for _ in range(FRAME):
            if playing.next() and playing is game and STATE_FILE: save(STATE_FILE, game.saved())
        step += FRAME
        BROADCAST.add(playing, step, game)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 30

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != '/api/flappy': return self.reply(404, b'{"error":"not found"}')
        try: after = int(parse_qs(url.query).get('after', ['0'])[0][:20])
        except ValueError: after = 0
        body = BROADCAST.since(after)
        self.reply(200 if body else 503, body or b'{"error":"starting"}')

    def do_PUT(self):
        """The admin starts or stops a simulation between races: {"on": true or false}."""
        self.close_connection = True
        if urlsplit(self.path).path != '/api/flappy': return self.reply(404, b'{"error":"not found"}')
        try:
            with open(EDITOR_FILE, encoding='utf-8') as f: key = f.read().strip()
        except OSError: key = ''
        if not key: return self.reply(503, b'{"error":"no editor key on the server"}')
        if not hmac.compare_digest(self.headers.get('Authorization', '').encode(), f'Bearer {key}'.encode()):
            return self.reply(401, b'{"error":"bad editor key"}')
        try:
            on = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', '0')), 1000)))['on']
            if not isinstance(on, bool): raise ValueError
        except (ValueError, KeyError, TypeError): return self.reply(400, b'{"error":"on must be true or false"}')
        now = clock()
        _, racing, starts = schedule(now)
        if on and (racing or waiting(now, starts)): return self.reply(409, b'{"error":"not during a race or the half hour before one"}')
        if on: SIMULATE.set()
        else: SIMULATE.clear()
        self.reply(200, b'{"ok":true}')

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
    threading.Thread(target=play, daemon=True).start()
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
