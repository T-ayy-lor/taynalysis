#!/usr/bin/env python3
"""
Taynalysis upload service. Caddy forwards https://taynalysis.com/api/* here; everything else Caddy serves
straight from the site folder.

  PUT /api/files/<path>   save one site file (needs the upload token)     -> {"ok": true, "path": ..., "bytes": n}
  PUT /api/groups/<team>/<tier>/<boss>/<set>   save group picks made on a boss page (needs the editor key, which can do
                          nothing else): body {"groups": {"Player": value, ...}, "diffs": [16] (optional)}. Coiled Altar's
                          "spots" set holds assigned drop spots instead: {"cv:1": [x, y], ...}. Adds a change stamped with the server's
                          clock: pulls before it keep their groups. Writes data/<team>/<tier>/<boss>/groups-<set>.json
                          -> {"ok": true, "changes": [...]}
  PUT /api/flags/<team>/<tier>/<boss>   flag a pull with a data error (editor key): body {"pull": "<log name>#<pull n>",
                          "flagged": true | false, "note": "..."}. Flagged pulls are hidden from the boss page for
                          everyone without the editor key. Writes data/<team>/<tier>/<boss>/groups-flags.json
                          -> {"ok": true, "flags": {pull: {"at": time, "note": ...}}}
  PUT /api/talebound      save one Talebound map marker (talebound/, editor key): body {"key": "<tale>/<marker>", "pins":
                          [{"x": map tile, "y": map tile, "r": radius, "note": text, "path": [[x, y], ...] = the route
                          it walks on from there, "loop": true, "both": true (all but x and y optional)}, ...] or null to
                          remove it}. Writes data/talebound/pins.json -> {"ok": true, "pins": {...}}
  PUT /api/poll/vote      the 3rd raid night availability poll (poll.html): one raider's answers, no key (the page has no
                          sign-in, by design): body {"name": roster name, "d": {"2026-12-29": 1 = can | 0 = can't, ...}}
                          (POLL_DATES only; a day left out = not answered), "tag": the browser's random ID (optional; goes in
                          the log only, never in votes.json or a reply). Saves data/poll/votes.json and adds
                          a snapshot line (when, who, before, after, tag) to data/poll/.votes-log.jsonl (dot file: never served)
                          -> {"ok": true, "votes": {...}}
  PUT /api/poll/open      the home page's on / off switch for the poll button (editor key): body {"open": true | false}
                          -> data/poll/settings.json
  PUT /api/cowboy/score   the Cowboy game's leaderboard (taynalysis.com/cowboy/): a player's score, no key (the game has
                          no sign-in, by design): body {"name": 1-12 letters, digits, spaces or . _ -, "score": a whole number, 0
                          or more, with no upper limit (Taylor 2026-12-20: "i want it to be infinite")}.
                          Each name (any capitals) keeps only its best score. Saves data/cowboy/leaderboard.json
                          -> {"ok": true, "scores": [{"name", "score", "at"}, ...]} (best first)
  GET /api/cowboy/leaderboard   the same list                              -> {"ok": true, "scores": [...]}
  GET /api/check          confirm an upload token works                    -> {"ok": true}
  GET /api/editor-check   confirm an editor (admin) key works              -> {"ok": true}
  GET /api/health         is the service running (no token needed)         -> {"ok": true}

Poll history (run on the server):
  sudo -u taynalysis python3 /opt/taynalysis/upload_server.py --history [name]   every saved change, numbered
  sudo -u taynalysis python3 /opt/taynalysis/upload_server.py --revert <number>  put that raider back to how they were
                                                                                 just before change <number>

Cowboy leaderboard (run on the server):
  sudo -u taynalysis python3 /opt/taynalysis/upload_server.py --cowboy-remove "<name>"   take a name off the board

Settings come from environment variables (set in the systemd unit):
  TAYNALYSIS_SITE        site folder Caddy serves                 (default /srv/taynalysis/site)
  TAYNALYSIS_TOKEN_FILE  file holding the upload token             (default /etc/taynalysis/upload-token)
  TAYNALYSIS_EDITOR_FILE file holding the editor key (groups only) (default /etc/taynalysis/editor-key)
  TAYNALYSIS_PORT        local port Caddy forwards to              (default 8787)
"""
import datetime, hmac, json, os, re, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

SITE = os.path.realpath(os.environ.get('TAYNALYSIS_SITE', '/srv/taynalysis/site'))
TOKEN_FILE = os.environ.get('TAYNALYSIS_TOKEN_FILE', '/etc/taynalysis/upload-token')
PORT = int(os.environ.get('TAYNALYSIS_PORT', '8787'))
MAX_BYTES = 25 * 1024 * 1024
ALLOWED = {'.html', '.json', '.txt', '.css', '.js', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2',
           '.wasm', '.pck'}   # .wasm / .pck: the Cowboy game's web build (taynalysis.com/cowboy/)
SEGMENT = re.compile(r'^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$')     # no leading dot, no slashes, no spaces
EDITOR_FILE = os.environ.get('TAYNALYSIS_EDITOR_FILE', '/etc/taynalysis/editor-key')
# boss page -> group sets it has -> what a player's value may be
KICK_SPOT = re.compile(r'^(ml|fm|mr|rl|rr|backup)[1-9]$')        # kick order: quadrant + place in it (melee left 1st = ml1)
SPOT_KEY = re.compile(r'^(s[0-9]{1,2}:)?(cv|vm):[^<>"&]{1,24}$')   # an assigned spot: [orb set:] kind (cv / vm) + label (s2:cv:1)
is_coord = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) < 100000
# each check gets (key, value); keys are player names except for spots
GROUP_SETS = {'twin-fangs': {'feast': lambda k, v: isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 3,
                             'kicks': lambda k, v: isinstance(v, str) and bool(KICK_SPOT.match(v))},
              # Coiled Altar: where Coalesced Venom (cv) / Virulent Mutation (vm) carriers drop them: {"cv:1": [world x, world y]}
              'coiled-altar': {'spots': lambda k, v: bool(SPOT_KEY.match(k)) and isinstance(v, list) and len(v) == 2 and all(is_coord(x) for x in v),
                               # who may pick up which globules: {"Player": "green" | "purple" | "both"}
                               'pickers': lambda k, v: v in ('green', 'purple', 'both'),
                               # Guillotine soak groups: {"11": [names], "12", "31", "32", "33"} (P1 soak 1-2, P3 soak 1-3)
                               'soaks': lambda k, v: k in ('11', '12', '31', '32', '33') and isinstance(v, list) and len(v) <= 15 and
                                        all(isinstance(n, str) and 0 < len(n) <= 40 and not any(ch in n for ch in '<>"&') for n in v)}}
GROUP_MAX = {'spots': 300}   # most entries in one save (default 40)
# sets any boss page may save: 'cal' = an admin's nudge of where the combat-log positions sit on the room image
# {"dx": map px, "dy": map px, "rot": degrees, "zoom": factor}
ANY_SETS = {'cal': lambda k, v: k in ('dx', 'dy', 'rot', 'zoom') and is_coord(v) and (k != 'zoom' or 0.2 <= v <= 5) and abs(v) <= 600}
SLUG = re.compile(r'^[a-z0-9][a-z0-9-]{0,39}$')
GROUP_LOCK = threading.Lock()
# ---- end of season availability poll ----
POLL_ROSTER = ('Integralgrip', 'Phurry', 'Roychi', 'Skwup', 'Snakespeare', 'Zynzii', 'Cydk', 'Jeckw', 'Sueldh', 'Tayluor',
               'Waynegry', 'Whispersix', 'Agilitÿ', 'Aktapewpew', 'Bowbot', 'Calexanich', 'Daragnos', 'Kiirelan',
               'Monostereo', 'Neineimuu', 'Progenesis', 'Spellrift', 'Yuña')    # fixed: same list as poll.js ROSTER
# every day asked: Tue / Fri / Sat / Sun / Mon of the raid weeks Dec 29 - Feb 15 (Wednesday / Thursday are the raid nights); same as poll.js
POLL_DATES = {d.isoformat(): d.strftime('%a %b ') + str(d.day) for d in (datetime.date(2026, 12, 29) + datetime.timedelta(n) for n in range(49))
              if d.weekday() not in (2, 3)}
POLL_RATE = (240, 600)                                 # at most 240 saves per 10 minutes from one address (35 days, one save a tap)
POLL_HITS = {}
POLL_TAG = re.compile(r'[0-9a-f]{16}')                   # a browser's random ID, made by poll.js

def poll_record(body):
    """A raider's saved answers from the request body, or None if anything in it isn't allowed. d: {date: 1 can / 0 can't},
    only the days answered."""
    d = body.get('d')
    if not isinstance(d, dict) or set(d) - set(POLL_DATES): return None
    if not all(type(v) is int and v in (0, 1) for v in d.values()): return None
    return {'d': {k: d[k] for k in sorted(d)}}

def poll_paths():
    folder = os.path.join(SITE, 'data', 'poll')
    return folder, os.path.join(folder, 'votes.json'), os.path.join(folder, '.votes-log.jsonl')

def poll_load():
    try:
        with open(poll_paths()[1], encoding='utf-8') as f:
            return json.load(f).get('votes', {})
    except (OSError, ValueError):
        return {}

def poll_save(votes, name, before, after, note=None, tag=None):
    """Write votes.json and add the snapshot line (call with GROUP_LOCK held)."""
    folder, dest, log = poll_paths()
    now = int(time.time())
    write_atomic(dest, json.dumps({'at': now, 'votes': votes}, ensure_ascii=False, separators=(',', ':')).encode())
    line = {'at': now, 'name': name, 'before': before, 'after': after}
    if note: line['note'] = note
    if tag: line['tag'] = tag
    with open(log, 'a', encoding='utf-8') as f:
        f.write(json.dumps(line, ensure_ascii=False) + '\n')

# ---- Cowboy game leaderboard (taynalysis.com/cowboy/) ----
COWBOY_NAME = re.compile(r'^[A-Za-z0-9 ._-]{1,12}$')   # the game's pixel font has these characters
COWBOY_BODY = 65536                                     # a score request's biggest size: room for a score about 65,000 digits long
# Scores have no upper limit (Taylor 2026-12-20: keep the score cheese; "i want it to be infinite"). Python's whole numbers
# have no size limit, but by default it refuses to read or write one over 4,300 digits: turn that off.
if hasattr(sys, 'set_int_max_str_digits'): sys.set_int_max_str_digits(0)
COWBOY_KEEP = 200                                       # most names kept on the board
COWBOY_RATE = (60, 600)                                 # at most 60 scores per 10 minutes from one address
COWBOY_HITS = {}

def cowboy_path():
    return os.path.join(SITE, 'data', 'cowboy', 'leaderboard.json')

def cowboy_load():
    try:
        with open(cowboy_path(), encoding='utf-8') as f:
            return json.load(f).get('scores', [])
    except (OSError, ValueError):
        return []

def cowboy_save(scores):
    """Sort best first (ties: whoever got there first), keep the top COWBOY_KEEP, write the file (GROUP_LOCK held)."""
    scores.sort(key=lambda s: (-s['score'], s['at']))
    del scores[COWBOY_KEEP:]
    write_atomic(cowboy_path(), json.dumps({'at': int(time.time()), 'scores': scores}, separators=(',', ':')).encode())

# ---- Talebound map markers (taynalysis.com/talebound/) ----
TALE_KEY = re.compile(r'^(darkhaven|greenthistle|greywake|grove|quillgrave)/[a-z0-9]{1,16}$')

def tale_pins(pins):
    """A marker's pins from the request body, or None if anything in them isn't allowed."""
    if not (isinstance(pins, list) and 1 <= len(pins) <= 60): return None
    num = lambda v, lo, hi: isinstance(v, (int, float)) and not isinstance(v, bool) and lo <= v <= hi
    out = []
    for p in pins:
        if not isinstance(p, dict) or set(p) - {'x', 'y', 'r', 'note', 'path', 'loop', 'both'} or not num(p.get('x'), 0, 64) or not num(p.get('y'), 0, 64): return None
        if 'r' in p and not num(p['r'], 0.0001, 1): return None
        if 'note' in p and not (isinstance(p['note'], str) and 0 < len(p['note']) <= 120 and not any(ch in p['note'] for ch in '<>')): return None
        if 'path' in p and not (isinstance(p['path'], list) and 1 <= len(p['path']) <= 80 and
                                all(isinstance(c, list) and len(c) == 2 and num(c[0], 0, 64) and num(c[1], 0, 64) for c in p['path'])): return None
        if any(k in p and (p[k] is not True or 'path' not in p) for k in ('loop', 'both')): return None
        out.append({k: p[k] for k in ('x', 'y', 'r', 'note', 'path', 'loop', 'both') if k in p})
    return out

PULL_KEY = re.compile(r'^[A-Za-z0-9_.-]{1,80}#[0-9]{1,4}$')        # a pull: its log's name and its number in that log


def load_token():
    with open(TOKEN_FILE, encoding='utf-8') as f:
        tok = f.read().strip()
    if len(tok) < 32:
        sys.exit(f'Upload token in {TOKEN_FILE} is missing or too short.')
    return tok

TOKEN = load_token()


def load_editor_key():
    """The editor key only saves group picks. Without the file, group saving is off (everything else still works)."""
    try:
        with open(EDITOR_FILE, encoding='utf-8') as f:
            key = f.read().strip()
    except OSError:
        return None
    return key if len(key) >= 16 else None

EDITOR_KEY = load_editor_key()


def write_atomic(dest, data):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(dest), prefix='.up-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, dest)          # readers see the old file or the new one, never half of one
    except Exception:
        if os.path.exists(tmp): os.unlink(tmp)
        raise


def safe_path(raw):
    """Site-relative path from the URL -> absolute path inside SITE, or None if it isn't allowed."""
    rel = unquote(raw).strip('/')
    parts = rel.split('/')
    if not rel or len(parts) > 6 or not all(SEGMENT.match(p) for p in parts):
        return None
    if os.path.splitext(parts[-1])[1].lower() not in ALLOWED:
        return None
    full = os.path.realpath(os.path.join(SITE, *parts))
    return full if full.startswith(SITE + os.sep) else None


class Handler(BaseHTTPRequestHandler):
    server_version = 'taynalysis-upload/1'

    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def authorized(self, key=None):
        key = TOKEN if key is None else key
        got = self.headers.get('Authorization', '')
        return got.startswith('Bearer ') and hmac.compare_digest(got[7:].strip(), key)

    def read_body(self, limit):
        """The request body, or None after replying with the error."""
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            self.reply(411, {'ok': False, 'error': 'Content-Length required'}); return None
        if n < 0 or n > limit:
            self.reply(413, {'ok': False, 'error': f'body over {limit} bytes'}); return None
        data = self.rfile.read(n)
        if len(data) != n:
            self.reply(400, {'ok': False, 'error': 'upload cut short'}); return None
        return data

    def put_groups(self, path):
        parts = path[len('/api/groups/'):].strip('/').split('/')
        valid = GROUP_SETS.get(parts[2], {}).get(parts[3]) or ANY_SETS.get(parts[3]) if len(parts) == 4 else None
        if len(parts) != 4 or not all(SLUG.match(x) for x in parts) or not valid:
            return self.reply(400, {'ok': False, 'error': 'path not allowed'})
        if not EDITOR_KEY:
            return self.reply(503, {'ok': False, 'error': 'group saving is off (no editor key on the server)'})
        if not self.authorized(EDITOR_KEY):
            return self.reply(401, {'ok': False, 'error': 'bad editor key'})
        data = self.read_body(65536)
        if data is None:
            return
        try:
            body = json.loads(data)
            groups, mode = body['groups'], body.get('from', 'now')   # only "now": nothing may rewrite earlier pulls' groups
            diffs = body.get('diffs')                                  # optional: the difficulties this change is for
            ok = (mode == 'now' and isinstance(groups, dict) and len(groups) <= GROUP_MAX.get(parts[3], 40) and
                  all(isinstance(k, str) and 0 < len(k) <= 40 and not any(ch in k for ch in '<>"&') and valid(k, v)
                      for k, v in groups.items()) and
                  (diffs is None or (isinstance(diffs, list) and 0 < len(diffs) <= 4 and
                                     all(d in (14, 15, 16, 17) and not isinstance(d, bool) for d in diffs))))
        except (ValueError, KeyError, TypeError):
            ok = False
        if not ok:
            return self.reply(400, {'ok': False, 'error': 'groups must be {"Player": value}'})
        dest = os.path.realpath(os.path.join(SITE, 'data', *parts[:3], f'groups-{parts[3]}.json'))
        if not dest.startswith(SITE + os.sep):
            return self.reply(400, {'ok': False, 'error': 'path not allowed'})
        with GROUP_LOCK:
            changes = []
            if os.path.exists(dest):
                try:
                    with open(dest, encoding='utf-8') as f:
                        changes = json.load(f).get('changes', [])
                except (OSError, ValueError):
                    changes = []
            change = {'at': int(time.time()), 'groups': dict(sorted(groups.items()))}
            if diffs: change['diffs'] = sorted(set(diffs))
            changes.append(change)
            changes = sorted(changes, key=lambda c: c.get('at', 0))[-500:]
            write_atomic(dest, json.dumps({'changes': changes}, ensure_ascii=False, indent=1).encode())
        self.reply(200, {'ok': True, 'changes': changes})

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/health':
            return self.reply(200, {'ok': True})
        if path == '/api/cowboy/leaderboard':
            return self.reply(200, {'ok': True, 'scores': cowboy_load()})
        if path == '/api/editor-check':
            return self.reply(200, {'ok': True}) if EDITOR_KEY and self.authorized(EDITOR_KEY) else self.reply(401, {'ok': False, 'error': 'bad editor key'})
        if path == '/api/check':
            return self.reply(200, {'ok': True}) if self.authorized() else self.reply(401, {'ok': False, 'error': 'bad token'})
        self.reply(404, {'ok': False, 'error': 'not found'})

    def put_flag(self, path):
        parts = path[len('/api/flags/'):].strip('/').split('/')
        if len(parts) != 3 or not all(SLUG.match(x) for x in parts):
            return self.reply(400, {'ok': False, 'error': 'path not allowed'})
        folder = os.path.realpath(os.path.join(SITE, 'data', *parts))
        if not folder.startswith(SITE + os.sep) or not os.path.isdir(folder):      # only a boss folder that already has data
            return self.reply(404, {'ok': False, 'error': 'no such boss folder'})
        if not EDITOR_KEY:
            return self.reply(503, {'ok': False, 'error': 'flagging is off (no editor key on the server)'})
        if not self.authorized(EDITOR_KEY):
            return self.reply(401, {'ok': False, 'error': 'bad editor key'})
        data = self.read_body(4096)
        if data is None:
            return
        try:
            body = json.loads(data)
            pull, on, note = body['pull'], body['flagged'], body.get('note', '')
            ok = (isinstance(pull, str) and bool(PULL_KEY.match(pull)) and isinstance(on, bool) and isinstance(note, str)
                  and len(note) <= 300 and not any(ch in note for ch in '<>'))
        except (ValueError, KeyError, TypeError):
            ok = False
        if not ok:
            return self.reply(400, {'ok': False, 'error': 'body must be {"pull": "<log>#<n>", "flagged": true|false, "note": "..."}'})
        dest = os.path.join(folder, 'groups-flags.json')
        with GROUP_LOCK:
            flags = {}
            if os.path.exists(dest):
                try:
                    with open(dest, encoding='utf-8') as f:
                        flags = json.load(f).get('flags', {})
                except (OSError, ValueError):
                    flags = {}
            if on:
                flags[pull] = {'at': int(time.time()), 'note': note}
            else:
                flags.pop(pull, None)
            write_atomic(dest, json.dumps({'flags': flags}, ensure_ascii=False, indent=1).encode())
        self.reply(200, {'ok': True, 'flags': flags})

    def put_talebound(self):
        if not EDITOR_KEY:
            return self.reply(503, {'ok': False, 'error': 'saving is off (no editor key on the server)'})
        if not self.authorized(EDITOR_KEY):
            return self.reply(401, {'ok': False, 'error': 'bad editor key'})
        data = self.read_body(131072)
        if data is None:
            return
        try:
            body = json.loads(data)
            key, pins = body['key'], body['pins']
            ok = isinstance(key, str) and bool(TALE_KEY.fullmatch(key))
            if ok and pins is not None:
                pins = tale_pins(pins)
                ok = pins is not None
        except (ValueError, KeyError, TypeError):
            ok = False
        if not ok:
            return self.reply(400, {'ok': False, 'error': 'not a valid marker'})
        dest = os.path.join(SITE, 'data', 'talebound', 'pins.json')
        with GROUP_LOCK:
            saved = {}
            if os.path.exists(dest):      # a file that can't be read is an error, never a reason to start over empty
                try:
                    with open(dest, encoding='utf-8') as f:
                        saved = json.load(f)['pins']
                except (OSError, ValueError, KeyError):
                    return self.reply(500, {'ok': False, 'error': 'the saved pins could not be read; nothing was changed'})
            if pins is None: saved.pop(key, None)
            else: saved[key] = pins
            write_atomic(dest, json.dumps({'at': int(time.time()), 'pins': dict(sorted(saved.items()))}, ensure_ascii=False, indent=1).encode())
        self.reply(200, {'ok': True, 'pins': saved})

    def put_poll_open(self):
        """The home page's switch for the poll button (admin): body {"open": true | false} -> data/poll/settings.json"""
        if not EDITOR_KEY:
            return self.reply(503, {'ok': False, 'error': 'saving is off (no editor key on the server)'})
        if not self.authorized(EDITOR_KEY):
            return self.reply(401, {'ok': False, 'error': 'bad editor key'})
        data = self.read_body(1024)
        if data is None:
            return
        try:
            on = json.loads(data)['open']
        except (ValueError, KeyError, TypeError):
            on = None
        if not isinstance(on, bool):
            return self.reply(400, {'ok': False, 'error': 'open must be true or false'})
        with GROUP_LOCK:
            write_atomic(os.path.join(poll_paths()[0], 'settings.json'), json.dumps({'at': int(time.time()), 'open': on}).encode())
        self.reply(200, {'ok': True, 'open': on})

    def put_vote(self):
        ip = (self.headers.get('X-Forwarded-For') or self.client_address[0]).split(',')[0].strip()
        now = time.time()
        with GROUP_LOCK:
            hits = [t for t in POLL_HITS.get(ip, []) if now - t < POLL_RATE[1]]
            if len(hits) >= POLL_RATE[0]:
                POLL_HITS[ip] = hits
                return self.reply(429, {'ok': False, 'error': 'too many saves, wait a few minutes'})
            POLL_HITS[ip] = hits + [now]
            if len(POLL_HITS) > 5000: POLL_HITS.clear()
        data = self.read_body(16384)
        if data is None:
            return
        try:
            body = json.loads(data)
            name = body.get('name')
            rec = poll_record(body) if name in POLL_ROSTER else None
            tag = body.get('tag')
            if not (isinstance(tag, str) and POLL_TAG.fullmatch(tag)): tag = None      # a missing or odd tag never blocks a vote
        except (ValueError, TypeError, AttributeError):
            rec = None
        if not rec:
            return self.reply(400, {'ok': False, 'error': 'not a valid vote'})
        with GROUP_LOCK:
            votes = poll_load()
            before = votes.get(name)
            if before and before.get('d') == rec['d']:
                return self.reply(200, {'ok': True, 'votes': votes})    # nothing changed: no snapshot
            rec['at'] = int(now)
            votes[name] = rec
            poll_save(votes, name, before, rec, tag=tag)
        self.reply(200, {'ok': True, 'votes': votes})

    def put_cowboy_score(self):
        ip = (self.headers.get('X-Forwarded-For') or self.client_address[0]).split(',')[0].strip()
        now = time.time()
        with GROUP_LOCK:
            hits = [t for t in COWBOY_HITS.get(ip, []) if now - t < COWBOY_RATE[1]]
            if len(hits) >= COWBOY_RATE[0]:
                COWBOY_HITS[ip] = hits
                return self.reply(429, {'ok': False, 'error': 'too many scores, wait a few minutes'})
            COWBOY_HITS[ip] = hits + [now]
            if len(COWBOY_HITS) > 5000: COWBOY_HITS.clear()
        data = self.read_body(COWBOY_BODY)
        if data is None:
            return
        try:
            body = json.loads(data)
            name = ' '.join(str(body.get('name', '')).split())     # no spaces at the ends, none doubled
            score = body.get('score')
            ok = (COWBOY_NAME.match(name) and isinstance(score, int) and not isinstance(score, bool)
                  and score >= 0)
        except (ValueError, TypeError, AttributeError):
            ok = False
        if not ok:
            return self.reply(400, {'ok': False, 'error': 'not a valid score'})
        with GROUP_LOCK:
            scores = cowboy_load()
            old = next((s for s in scores if s['name'].lower() == name.lower()), None)
            if old is None:
                scores.append({'name': name, 'score': score, 'at': int(now)})
                cowboy_save(scores)
            elif score > old['score']:
                old.update(name=name, score=score, at=int(now))
                cowboy_save(scores)
        self.reply(200, {'ok': True, 'scores': scores})

    def do_PUT(self):
        path = urlsplit(self.path).path
        if path == '/api/cowboy/score':
            return self.put_cowboy_score()
        if path == '/api/talebound':
            return self.put_talebound()
        if path == '/api/poll/vote':
            return self.put_vote()
        if path == '/api/poll/open':
            return self.put_poll_open()
        if path.startswith('/api/groups/'):
            return self.put_groups(path)
        if path.startswith('/api/flags/'):
            return self.put_flag(path)
        if not path.startswith('/api/files/'):
            return self.reply(404, {'ok': False, 'error': 'not found'})
        if not self.authorized():
            return self.reply(401, {'ok': False, 'error': 'bad token'})
        dest = safe_path(path[len('/api/files/'):])
        if not dest:
            return self.reply(400, {'ok': False, 'error': 'path not allowed'})
        data = self.read_body(MAX_BYTES)
        if data is None:
            return
        write_atomic(dest, data)
        self.reply(200, {'ok': True, 'path': os.path.relpath(dest, SITE), 'bytes': len(data)})

    def log_message(self, fmt, *args):
        sys.stderr.write('%s %s\n' % (self.command, fmt % args))


def poll_cli(args):
    """--history [name] / --revert <n>: look through and undo poll changes on the server."""
    log = poll_paths()[2]
    try:
        lines = [json.loads(x) for x in open(log, encoding='utf-8') if x.strip()]
    except OSError:
        lines = []
    def show(r):
        if not r: return 'nothing'
        if 'd' in r:
            return f"{len(r['d'])} of {len(POLL_DATES)} days answered" + (f", can make {sum(r['d'].values())}" if r['d'] else '')
        if 'r' not in r: return json.dumps(r)              # saved by the first version of the poll (times, not ranks)
        return f"Dec 30th {r['d30'] or 'not answered'} | " + ', '.join(f"{k} {'-' if v is None else 'no' if v == 0 else v}" for k, v in r['r'].items())
    word = {1: 'can', 0: "can't", None: '-'}
    def changes(x):                                        # the days this save changed: "Fri Jan 1: can -> can't"
        a, b = ((x[k] or {}).get('d', {}) for k in ('before', 'after'))
        return [f"{POLL_DATES.get(k, k)}: {word.get(a.get(k))} -> {word.get(b.get(k))}" for k in sorted(set(a) | set(b)) if a.get(k) != b.get(k)]
    if args[0] == '--history':
        names = {}                                         # browser tag -> the raiders it has voted as, in order
        for x in lines:
            if x.get('tag') and x['name'] not in names.setdefault(x['tag'], []): names[x['tag']].append(x['name'])
        def browser(x):
            if not x.get('tag'): return ''
            also = [n for n in names[x['tag']] if n != x['name']]
            return f"  browser {x['tag'][:6]}" + (f"  << also voted as {', '.join(also)}" if also else '')
        for i, x in enumerate(lines, 1):
            if len(args) > 1 and x['name'] != args[1]: continue
            print(f"{i:5}  {time.strftime('%Y-%m-%d %H:%M:%S', time.gmtime(x['at']))} UTC  {x['name']}{'  (' + x['note'] + ')' if x.get('note') else ''}{browser(x)}")
            print(f"       before: {show(x['before'])}")
            print(f"       after:  {show(x['after'])}")
            ch = changes(x)
            for k in range(0, len(ch), 5): print(f"       {'changed:' if not k else '        '} " + ', '.join(ch[k:k + 5]))
        if not lines: print('No poll changes yet.')
        return
    if args[0] == '--revert' and len(args) == 2 and args[1].isdigit() and 1 <= int(args[1]) <= len(lines):
        x = lines[int(args[1]) - 1]
        with GROUP_LOCK:
            votes = poll_load()
            now_rec = votes.get(x['name'])
            if x['before']: votes[x['name']] = x['before']
            else: votes.pop(x['name'], None)
            poll_save(votes, x['name'], now_rec, x['before'], f"reverted change {args[1]}")
        print(f"{x['name']} is back to: {show(x['before'])}")
        return
    sys.exit('Use --history [name] or --revert <number> (a number from --history).')


def cowboy_cli(args):
    """--cowboy-remove <name>: take a name off the Cowboy leaderboard (any capitals)."""
    if len(args) != 2:
        sys.exit('Use --cowboy-remove "<name>"')
    name = ' '.join(args[1].split())
    with GROUP_LOCK:
        scores = cowboy_load()
        kept = [s for s in scores if s['name'].lower() != name.lower()]
        if len(kept) == len(scores):
            sys.exit(f'{name} is not on the leaderboard.')
        cowboy_save(kept)
    print(f'Removed {name} from the leaderboard.')


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] in ('--history', '--revert'):
        poll_cli(sys.argv[1:]); sys.exit()
    if len(sys.argv) > 1 and sys.argv[1] == '--cowboy-remove':
        cowboy_cli(sys.argv[1:]); sys.exit()
    os.makedirs(SITE, exist_ok=True)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'Taynalysis upload service on 127.0.0.1:{PORT}, saving into {SITE}', flush=True)
    srv.serve_forever()
