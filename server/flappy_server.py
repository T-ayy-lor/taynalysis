#!/usr/bin/env python3
"""Flappy raiders: runs the one race everybody watches, and tells the page what's happening. Python standard library only.

The game is Taylor's (p5 + ml5, 2025): birds with small neural networks, and the ones that last longest are the likeliest parents.
A knockout is five rounds of 36 minutes: 23 raiders, then 12, 6, 4 and 2, the fewest points are out, everyone learns from scratch
again each round. It fills the raid: from 8:30 PM Eastern to a winner at 11:30 PM. The next one starts right behind it, all day long.

GET /api/flappy              the last 3 seconds, to tune in
GET /api/flappy?after=STEP   everything since that step (the page asks once a second)

Only the winners are stored. A knockout's number seeds its random numbers, so after a restart the same knockout is replayed up to
now (a few minutes at most) and goes on where it was.
"""
import json, os, random, sys, threading, time
from collections import deque
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

WINNERS_FILE = os.environ.get('TAYNALYSIS_FLAPPY_WINNERS', '')
PORT = int(os.environ.get('TAYNALYSIS_FLAPPY_PORT', '8788'))
WIDTH, HEIGHT = 800, 325
RATE = 60                                  # steps a second
ROUND = 36 * 60 * RATE                     # steps in a round
FIELD = [23, 12, 6, 4, 2, 1]               # raiders in each round, and the winner (the page's RAIDERS has the names)
ROUNDS = len(FIELD) - 1
KNOCKOUT = ROUNDS * ROUND                  # 3 hours
START = (20 * 60 + 30) * 60 * RATE         # 8:30 PM Eastern
EASTERN = ZoneInfo('America/New_York')
FRAME = 3                                  # a picture every 3 steps, 20 a second; the page fills in between
KEEP = 10 * RATE // FRAME                  # pictures kept: 10 seconds
POPULATION = 115
INPUTS, HIDDEN = 4, 16


def now_step():
    """Steps since the first knockout ever (Eastern clock time, so 8:30 PM stays 8:30 PM in summer)."""
    t = time.time()
    return int((t + datetime.fromtimestamp(t, EASTERN).utcoffset().total_seconds()) * RATE) - START


class Brain:
    """4 inputs, 16 hidden (relu), 2 outputs: flap or no flap. Same starting weights, crossover and mutation as ml5's."""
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

    def decide(self, a, b, c, d):
        if self.ready is None: self.prepare()
        total = self.bias
        for bias, wa, wb, wc, wd, out in self.ready:
            h = bias + a * wa + b * wb + c * wc + d * wd
            if h > 0: total += h * out
        return total >= 0

    def child(self, other, rnd, rate=.01):
        """Every weight from one parent or the other, and now and then one changes a little."""
        r = rnd.random
        weights = [x if r() < .5 else y for x, y in zip(self.weights, other.weights)]
        for i in range(len(weights)):
            if r() < rate: weights[i] = min(max(weights[i] + rnd.gauss(0, 1), -1), 1)
        return Brain(rnd, weights)


class Bird:
    X = 100

    def __init__(self, brain, team):
        self.brain, self.team = brain, team
        self.y, self.velocity = HEIGHT / 2, 0.0
        self.fitness, self.alive = 0, True

    def move(self, pipe):
        if self.brain.decide(self.y / HEIGHT, self.velocity / HEIGHT, pipe.top / HEIGHT, (pipe.x - self.X) / WIDTH):
            self.velocity -= 10
        self.velocity += .5                                       # gravity
        self.y += self.velocity
        self.velocity *= .95
        if self.y > HEIGHT: self.y, self.velocity = HEIGHT, 0.0   # the floor
        self.fitness += 1


class Pipe:
    WIDE, GAP = 20, 100

    def __init__(self, rnd):
        self.x, self.top, self.scored = WIDTH, rnd.random() * (HEIGHT - self.GAP), False


class Knockout:
    def __init__(self, number, winners=None):
        self.winners = winners                                    # who won the ones before, for the page
        self.number, self.step, self.round = number, 0, 0
        self.field = list(range(FIELD[0]))
        self.out_in, self.gone = [0] * FIELD[0], []               # the round each raider went out in; those out, best first
        self.changed = True
        self.start_round()

    def start_round(self):
        self.rnd = random.Random(self.number * ROUNDS + self.round)
        # the raiders still in share the birds evenly
        self.birds = [Bird(Brain(self.rnd), self.field[i % len(self.field)]) for i in range(POPULATION)]
        self.living = list(self.birds)
        self.pipes = [Pipe(self.rnd)]
        self.generation = self.score = 0
        self.points, self.flown = [0] * FIELD[0], [0] * FIELD[0]
        self.changed = True

    @property
    def over(self): return self.round == ROUNDS

    def ranking(self):
        """Most points first; a tie goes to the raider whose birds flew longer."""
        return sorted(self.field, key=lambda i: (-self.points[i], -self.flown[i], i))

    def next(self):
        """One 60th of a second."""
        self.step += 1
        if self.over: return
        for p in self.pipes: p.x -= 2
        if self.pipes[0].x < -Pipe.WIDE: self.pipes.pop(0)
        for p in self.pipes:
            if not p.scored and p.x + Pipe.WIDE < 64:             # a point for every bird that got past
                p.scored, self.changed = True, True
                self.score += 1
                for b in self.living: self.points[b.team] += 1
        ahead = next(p for p in self.pipes if p.x + Pipe.WIDE > Bird.X)
        inside = ahead.x < Bird.X
        died = False
        for b in self.living:
            b.move(ahead)
            self.flown[b.team] += 1
            if inside and not ahead.top <= b.y <= ahead.top + Pipe.GAP: b.alive, died = False, True
        if died: self.living = [b for b in self.living if b.alive]
        if self.step % 100 == 0: self.pipes.append(Pipe(self.rnd))
        if not self.living: self.next_generation()
        if self.step == (self.round + 1) * ROUND: self.cut()

    def next_generation(self):
        weights = [b.fitness for b in self.birds]
        # every raider still in keeps at least a fifth of an even share, bred from their own birds, so nobody runs out
        least, first = max(1, POPULATION // len(self.field) // 5), []
        for team in self.field:
            own = [b for b in self.birds if b.team == team]
            first += self.rnd.choices(own, [b.fitness for b in own], k=least)
        first += self.rnd.choices(self.birds, weights, k=POPULATION - len(first))
        self.rnd.shuffle(first)
        second = self.rnd.choices(self.birds, weights, k=POPULATION)
        # a child has the first parent's raider
        self.birds = [Bird(a.brain.child(b.brain, self.rnd), a.team) for a, b in zip(first, second)]
        self.living = list(self.birds)
        self.pipes = self.pipes[-1:]
        self.generation += 1
        self.score = 0
        self.changed = True

    def cut(self):
        ranking = self.ranking()
        self.round += 1
        self.field, losers = ranking[:FIELD[self.round]], ranking[FIELD[self.round]:]
        for i in losers: self.out_in[i] = self.round
        self.gone = losers + self.gone
        if self.over: self.birds, self.living, self.pipes, self.changed = [], [], [], True
        else: self.start_round()


class Broadcast:
    """The last seconds of the race, ready to send."""
    def __init__(self):
        self.lock = threading.Lock()
        self.frames = deque(maxlen=KEEP)                          # (step, state number, text)
        self.states = {}
        self.version = 0

    def add(self, game, step):
        state = None
        if game.changed:
            game.changed = False
            # before the first point the order is the last round's, so the rows don't jump around
            order = game.ranking() if any(game.points[i] for i in game.field) else game.field
            state = json.dumps({'round': game.round, 'generation': game.generation, 'score': game.score, 'points': game.points,
                                'order': order + game.gone, 'outIn': game.out_in, 'born': [b.team for b in game.birds], 'winners': game.winners}, separators=(',', ':'))
        pipes = ','.join(f'{p.x},{p.top:.0f}' for p in game.pipes)
        birds = ','.join(f'{i},{b.y:.0f}' for i, b in enumerate(game.birds) if b.alive)
        with self.lock:
            if state:
                self.version += 1
                self.states[self.version] = state
            self.frames.append((step, self.version, f'[{step},{self.version},[{pipes}],[{birds}]]'))
            first = self.frames[0][1]
            for v in [v for v in self.states if v < first]: del self.states[v]

    def since(self, after):
        with self.lock:
            if not self.frames: return None
            newest = self.frames[-1][0]
            if not self.frames[0][0] <= after <= newest: after = newest - 3 * RATE
            frames = [f for f in self.frames if f[0] > after]
            states = {f[1] for f in frames}
            return ('{"step":%d,"states":{%s},"frames":[%s]}' % (newest, ','.join(f'"{v}":{self.states[v]}' for v in sorted(states)),
                                                                  ','.join(f[2] for f in frames))).encode()


BROADCAST = Broadcast()


class Winners:
    """Every knockout's winner: [knockout, raider, when (UTC seconds)], oldest first."""
    def __init__(self, path):
        self.path, self.list = path, []
        try:
            with open(path) as f: self.list = [[int(k), int(w), int(t)] for k, w, t in json.load(f)['winners'] if 0 <= w < FIELD[0]]
        except FileNotFoundError: pass
        except (OSError, ValueError, KeyError, TypeError) as e:
            print('winners not read:', e, file=sys.stderr, flush=True)
            try: os.replace(path, f'{path}.bad-{int(time.time())}')   # kept for a look, never written over
            except OSError: pass

    def add(self, knockout, raider):
        if any(w[0] == knockout for w in self.list): return
        self.list.append([knockout, raider, int(time.time())])
        if not self.path: return
        try:
            with open(self.path + '.new', 'w') as f: json.dump({'winners': self.list}, f)
            os.replace(self.path + '.new', self.path)
        except OSError as e: print('winner not saved:', e, file=sys.stderr, flush=True)

    def summary(self):
        wins = [0] * FIELD[0]
        for _, w, _ in self.list: wins[w] += 1
        return {'wins': wins, 'last': self.list[-1] if self.list else None}


def run():
    game, winners = None, Winners(WINNERS_FILE)
    while True:
        now = now_step()
        if game and game.over:
            winners.add(game.number, game.field[0])
            game = Knockout(game.number + 1, winners.summary())      # no break: the next one starts right away
        # the start, or the clock jumped
        if game is None or not -10 * RATE < now - game.number * KNOCKOUT - game.step < KNOCKOUT + ROUND:
            game = Knockout(now // KNOCKOUT, winners.summary())
        behind = now - game.number * KNOCKOUT - game.step
        if behind < FRAME:
            time.sleep((FRAME - behind) / RATE)
            continue
        # one picture's worth; far behind only after a start or a hiccup, and then nothing is shown until it's live again
        for _ in range(FRAME): game.next()
        if behind < 2 * RATE: BROADCAST.add(game, game.number * KNOCKOUT + game.step)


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
