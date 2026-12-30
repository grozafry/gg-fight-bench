#!/usr/bin/env python3
"""GG Robot Fight commentary machine.

Takes a recorded fight video + its saved fight log, and produces a new video with
  * live play-by-play commentary in YOUR cloned voice (Chatterbox, runs locally)
  * a stadium crowd that cheers / oohs / roars at the action
  * hit, block and KO sound effects
The video picture is never touched: the frames are copied as-is and only an audio track is added.

Usage (from the project root, in the `chatterbox` conda env):
  python commentary/commentate.py data/videos/<fight>-reel.mp4
  python commentary/commentate.py data/videos/            # every video in the folder
Run with --help for options.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import crowd as C  # noqa: E402

SR = C.SR
FIGHTS_DIR = os.path.join(ROOT, 'data', 'fights')
VOICE_DIR = os.path.join(HERE, 'voice')
WORK_ROOT = os.path.join(HERE, '.work')
MODEL_NAMES = {
    'random': 'Random Bot',
}
# Two commentators. Until real voice samples exist (commentary/voice/a*.wav, b*.wav) both use Chatterbox's
# built-in voice, told apart by depth, delivery and stereo position.
SPEAKERS = {
    'A': {'role': 'play-by-play caller', 'pitch': -3.0, 'warmth': 3.0, 'pan': -0.22, 'energy_scale': 1.0, 'pace': 0.0},
    'B': {'role': 'colour analyst', 'pitch': -5.5, 'warmth': 4.5, 'pan': 0.22, 'energy_scale': 0.75, 'pace': 0.06},
    # third seat (--commentators 3, fast mode): the ex-fighter, centre of the desk
    'C': {'role': 'ex-fighter analyst', 'pitch': 0.0, 'warmth': 0.0, 'pan': 0.0, 'energy_scale': 1.0, 'pace': 0.0},
}


def short_model(model):
    """claude-opus-5-5 -> Opus. Spoken version numbers sound robotic, so the commentary never uses them."""
    if model in MODEL_NAMES:
        return MODEL_NAMES[model]
    m = re.match(r'claude-([a-z]+)', model or '')
    return m.group(1).capitalize() if m else str(model)
SPEEDS_MS = list(range(100, 1601, 25))   # any game speed; fit_sync finds the one that matches the video
WORDS_PER_SEC = 2.3


def log(*a):
    print('▸', *a, flush=True)


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f'{cmd[0]} failed:\n{r.stderr.decode(errors="ignore")[-2000:]}')
    return r.stdout


# ======================================================================
# 1. Sync: map fight-log time to video time by reading the HP bars
# ======================================================================
def duration_of(path):
    return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]))


def video_size(path):
    w, h = run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                '-of', 'csv=p=0', path]).decode().strip().split(',')
    return int(w), int(h)


def find_hp_row(video):
    """Locate the HP bars: at the start both are full, so find the top-most row that is a long yellow run
    on both halves of the screen. Keeps working if the HUD layout above the bars changes."""
    # the reel may open with a title card: look further in until the fight HUD (both bars full) shows up
    for at in (0.6, 1.5, 2.5, 3.5, 4.5, 5.5, 7.0, 9.0):
        raw = run(['ffmpeg', '-v', 'error', '-ss', str(at), '-i', video, '-frames:v', '1', '-vf',
                   'scale=1080:-2,crop=1080:900:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
        if len(raw) < 900 * 1080 * 3:
            break
        a = np.frombuffer(raw, np.uint8).reshape(900, 1080, 3).astype(int)
        fill = (a[:, :, 0] > 200) & (a[:, :, 2] < 150)
        ok = np.where((fill[:, 60:500].mean(1) > 0.9) & (fill[:, 580:1020].mean(1) > 0.9))[0]
        if len(ok):
            return int(ok[0] + 4) // 2 * 2   # a few px inside the top edge, above the HP number
    return 364


def read_hp_bars(video, fps=15):
    """HP percentage of both bars over time, read from the HUD pixels (reel 1080x1920 layout)."""
    row = find_hp_row(video)
    raw = run(['ffmpeg', '-v', 'error', '-i', video, '-vf', f'fps={fps},scale=1080:-2,crop=1080:2:0:{row}',
               '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    a = np.frombuffer(raw, np.uint8).reshape(-1, 2, 1080, 3)[:, 0].astype(int)
    filled = (a[:, :, 0] > 200) & (a[:, :, 2] < 150)        # yellow / orange / red fill, not dark bg
    p1 = filled[:, 44:506].sum(1) / 462 * 100
    p2 = filled[:, 574:1036].sum(1) / 462 * 100
    return np.arange(len(p1)) / fps, p1, p2


def model_timeline(record, step_ms):
    """Log-time (seconds since ROUND 1) of every turn and step, mirroring game.js runReplay()."""
    step = step_ms / 1000
    think = min(0.9, step * 1.2)
    t = 1.4
    turns, steps = [], []
    n = 0
    for ti, turn in enumerate(record['turns']):
        turns.append({'turn': ti + 1, 't': t, 'brains': turn['brains']})
        t += think
        for r in turn['results']:
            n += 1
            steps.append({'n': n, 'turn': ti + 1, 'start': t, 'end': t + step, 'dur': step, 'r': r})
            t += step
    return turns, steps, t


def fit_sync(record, video, duration):
    """Find (step_ms, a, b) so that video_time = a * log_time + b, using HP-bar changes."""
    try:
        times, p1, p2 = read_hp_bars(video)
    except Exception as e:  # noqa: BLE001
        log(f'HP-bar read failed ({e}); using timing estimate')
        times = None
    best = None
    for ms in SPEEDS_MS:
        _, steps, end = model_timeline(record, ms)
        pairs = []
        if times is not None:
            i0 = 0
            for st in steps:
                r = st['r']
                if max(r['dmg']) < 4 or not r.get('after'):
                    continue   # chip damage is too small to tell apart from the previous bar state
                h1, h2 = r['after'][0]['hp'], r['after'][1]['hp']
                ok = np.where((np.abs(p1[i0 + 1:] - h1) < 2.0) & (np.abs(p2[i0 + 1:] - h2) < 2.0))[0]
                if len(ok):
                    i0 += 1 + ok[0]
                    pairs.append((st['end'], times[i0]))
        if len(pairs) >= 3:
            x, y = np.array(pairs).T
            a, b = np.polyfit(x, y, 1)
            err = np.abs(a * x + b - y)
            keep = err <= max(0.25, 3 * np.median(err))
            if keep.sum() >= 3:
                x, y = x[keep], y[keep]
                a, b = np.polyfit(x, y, 1)
            resid = float(np.sqrt(np.mean((a * x + b - y) ** 2)))
            # Most HP changes explained first. Fits within 150ms are equally good; among those prefer a
            # scale near 1.0, because a screen recording plays at (almost) real time.
            score = (len(x), -max(resid, 0.15), -abs(np.log(a)))
            if 0.7 < a < 1.5 and (best is None or score > best[5]):
                best = (ms, a, b, resid, len(x), score)
    if best:
        log(f'synced to video: speed {best[0]}ms, scale {best[1]:.3f}, offset {best[2]:+.2f}s '
            f'(rms error {best[3] * 1000:.0f}ms over {best[4]} HP changes)')
        return best[0], (lambda t, a=best[1], b=best[2]: a * t + b)
    _, _, end = model_timeline(record, 750)
    a = (duration - 2.0) / end
    log(f'could not sync from HP bars; stretching log to video length (scale {a:.3f})')
    return 750, (lambda t: a * t)


# ======================================================================
# 2. Fight log -> timeline of things a commentator could talk about
# ======================================================================
def fighter(record, i):
    p = record['p1' if i == 0 else 'p2']
    return p['name'], short_model(p['model'])


def fighter_desc(record, i):
    p = record['p1' if i == 0 else 'p2']
    n, m = fighter(record, i)
    cls = str(p.get('character') or '').replace('_', ' ').title()   # any character the game adds
    return f'{n}{" the " + cls if cls else ""} ({"blue" if i == 0 else "red"}, AI brain: {m})'


def build_events(record, to_video, step_ms):
    turns, steps, _ = model_timeline(record, step_ms)
    names = [fighter(record, 0)[0], fighter(record, 1)[0]]
    ev = []
    n1, m1 = fighter(record, 0)
    n2, m2 = fighter(record, 1)
    ev.append({'t': 0.1, 'kind': 'start', 'importance': 3,
               'text': f'ROUND 1, FIGHT! {fighter_desc(record, 0)} vs {fighter_desc(record, 1)}. Both at full health.'})
    for tu in turns:
        bits = []
        for i, b in enumerate(tu['brains']):
            bits.append(f'{names[i]} plans {b.get("moves")} and thinks: "{b.get("thought", "")}"')
        ev.append({'t': to_video(tu['t']), 'kind': 'plan', 'importance': 1,
                   'text': f'Turn {tu["turn"]}, both AIs thinking. ' + ' | '.join(bits)})
    sd = record.get('suddenDeath') or {}
    if sd.get('at') is not None:
        first = next((st for st in steps if st['n'] == sd['at'] + 1), None)
        if first:   # the game shows a SUDDEN DEATH banner during the think pause before this step
            ev.append({'t': to_video(first['start'] - 0.8), 'kind': 'sudden', 'importance': 3,
                       'text': 'SUDDEN DEATH! Regular moves are over with nobody knocked out: no points decision, '
                               'ALL DAMAGE IS DOUBLED and they fight until a KO.'})
    hp = [100, 100]
    for st in steps:
        r = st['r']
        t_hit = to_video(st['start'] + 0.45 * st['dur'])
        parts, imp, tags = [], 0, []
        # read defensively: new moves, powers and event types from game updates flow through as plain text
        acts = list(r.get('acts') or ['?', '?'])
        outcome = list(r.get('outcome') or ['', ''])
        r.setdefault('dmg', [0, 0]); r.setdefault('events', [])
        for i in range(2):
            act = str(acts[i]).replace('_', ' ')
            planned = str((r.get('planned') or acts)[i]).replace('_', ' ')
            s = f'{names[i]} {act}'
            if planned != act:
                s += f' (planned {planned})'
            if outcome[i]:
                s += f' -> {outcome[i]}'
            parts.append(s)
        for e in r['events']:
            typ = str(e.get('type', ''))
            if typ and typ not in tags:
                tags.append(typ)
            if typ == 'parry':
                imp += 2
        r['outcome'] = outcome
        r['acts'] = acts
        dmg = max(r['dmg'])
        imp += 1 if dmg else 0
        imp += 1 if dmg >= 12 else 0
        if r.get('after'):
            new = [r['after'][0]['hp'], r['after'][1]['hp']]
            for i in range(2):
                if r['after'][i].get('status') == 'down' and any(
                        e.get('type') == 'hit' and e.get('on') == i for e in r['events']):
                    parts.append(f'KNOCKDOWN on {names[i]}!'); imp += 2; tags.append('knockdown')
        else:
            new = [max(0, hp[i] - r['dmg'][i]) for i in range(2)]
        hp = new
        if 0 in hp:
            imp += 4; tags.append('ko')
        if imp == 0 and not any(r['outcome']):
            continue   # nothing happened this step (both walking/waiting)
        ev.append({'t': t_hit, 'kind': 'step', 'importance': imp, 'tags': tags, 'dmg': r['dmg'], 'hp': list(hp),
                   'acts': list(r['acts']),
                   'hit_on': [e.get('on') for e in r['events'] if e.get('type') == 'hit'],
                   'text': f'Move {st["n"]}: ' + '; '.join(parts) + f'. HP now {names[0]} {hp[0]}, {names[1]} {hp[1]}.'})
    res = record.get('result')
    if res:
        w = res['winner']
        if w in ('p1', 'p2'):
            wi = 0 if w == 'p1' else 1
            wn, wm = fighter(record, wi)
            ln, lm = fighter(record, 1 - wi)
            how = 'by KNOCKOUT' if res.get('ko') else 'on points (HP decision)'
            txt = f'{wn} ({wm}) WINS {how}, {res[w]["hp"]} HP left, over {ln} ({lm}).'
        else:
            txt = 'It is a DRAW.'
        last = [e for e in ev if e['kind'] == 'step'][-1]
        ev.append({'t': last['t'] + 0.5, 'kind': 'end', 'importance': 5, 'text': txt})
    return sorted(ev, key=lambda e: e['t'])


# ======================================================================
# 3. Commentary script (Claude writes it; rule-based fallback)
# ======================================================================
SYSTEM = """You write the live commentary for a two-person broadcast booth calling a robot fight, like a real
boxing or esports broadcast:
  A = the PLAY-BY-PLAY caller: thick voice, excitable, calls the action and explodes on the big moments.
  B = the COLOUR ANALYST: an even deeper voice, calmer and drier, explains WHY things happen, reads the AIs' minds,
      sets up tension, throws in wit, and reacts to A.
The fight is a short vertical video (a Reel) of two AI-controlled robots. Each robot's "brain" is a Claude model,
and you can see what each AI was planning and thinking: the analyst's secret weapon.
The booth belongs to the creator who built this arena ("my arena", "our arena" is fine).

It must sound like real people talking, live, not a robot reading a list: continuous, natural back-and-forth, with
the talk always about what MATTERS (momentum, danger, mind games, the turning point), never a move-by-move list.
Respond with ONLY a JSON object, no prose, no code fences."""


def story_beats(events, record):
    """The moments a crowd actually cares about, so the commentary follows the story, not every move."""
    names = [fighter(record, 0)[0], fighter(record, 1)[0]]
    steps = [e for e in events if e['kind'] == 'step']
    beats, leader, danger = [], None, [False, False]
    biggest = max(steps, key=lambda e: max(e['dmg']), default=None)
    parries = {0: 0, 1: 0}
    for e in steps:
        hp, tg = e['hp'], e.get('tags', [])
        if e is biggest and max(e['dmg']) > 0:
            beats.append((e['t'], f'BIGGEST HIT OF THE FIGHT, landed by {names[1 - e["dmg"].index(max(e["dmg"]))]}'))
        if 'knockdown' in tg:
            who = names[e['hit_on'][0]] if e.get('hit_on') else 'a robot'
            beats.append((e['t'], f'KNOCKDOWN: {who} hits the floor'))
        if 'parry' in tg:
            for i in range(2):
                if e['acts'][i] == 'parry':
                    parries[i] += 1
                    if parries[i] == 2:
                        beats.append((e['t'], f'{names[i]} parries AGAIN: its AI has clearly read the opponent\'s habit'))
        lead = None if hp[0] == hp[1] else (0 if hp[0] > hp[1] else 1)
        if lead is not None and leader is not None and lead != leader:
            beats.append((e['t'], f'LEAD CHANGE: {names[lead]} is now ahead'))
        if lead is not None:
            leader = lead
        for i in range(2):
            if 0 < hp[i] <= 25 and not danger[i]:
                danger[i] = True
                beats.append((e['t'], f'DANGER ZONE: {names[i]} is on its last legs'))
        if 'ko' in tg:
            beats.append((e['t'], 'KNOCKOUT: the fight is over'))
    for e in events:
        if e['kind'] == 'sudden':
            beats.append((e['t'], 'SUDDEN DEATH: double damage, fight to the KO (huge hype moment)'))
    return sorted(beats)


def script_prompt(events, duration, style, record):
    fight = 'FIGHT-NIGHT BOOTH' in style
    fill = 0.7 if fight else 0.85
    gap_rule = ('Let the crowd roar ~1-1.5s after each eruption; otherwise no long gaps.' if fight else
                'Mostly 6-14 word lines; no gaps longer than ~1 second except right after the KO.')
    short_rule = ('Short shouts are fine.' if 'FIGHT-NIGHT BOOTH' in style else
                  'EVERY line has at least 3 words (one- or two-word shouts come out garbled).')
    tl = '\n'.join(f'[{e["t"]:5.1f}s] {e["text"]}' for e in events)
    beats = '\n'.join(f'[{t:5.1f}s] {b}' for t, b in story_beats(events, record)) or '(none detected)'
    return f"""VIDEO LENGTH: {duration:.1f} seconds. Fighters: {fighter_desc(record, 0)} vs {fighter_desc(record, 1)}.

STORY BEATS (the moments worth calling):
{beats}

FULL TIMELINE (for context only: do NOT call all of this; times are when the action is on screen):
{tl}

Write the two-person broadcast for this fight.
HOW IT SHOULD FEEL
- CONTINUOUS like a real broadcast: the booth keeps talking the whole way, with only short natural pauses
  (speak ~{int(fill*100)}% of the time). Hand-offs between A and B keep it flowing.
  WORD BUDGET: about {int(duration * fill * WORDS_PER_SEC)} words in total across all lines (that is what fills
  ~{int(fill*100)}% of the video). {gap_rule}
- But SELECTIVE about content: never list moves. A calls the story beats and the genuinely exciting moments;
  routine blocks and footsies are skipped or summed up in a phrase ("they're feeling each other out").
- B fills the stretches between big moments: what each AI is thinking, the pattern forming, who has momentum, what
  has to happen next, a joke at an AI's expense. Use the AIs' plans and thoughts here, and call out when a plan works or
  backfires ("Opus SAID it would parry, and look at that!").
- A and B talk TO each other: react, agree, tease, finish each other's thoughts. Alternate naturally; A usually takes
  the big moments, B the build-ups and the "why".
- Story arc: hype intro, feeling-out, who takes control, the turning point, the danger, the finish, the reaction.
- Vary energy: B mostly 0.3-0.6, A 0.5-1.0 (1.0 only for knockdowns, the KO and the biggest swings).

VOICE RULES (each line is spoken by a text-to-speech voice)
- Speech rate is about {WORDS_PER_SEC} words per second. A line starting at t with W words occupies t .. t + W/{WORDS_PER_SEC} + 0.3s.
  Lines MUST NOT overlap. Leave ~0.3s between lines when the speaker changes, ~0.5s when the same speaker continues.
  The last line must end before {duration:.1f}s.
- Keep lines under ~14 words. {short_rule}
- React ~0.1-0.3s AFTER an action is on screen, never before it happens.
- Call fighters by their robot names. Mention an AI brain only by its short name ("Opus", "Fable", "Sonnet", "Haiku"),
  never with a version number.
- NEVER say any number: no versions, health, damage, counts or money. Describe instead ("he's running on fumes").
- No emojis, hashtags or symbols. Punctuation (!, ?, ...) shapes delivery; CAPS on one word for emphasis is fine.
- Open with a short hype intro. Call the KO / result like a main event; if there's time after it, finish with a quick
  call to action asking viewers who should fight next.
- STYLE: {style}

For each line give: "speaker" ("A" or "B", or "C" only if a third host C is described above), "t" (start second), "text", "energy" (0.0 calm .. 1.0 shouting), "priority" ("high" for the intro,
knockdowns, KO/result; else "normal"), and "crowd": the extra crowd reaction at that moment, one of
"none","cheer","roar","ooh","gasp","boo","laugh","applause" (roar = biggest moments only).

{{"lines": [{{"speaker": "A", "t": 0.2, "text": "...", "energy": 0.9, "priority": "high", "crowd": "cheer"}}, ...]}}"""


def speech_coverage(script, duration):
    words = sum(len(str(l.get('text', '')).split()) for l in script.get('lines', []))
    return min(1.0, (words / WORDS_PER_SEC + 0.3 * len(script.get('lines', []))) / duration)


def ask_claude(system, prompt, model):
    if not shutil.which('claude'):
        raise RuntimeError('claude CLI not found')
    env = {k: v for k, v in os.environ.items() if k not in ('CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT')}
    cmd = ['claude', '-p', '--model', model, '--tools', '', '--strict-mcp-config', '--setting-sources', '',
           '--no-session-persistence', '--system-prompt', system, '--output-format', 'json']
    r = subprocess.run(cmd, input=prompt.encode(), capture_output=True, env=env, cwd=tempfile.gettempdir(), timeout=300)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode(errors='ignore')[-500:] or r.stdout.decode(errors='ignore')[-500:])
    text = json.loads(r.stdout)['result']
    return json.loads(re.search(r'\{[\s\S]*\}', text).group(0))


def fallback_script(events, record):
    n1, m1 = fighter(record, 0)
    n2, m2 = fighter(record, 1)
    lines = [{'t': 0.2, 'text': f'Ladies and gentlemen! {n1}, powered by {m1}, versus {n2}, powered by {m2}! FIGHT!',
              'energy': 0.9, 'priority': 'high', 'crowd': 'cheer'}]
    for e in events:
        if e['kind'] != 'step':
            continue
        tags = e.get('tags', [])
        if 'ko' in tags:
            lines.append({'t': e['t'] + 0.1, 'text': 'IT IS OVER! KNOCKOUT!', 'energy': 1, 'priority': 'high', 'crowd': 'roar'})
        elif 'knockdown' in tags:
            lines.append({'t': e['t'] + 0.1, 'text': 'DOWN HE GOES!', 'energy': 1, 'priority': 'high', 'crowd': 'roar'})
        elif 'parry' in tags:
            lines.append({'t': e['t'] + 0.1, 'text': 'What a parry!', 'energy': 0.8, 'priority': 'normal', 'crowd': 'ooh'})
        elif max(e['dmg']) >= 12:
            lines.append({'t': e['t'] + 0.1, 'text': 'Huge shot!', 'energy': 0.85, 'priority': 'normal', 'crowd': 'cheer'})
    end = [e for e in events if e['kind'] == 'end']
    if end:
        lines.append({'t': end[0]['t'] + 1.2, 'text': 'Who should fight next? Tell me in the comments!',
                      'energy': 0.7, 'priority': 'high', 'crowd': 'applause'})
    return {'lines': lines}


def clean_line(text):
    # belt and braces for the no-numbers rule: drop model version numbers if any slipped through
    text = re.sub(r'\b(Opus|Fable|Sonnet|Haiku)\s+(\d+(\.\d+)?|[a-z]+ point [a-z]+)\b', r'\1', text, flags=re.I)
    text = text.replace('$', ' dollars ').replace('%', ' percent').replace('&', ' and ')
    text = re.sub(r'[#*_~`]', '', text)
    return re.sub(r'\s+', ' ', text).strip()


# ======================================================================
# 4. Voice: Chatterbox zero-shot voice clone
# ======================================================================
class Voice:
    """One Chatterbox model shared by every commentator (loading it twice would double the memory)."""

    def __init__(self, speakers, cache_dir, device=None):
        import torch
        from chatterbox.tts import ChatterboxTTS
        self.torch = torch
        self.speakers = speakers          # {'A': {'ref': path|None, 'pitch':..., 'warmth':..., ...}, 'B': ...}
        for sp in speakers.values():
            sp['ref_sig'] = hashlib.md5(open(sp['ref'], 'rb').read()).hexdigest()[:10] if sp.get('ref') else 'default'
        self.cache = cache_dir
        self.asr = None
        os.makedirs(cache_dir, exist_ok=True)
        devs = [device] if device else (['mps', 'cpu'] if torch.backends.mps.is_available() else
                                        ['cuda', 'cpu'] if torch.cuda.is_available() else ['cpu'])
        last = None
        for d in devs:
            try:
                log(f'loading Chatterbox on {d}...')
                self.model = ChatterboxTTS.from_pretrained(device=d)
                self.device = d
                break
            except Exception as e:  # noqa: BLE001
                last = e
                log(f'  {d} failed: {str(e)[:200]}')
        else:
            raise RuntimeError(f'could not load Chatterbox: {last}')

    def _check(self, wav, sr, text):
        """Fraction of the line's words Whisper hears in the clip (1.0 = every word understood)."""
        if self.asr is None:
            import whisper
            self.asr = whisper.load_model('base.en', device='cpu')
        from scipy.signal import resample_poly
        audio = resample_poly(wav, 16000, sr).astype(np.float32)
        heard = self.asr.transcribe(audio, language='en', fp16=False, temperature=0)['text']
        norm = lambda t: re.findall(r"[a-z']+", t.lower().replace("'s", ''))
        want, got = norm(speakable(text)), norm(heard)
        import difflib
        hit = lambda w: w in got or any(difflib.SequenceMatcher(None, w, g).ratio() >= 0.6 for g in got)
        return (sum(hit(w) for w in want) / max(1, len(want))), heard.strip()

    def say(self, text, energy, speaker='A'):
        """Returns a mono float32 array at SR (48k). Every new line is checked with Whisper and
        re-generated (calmer each time) if it isn't clearly understandable."""
        import soundfile as sf
        sp = self.speakers.get(speaker) or self.speakers['A']
        energy = min(1.0, max(0.0, energy * sp.get('energy_scale', 1.0)))
        # Above ~0.85 exaggeration / below ~0.4 cfg Chatterbox starts rushing and slurring, so stay inside that.
        exaggeration = round(0.5 + 0.35 * energy, 2)           # 0.5 calm .. 0.85 shouting
        cfg = round(0.5 - 0.1 * energy + sp.get('pace', 0), 2)  # higher cfg = steadier, slower delivery
        key = hashlib.md5(f'{speakable(text)}|{exaggeration}|{cfg}|{sp["ref_sig"]}|v3'.encode()).hexdigest()[:16]
        path = os.path.join(self.cache, f'{key}.wav')
        if not os.path.exists(path):
            best = None
            for attempt in range(4):
                ex = max(0.4, exaggeration - 0.1 * attempt)
                kw = {'exaggeration': ex, 'cfg_weight': min(0.6, cfg + 0.05 * attempt), 'temperature': 0.8}
                if sp.get('ref'):
                    kw['audio_prompt_path'] = sp['ref']
                wav = self.model.generate(speakable(text), **kw).squeeze().cpu().numpy()
                wav = trim_silence(wav, self.model.sr)
                score, heard = self._check(wav, self.model.sr, text)
                wps = len(text.split()) / max(0.3, len(wav) / self.model.sr)
                ok = score >= 0.75 and wps <= 3.3
                if best is None or (score, -abs(wps - 2.4)) > best[0]:
                    best = ((score, -abs(wps - 2.4)), wav)
                if ok:
                    break
                print(f'      retry {attempt + 1}: heard "{heard}" ({score:.0%} of words, {wps:.1f} words/s)', flush=True)
            sf.write(path, best[1], self.model.sr)
        x, sr = sf.read(path)
        x = trim_silence(x, sr)
        from scipy.signal import resample_poly
        y = resample_poly(x, SR, sr).astype(np.float32)
        return deepen(y, sp.get('pitch', 0), sp.get('warmth', 0))


def speakable(text):
    """TTS half-spells ALL-CAPS words ("SWEEP" -> "S, weep"): the voice gets normal case."""
    text = re.sub(r'\bK\.?O\.?\b', 'K O', text)
    return re.sub(r"\b[A-Z][A-Z']+\b", lambda m: m.group(0).capitalize(), text)


class FastVoice:
    """--fast: Kokoro (82M, ONNX) instead of Chatterbox — ~1 s per line, no Whisper retry loop.
    Runs in its own env (commentary/.kokoro-env) via kokoro_tts.py; all lines are synthesized in one batch."""
    VOICES = {'A': 'am_echo', 'B': 'am_fenrir', 'C': 'am_onyx'}   # most dynamic Kokoro male voices; onyx = deep

    def __init__(self, speakers, cache_dir):
        self.speakers = speakers
        self.cache = cache_dir
        self.py = os.path.join(HERE, '.kokoro-env', 'bin', 'python')
        if not os.path.exists(self.py):
            raise RuntimeError('fast mode needs commentary/.kokoro-env (see AGENT.md)')
        os.makedirs(cache_dir, exist_ok=True)
        log('voice engine: Kokoro (fast mode)')

    def _job(self, text, energy, speaker):
        voice = self.VOICES.get(speaker, self.VOICES['A'])
        # a shouting caller talks faster; the analyst stays steady
        speed = round(1.0 + 0.3 * max(0.0, energy - 0.3), 2)   # both hosts speed up when they shout
        text = speakable(text)
        key = hashlib.md5(f'{text}|{voice}|{speed}|kokoro1'.encode()).hexdigest()[:16]
        return {'text': text, 'voice': voice, 'speed': speed, 'out': os.path.join(self.cache, f'k_{key}.wav')}

    def prefetch(self, lines):
        jobs = [self._job(l['text'], l['energy'], l['speaker']) for l in lines]
        todo = [j for j in jobs if not os.path.exists(j['out'])]
        if todo:
            subprocess.run([self.py, os.path.join(HERE, 'kokoro_tts.py')], input=json.dumps(todo).encode(),
                           check=True, stdout=subprocess.DEVNULL)

    def say(self, text, energy, speaker='A'):
        import soundfile as sf
        from scipy.signal import resample_poly
        j = self._job(text, energy, speaker)
        if not os.path.exists(j['out']):
            self.prefetch([{'text': text, 'energy': energy, 'speaker': speaker}])
        x, sr = sf.read(j['out'])
        x = trim_silence(x, sr)
        y = resample_poly(x, SR, sr).astype(np.float32)
        return hype(y, energy)


def hype(x, energy):
    """Fight-night delivery for a flat TTS voice: the louder the moment, the higher the pitch (a screaming voice
    rises), the harder the compression and drive, plus a big-arena PA slap-back on the biggest calls."""
    import soundfile as sf
    e = float(np.clip(energy, 0, 1))
    af = ['highpass=f=110']
    if e > 0.45:
        af.append(f'rubberband=pitch={2 ** (4.0 * (e - 0.45) / 12):.4f}:formant=preserved')
    af += ['equalizer=f=160:t=q:w=1.0:g=3', f'equalizer=f=3000:t=q:w=1.0:g={3 + 4 * e:.1f}',
           'equalizer=f=400:t=q:w=1.0:g=-2',
           f'acompressor=threshold=-28dB:ratio={3 + 5 * e:.1f}:attack=2:release=50:makeup=6',
           f'volume={2 + 4 * e:.1f}dB', f'asoftclip=type=tanh:param={1 + 1.9 * e:.2f}']
    if e >= 0.75:
        af.append('aecho=0.9:0.6:70|140:0.22|0.12')
    with tempfile.TemporaryDirectory() as d:
        i, o = os.path.join(d, 'i.wav'), os.path.join(d, 'o.wav')
        sf.write(i, x, SR)
        run(['ffmpeg', '-v', 'error', '-y', '-i', i, '-af', ','.join(af), o])
        y, _ = sf.read(o)
    return y.astype(np.float32)


def deepen(x, semitones, warmth_db):
    """Thicker voice: lower the pitch and formants together (a bigger 'body'), then add chest warmth."""
    if not semitones and not warmth_db:
        return x
    import soundfile as sf
    af = []
    if semitones:
        af.append(f'rubberband=pitch={2 ** (semitones / 12):.4f}:formant=shifted:transients=smooth:detector=soft')
    if warmth_db:
        af += [f'bass=g={warmth_db}:f=140:w=0.8', f'equalizer=f=3200:t=q:w=1.2:g={warmth_db / 3:.1f}']
    with tempfile.TemporaryDirectory() as d:
        i, o = os.path.join(d, 'i.wav'), os.path.join(d, 'o.wav')
        sf.write(i, x, SR)
        run(['ffmpeg', '-v', 'error', '-y', '-i', i, '-af', ','.join(af), o])
        y, _ = sf.read(o)
    return y.astype(np.float32)


def trim_silence(x, sr, thresh_db=-40):
    env = np.convolve(np.abs(x), np.ones(int(sr * 0.02)) / (sr * 0.02), 'same')
    on = np.where(env > np.max(env) * 10 ** (thresh_db / 20))[0]
    if not len(on):
        return x
    a = max(0, on[0] - int(0.03 * sr)); b = min(len(x), on[-1] + int(0.08 * sr))
    return x[a:b]


def atempo(x, factor):
    if abs(factor - 1) < 0.02:
        return x
    import soundfile as sf
    with tempfile.TemporaryDirectory() as d:
        i, o = os.path.join(d, 'i.wav'), os.path.join(d, 'o.wav')
        sf.write(i, x, SR)
        run(['ffmpeg', '-v', 'error', '-y', '-i', i, '-af', f'atempo={factor:.3f}', o])
        y, _ = sf.read(o)
    return y.astype(np.float32)


def _voice_files():
    return sorted(f for f in os.listdir(VOICE_DIR) if f.lower().endswith(('.wav', '.m4a', '.mp3', '.aiff', '.caf'))) \
        if os.path.isdir(VOICE_DIR) else []


def prepare_reference(voice, work, speaker):
    """Voice sample for one commentator: --voice-a/--voice-b, else commentary/voice/a*.* / b*.*,
    else (for A) any other sample in the folder, else Chatterbox's built-in voice."""
    if voice is None:
        files = _voice_files()
        mine = [f for f in files if f.lower().startswith(speaker.lower())]
        other = [f for f in files if not f.lower().startswith(('a', 'b'))]
        pick = mine or (other if speaker == 'A' else [])
        voice = os.path.join(VOICE_DIR, pick[0]) if pick else None
    if not voice:
        log(f'commentator {speaker}: built-in voice (drop commentary/voice/{speaker.lower()}.wav to clone a real one)')
        return None
    out = os.path.join(work, f'voice_ref_{speaker}.wav')
    run(['ffmpeg', '-v', 'error', '-y', '-i', voice, '-t', '25', '-ac', '1', '-ar', '24000',
         '-af', 'highpass=f=70,silenceremove=start_periods=1:start_threshold=-45dB,loudnorm=I=-18', out])
    log(f'commentator {speaker}: cloning {os.path.relpath(voice, ROOT)}')
    return out


# ======================================================================
# 5. Place lines on the timeline without overlaps
# ======================================================================
def schedule(lines, clips, duration):
    placed = []
    cur, last_spk = 0.0, None
    order = sorted(range(len(lines)), key=lambda i: lines[i]['t'])
    for k, i in enumerate(order):
        ln, clip = lines[i], clips[i]
        want = max(0.0, ln['t'])
        gap = 0.25 if ln.get('speaker', 'A') != last_spk else 0.45   # quick hand-offs, a breath otherwise
        start = max(want, cur + gap)
        late = start - want
        if late > 0.3 and ln.get('priority') == 'high' and placed:
            # a big moment never waits: cut the line still talking (short fade) and call it on time
            prev = placed[-1]
            keep = max(0.3, want - 0.05 - prev['start'])
            if keep < len(prev['clip']) / SR:
                c = prev['clip'][:int(keep * SR)].copy()
                f = min(len(c), int(0.06 * SR)); c[-f:] *= np.linspace(1, 0, f)
                prev.update(clip=c, end=prev['start'] + keep)
            start, late = max(want, prev['end'] + 0.05), 0.0
        if late > 0.8 and ln.get('priority') != 'high':
            log(f'  drop (would be {late:.1f}s late): {ln["text"]}')
            continue
        nxt = next((lines[j]['t'] for j in order[k + 1:]), duration)
        room = nxt - start - 0.1
        dur = len(clip) / SR
        if dur > room and room > 0:
            clip = atempo(clip, min(1.12, dur / room))   # at most 12% faster; beyond that speech sounds rushed
        end = start + len(clip) / SR
        if end > duration - 0.05:   # the video is never lengthened: squeeze the line in a little, or drop it
            room = duration - 0.05 - start
            if room > 0 and len(clip) / SR / room <= 1.06:
                clip = atempo(clip, len(clip) / SR / room)
                end = start + len(clip) / SR
            else:
                log(f'  drop (past end of video): {ln["text"]}')
                continue
        placed.append({**ln, 'start': start, 'end': end, 'clip': clip})
        cur, last_spk = end, ln.get('speaker', 'A')
    return placed


# ======================================================================
# 6. Mix
# ======================================================================
def place(track, clip, t, gain=1.0):
    i = int(t * SR)
    if i >= len(track):
        return
    if clip.ndim == 1 and track.ndim == 2:
        clip = np.stack([clip, clip], 1)
    n = min(len(clip), len(track) - i)
    track[i:i + n] += clip[:n] * gain


def mix(placed, events, total, out_wav, crowd_level=1.0, sfx_level=1.0):
    import soundfile as sf
    from scipy import signal
    n = int(total * SR)
    voice_st = np.zeros((n, 2), np.float32)
    for p in placed:
        c = p['clip'] / (np.max(np.abs(p['clip'])) or 1) * (0.6 + 0.35 * float(p.get('energy', 0.6)))
        c = np.tanh(c * 1.6) / np.tanh(1.6)                                     # light broadcast compression
        pan = SPEAKERS.get(p.get('speaker', 'A'), SPEAKERS['A'])['pan']
        place(voice_st, C._stereo(c, pan), p['start'])                          # two people at the desk
    voice_st = signal.sosfilt(signal.butter(2, 85, 'high', fs=SR, output='sos'), voice_st.T).T
    voice = voice_st.mean(1)
    voice_st = C.reverb(voice_st, 0.9, 0.07)                                    # a touch of arena PA

    # crowd bed, getting louder as the fight heats up
    bed = C.bed(total)
    steps = [e for e in events if e['kind'] == 'step']
    heat = np.full(n, 0.45)
    lost = 0
    for e in steps:
        lost += sum(e['dmg'])
        heat[int(e['t'] * SR):] = 0.45 + 0.45 * min(1, lost / 120)
    heat = np.convolve(heat, np.ones(SR // 2) / (SR // 2), 'same')
    crowd_trk = bed * heat[:, None]

    # reactions: what Claude asked for + automatic ones on big moments
    reacts = [(p['t'], p['crowd']) for p in placed if p.get('crowd') in C.CROWD]
    for e in steps:
        tg = e.get('tags', [])
        if 'ko' in tg:
            reacts.append((e['t'], 'roar'))
            for k in range(int((total - e['t']) / 2.6) + 1):
                reacts.append((e['t'] + 1.2 + k * 2.6, 'applause'))
        elif 'knockdown' in tg:
            reacts.append((e['t'], 'roar'))
        elif 'parry' in tg:
            reacts.append((e['t'], 'ooh'))
        elif max(e['dmg']) >= 12:
            reacts.append((e['t'], 'cheer'))
        elif 'hit' in tg:
            reacts.append((e['t'], 'smallcheer'))     # every landed hit gets a reaction
        elif 'block' in tg and e['importance'] >= 1:
            reacts.append((e['t'], 'ooh'))
    rank = {'roar': 5, 'cheer': 4, 'smallcheer': 3.5, 'ooh': 3, 'gasp': 3, 'boo': 2, 'laugh': 2, 'applause': 1}
    reacts.sort(key=lambda r: (r[0], -rank[r[1]]))
    last = -9
    for t, kind in reacts:
        if t - last < 0.7 and kind != 'applause':
            continue
        place(crowd_trk, C.CROWD[kind](), max(0, t - 0.05), {'roar': 1.0, 'cheer': 0.85}.get(kind, 0.7))
        if kind != 'applause':
            last = t

    # fight SFX
    sfx = np.zeros((n, 2))
    place(sfx, C.bell(), 0.05, 0.6)
    for e in steps:
        tg = e.get('tags', [])
        if 'hit' in tg:
            place(sfx, C.impact(heavy=max(e['dmg']) >= 12), e['t'], 0.75)
        if 'block' in tg or 'parry' in tg:
            place(sfx, C.clank(), e['t'], 0.6)
        if 'whiff' in tg:
            place(sfx, C.whoosh(), e['t'] - 0.08, 0.6)
        if 'ko' in tg:
            place(sfx, C.ko_boom(), e['t'] + 0.05, 0.8)

    # duck crowd + sfx under the voice
    env = signal.sosfilt(signal.butter(1, 6, fs=SR, output='sos'), np.abs(voice))
    talk = np.convolve((env > 0.01).astype(float), np.ones(int(0.25 * SR)), 'same') > 0   # hold through short gaps
    talk = signal.sosfilt(signal.butter(1, 4, fs=SR, output='sos'), talk.astype(float))   # smooth ~40ms fades
    duck = 1 - 0.6 * np.clip(talk, 0, 1)        # crowd and SFX drop ~8 dB whenever the voice is speaking
    crowd_part = crowd_trk * duck[:, None] * 1.1 * crowd_level
    out = voice_st * 1.0 + crowd_part + sfx * (0.5 + 0.5 * duck)[:, None] * 0.55 * sfx_level
    out /= max(1.0, np.max(np.abs(out)) / 0.95)
    sf.write(out_wav, out.astype(np.float32), SR)
    db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
    talking = np.abs(env) > 0.02
    log(f'levels: voice {db(voice_st[talking]):.1f} dB | crowd under voice {db(crowd_part[talking]):.1f} dB, '
        f'crowd between lines {db(crowd_part[~talking]):.1f} dB | sfx {db(sfx):.1f} dB')


# ======================================================================
# main
# ======================================================================
def find_fight(video):
    m = re.search(r'(\d{13}-[a-z0-9]{4})', os.path.basename(video))
    if not m:
        raise SystemExit(f'cannot find a fight id in "{video}"; pass --fight data/fights/<id>.json')
    p = os.path.join(FIGHTS_DIR, m.group(1) + '.json')
    if not os.path.exists(p):
        raise SystemExit(f'fight log {p} not found')
    return p


def process(video, args, voice_engine):
    video = os.path.abspath(video)
    fight_path = args.fight or find_fight(video)
    record = json.load(open(fight_path))
    stem = os.path.splitext(os.path.basename(video))[0]
    work = os.path.join(WORK_ROOT, stem)
    os.makedirs(work, exist_ok=True)
    duration = duration_of(video)
    w, h = video_size(video)
    log(f'━━ {stem}  ({duration:.1f}s, {w}x{h})')

    step_ms, to_video = fit_sync(record, video, duration)
    events = build_events(record, to_video, step_ms)
    json.dump(events, open(os.path.join(work, 'events.json'), 'w'), indent=1)

    script_path = os.path.join(work, 'script.json')
    if args.reuse_script and os.path.exists(script_path):
        script = json.load(open(script_path))
        log('reusing edited script.json')
    else:
        try:
            log(f'writing commentary with {args.model}...')
            prompt = script_prompt(events, duration, args.style, record)
            script = ask_claude(SYSTEM, prompt, args.model)
            cover = speech_coverage(script, duration)
            if cover < 0.7:   # too thin to feel like a live broadcast: ask for a fuller pass once
                log(f'script only fills {cover:.0%} of the video; asking for a fuller one...')
                script = ask_claude(SYSTEM, prompt + f'\n\nYour previous draft only filled {cover:.0%} of the video '
                                    f'with speech, so it felt gappy. Here it is:\n{json.dumps(script)}\nRewrite it to '
                                    f'hit the word budget and fill ~85% of the time, keeping the best lines.', args.model)
            log(f'script fills ~{speech_coverage(script, duration):.0%} of the video with speech')
        except Exception as e:  # noqa: BLE001
            log(f'Claude unavailable ({str(e)[:200]}); using built-in commentary')
            script = fallback_script(events, record)
        json.dump(script, open(script_path, 'w'), indent=1, ensure_ascii=False)
    lines = [dict(l, text=clean_line(l['text'])) for l in script['lines'] if l.get('text')]
    for l in lines:
        l['t'] = float(l['t']); l['energy'] = float(l.get('energy', 0.6))
        spk = str(l.get('speaker', 'A')).strip().upper()[:1]
        l['speaker'] = spk if spk in 'ABC'[:args.commentators] and spk else 'A'

    if args.script_only:
        for l in lines:
            print(f'   [{l["t"]:5.1f}s] {l["speaker"]} ({l["energy"]:.1f}): {l["text"]}')
        log(f'script saved: {script_path}  (render it later with --reuse-script)')
        return script_path

    log(f'speaking {len(lines)} lines...')
    clips = []
    if hasattr(voice_engine, 'prefetch'):
        voice_engine.prefetch(lines)
    for k, l in enumerate(lines):
        clips.append(voice_engine.say(l['text'], l['energy'], l['speaker']))
        print(f'   {k + 1:2d}/{len(lines)} [{l["t"]:5.1f}s] {l["speaker"]}: {l["text"]}', flush=True)

    placed = schedule(lines, clips, duration)
    total = duration

    mix_wav = os.path.join(work, 'mix.wav')
    log('mixing crowd, sound effects and voice...')
    mix(placed, events, total, mix_wav, args.crowd, args.sfx)

    out = args.out or os.path.join(os.path.dirname(video), 'commentary', f'{stem}-commentary.mp4')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    log('adding the audio track (video picture copied untouched)...')
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', video, '-i', mix_wav, '-map', '0:v:0', '-map', '1:a:0',
           '-c:v', 'copy', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k',
           '-t', f'{duration:.3f}', '-movflags', '+faststart', os.path.abspath(out)]
    run(cmd, cwd=work)
    log(f'✅ {out}')
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('videos', nargs='+', help='fight video(s) or a folder of them')
    ap.add_argument('--fight', help='fight log JSON (default: found from the id in the video name)')
    ap.add_argument('--voice-a', help='voice sample for commentator A, the caller (default: commentary/voice/a*.*)')
    ap.add_argument('--voice-b', help='voice sample for commentator B, the analyst (default: commentary/voice/b*.*)')
    ap.add_argument('--commentators', type=int, default=None, choices=[1, 2, 3],
                    help='booth size (default 2; 3 with --fast: adds C, an ex-fighter analyst; 3 needs --fast)')
    ap.add_argument('--out', help='output path (single video only)')
    ap.add_argument('--model', default='claude-opus-5-5', help='Claude model that writes the commentary')
    ap.add_argument('--style', default='Over-the-top hype like a championship boxing night, with witty jabs at the AIs.',
                    help='commentary style/persona, e.g. "Hinglish cricket commentator" or "deadpan nature documentary"')
    ap.add_argument('--crowd', type=float, default=1.0, help='crowd volume multiplier')
    ap.add_argument('--sfx', type=float, default=1.0, help='sound-effects volume multiplier')
    ap.add_argument('--reuse-script', action='store_true', help='reuse (your edited) .work/<video>/script.json')
    ap.add_argument('--device', help='torch device for TTS: mps, cpu or cuda')
    ap.add_argument('--script-only', action='store_true',
                    help='only write + print the commentary script (fast, light on memory; no voices, no video)')
    ap.add_argument('--pitch-a', type=float, default=None, help='commentator A depth in semitones (default -3; 0 with --fast)')
    ap.add_argument('--pitch-b', type=float, default=None, help='commentator B depth in semitones (default -5.5; 0 with --fast)')
    ap.add_argument('--fast', action='store_true',
                    help='Kokoro voices (~10x faster, no Whisper retries, crisp undeepened voices) instead of Chatterbox')
    args = ap.parse_args()
    if args.commentators is None:
        args.commentators = 3 if args.fast else 2
    if args.commentators == 3 and not args.fast:
        raise SystemExit('--commentators 3 needs --fast')
    if args.fast:   # fight-night booth: calm build-ups, explosive calls (commentary/styles/fight_night.txt)
        args.style = open(os.path.join(HERE, 'styles', 'fight_night.txt')).read() + '\nExtra tone: ' + args.style
        if args.commentators == 3:
            args.style += '\n' + open(os.path.join(HERE, 'styles', 'fight_night_third.txt')).read()
    if args.fast:   # Kokoro voices are already full-bodied: pitch-shifting/bass only blurs the words
        for sp in SPEAKERS.values():
            sp.update(pitch=0.0, warmth=0.0)
    if args.pitch_a is None:
        args.pitch_a = SPEAKERS['A']['pitch']
    if args.pitch_b is None:
        args.pitch_b = SPEAKERS['B']['pitch']

    videos = []
    for v in args.videos:
        if os.path.isdir(v):
            videos += sorted(os.path.join(v, f) for f in os.listdir(v)
                             if f.endswith('.mp4') and not f.endswith('-commentary.mp4'))
        else:
            videos.append(v)
    if not videos:
        raise SystemExit('no videos found')
    os.makedirs(WORK_ROOT, exist_ok=True)
    if args.script_only:
        for v in videos:
            process(v, args, None)
        return
    if args.fast:
        SPEAKERS['A'].update(pitch=args.pitch_a)
        SPEAKERS['B'].update(pitch=args.pitch_b)
        engine = FastVoice(SPEAKERS, os.path.join(WORK_ROOT, 'tts_cache'))
    else:
        SPEAKERS['A'].update(pitch=args.pitch_a, ref=prepare_reference(args.voice_a, WORK_ROOT, 'A'))
        SPEAKERS['B'].update(pitch=args.pitch_b, ref=prepare_reference(args.voice_b, WORK_ROOT, 'B')
                             if args.commentators == 2 else None)
        engine = Voice(SPEAKERS, os.path.join(WORK_ROOT, 'tts_cache'), args.device)
    for v in videos:
        process(v, args, engine)


if __name__ == '__main__':
    main()
