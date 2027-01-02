// GG Fight Bench: side-view fighting benchmark where each robot's moves come from an LLM brain.

// ---------- constants ----------
const { ARENA, MAX_HP, MAX_STAMINA, CHARACTERS, labelOf } = Engine;
const W = ARENA.W, WALL = ARENA.WALL;
// H, GROUND, S and ctx describe the view being drawn (arena or reel stage); see drawScene.
let H = 560, GROUND = 500;
let S = 1.4;   // robot draw scale: limb reach roughly matches the move ranges
const BASE_S = 1.4, BASE_GROUND = 500;
// Moves are looked up in each robot's own character table.
const moveOf = (r, a) => Engine.moveOf(r.character, a);
const isAttack = (r, a) => Engine.isAttackMove(moveOf(r, a));
const COLORS = [
  { main: '#3aa0ff', dark: '#1d5d9c', trim: '#cfe7ff', eye: '#7dffea' },
  { main: '#ff5a4e', dark: '#9c2a22', trim: '#ffd9d4', eye: '#fff07d' },
];
// Limb lengths (before the S scale)
const L = { torso: 62, upper: 34, fore: 32, thigh: 44, shin: 44, head: 28, blade: 62 };

// ---------- poses ----------
// Angles in degrees. Limbs: 0 = pointing down, +90 = pointing forward (toward opponent), 180 = up.
// Elbow/knee are relative to the upper segment. Torso: 0 = upright, + = lean forward.
// sw = sword angle relative to the front forearm (swordsman only).
const POSES = {
  guard:  { t: 13, sF: 38,  eF: 108, sB: 22,  eB: 116, hF: 34,  kF: -44, hB: -6,  kB: -34 },   // knees bent, weight forward
  punch:  { t: 16, sF: 92,  eF: 0,   sB: 10,  eB: 120, hF: 28,  kF: -14, hB: -26, kB: -4 },
  kick:   { t: -8, sF: 50,  eF: 90,  sB: -25, eB: 70,  hF: 92,  kF: -4,  hB: -6,  kB: -4 },
  kick2:  { t: -14,sF: 40,  eF: 90,  sB: -35, eB: 60,  hF: 125, kF: -2,  hB: -10, kB: -4 },
  sweep:  { t: 30, sF: 60,  eF: 70,  sB: -10, eB: 60,  hF: 86,  kF: 0,   hB: -60, kB: 120 },
  crouch: { t: 6,  sF: 150, eF: 75,  sB: 140, eB: 80,  hF: 95,  kF: -150,hB: 10,  kB: -140 },
  block:  { t: 6,  sF: 70,  eF: 115, sB: 60,  eB: 120, hF: 14,  kF: -12, hB: -20, kB: -8 },
  jump:   { t: 12, sF: 70,  eF: 80,  sB: 40,  eB: 90,  hF: 70,  kF: -110,hB: 30,  kB: -100 },
  hit:    { t: -18,sF: -45, eF: 30,  sB: -60, eB: 25,  hF: 30,  kF: -6,  hB: -28, kB: -4 },
  ko:     { t: -84,sF: -150,eF: 10,  sB: -140,eB: 20,  hF: 88,  kF: 0,   hB: 80,  kB: 4 },
  win:    { t: 0,  sF: 165, eF: 15,  sB: 155, eB: 20,  hF: 14,  kF: -4,  hB: -14, kB: -4 },
  jab:      { t: 10, sF: 85,  eF: 15,  sB: 25,  eB: 115, hF: 22,  kF: -12, hB: -20, kB: -6 },
  uppercut: { t: 4,  sF: 140, eF: 25,  sB: 10,  eB: 110, hF: 40,  kF: -60, hB: -30, kB: -20 },
  low_kick: { t: -2, sF: 45,  eF: 100, sB: -10, eB: 90,  hF: 58,  kF: -8,  hB: -8,  kB: -4 },
  high_kick:{ t: -20,sF: 40,  eF: 90,  sB: -40, eB: 60,  hF: 145, kF: 0,   hB: -8,  kB: -4 },
  jump_kick:{ t: -10,sF: 60,  eF: 80,  sB: -30, eB: 70,  hF: 95,  kF: 0,   hB: -40, kB: -95 },
  throw:    { t: 22, sF: 82,  eF: 25,  sB: 88,  eB: 20,  hF: 30,  kF: -20, hB: -30, kB: -6 },
  parry:    { t: 4,  sF: 100, eF: 75,  sB: 30,  eB: 110, hF: 20,  kF: -12, hB: -22, kB: -8 },
  low_block:{ t: 4,  sF: 55,  eF: 95,  sB: 45,  eB: 100, hF: 95,  kF: -150,hB: 10,  kB: -140 },
  dash:     { t: 30, sF: 60,  eF: 90,  sB: -30, eB: 80,  hF: 50,  kF: -40, hB: -45, kB: -30 },
  // wind-ups and extra keys for the attack timelines (ATTACKS below)
  jab_w:       { t: 2,  sF: 20,  eF: 125, sB: 15,  eB: 115, hF: 22,  kF: -14, hB: -18, kB: -8 },
  punch_w:     { t: -4, sF: 40,  eF: 110, sB: -10, eB: 120, hF: 20,  kF: -14, hB: -20, kB: -10 },
  cross:       { t: 24, sF: 25,  eF: 120, sB: 92,  eB: 0,   hF: 34,  kF: -20, hB: -38, kB: -2 },
  uppercut_w:  { t: 22, sF: 5,   eF: 80,  sB: 20,  eB: 115, hF: 45,  kF: -70, hB: -10, kB: -60 },
  uppercut_x:  { t: -6, sF: 160, eF: 20,  sB: 10,  eB: 115, hF: 10,  kF: -4,  hB: -12, kB: -4 },
  low_kick_w:  { t: -4, sF: 40,  eF: 105, sB: 15,  eB: 110, hF: 55,  kF: -95, hB: -12, kB: -6 },
  low_kick_x:  { t: -4, sF: 50,  eF: 95,  sB: -15, eB: 85,  hF: 58,  kF: -2,  hB: -6,  kB: -4 },
  kick_w:      { t: 2,  sF: 45,  eF: 100, sB: -10, eB: 90,  hF: 100, kF: -125,hB: -8,  kB: -4 },
  high_kick_w: { t: -6, sF: 50,  eF: 90,  sB: -40, eB: 60,  hF: 125, kF: -130,hB: -6,  kB: -4 },
  high_kick_x: { t: -24,sF: 30,  eF: 70,  sB: -50, eB: 40,  hF: 152, kF: 0,   hB: -6,  kB: -4 },
  sweep_w:     { t: 25, sF: 60,  eF: 40,  sB: -10, eB: 60,  hF: 95,  kF: -150,hB: 10,  kB: -140 },
  crouch_low:  { t: 15, sF: 10,  eF: 90,  sB: -20, eB: 80,  hF: 60,  kF: -110,hB: -10, kB: -100 },
  throw_reach: { t: 26, sF: 85,  eF: 10,  sB: 80,  eB: 15,  hF: 40,  kF: -30, hB: -40, kB: -4 },
  throw_pull:  { t: -10,sF: 60,  eF: 90,  sB: 50,  eB: 100, hF: 24,  kF: -14, hB: -24, kB: -8 },
  throw_toss:  { t: -35,sF: 150, eF: 20,  sB: 140, eB: 30,  hF: 30,  kF: -10, hB: -30, kB: -10 },
  backdash: { t: -14,sF: 50,  eF: 110, sB: 30,  eB: 110, hF: -10, kF: -20, hB: -35, kB: -10 },
};
const LUNGE = { hF: 48, kF: -38, hB: -45, kB: -5 };
const SQUAT = { hF: 95, kF: -150, hB: 10, kB: -140 };
const STANCE = { hF: 34, kF: -44, hB: -6, kB: -34 };   // fighting stance: knees bent over the toes
const SWORD_POSES = {
  guard:          { t: 12,  sF: 34,  eF: 70,  sw: 45,  sB: 15,  eB: 115, ...STANCE },
  block:          { t: 6,   sF: 70,  eF: 50,  sw: 60,  sB: 40,  eB: 120, ...STANCE },
  low_block:      { t: 4,   sF: 50,  eF: 40,  sw: 90,  sB: 40,  eB: 110, ...SQUAT },
  crouch:         { t: 10,  sF: 60,  eF: 70,  sw: 40,  sB: 140, eB: 80,  ...SQUAT },
  parry:          { t: 4,   sF: 95,  eF: 60,  sw: 20,  sB: 30,  eB: 110, ...STANCE },
  win:            { t: 0,   sF: 165, eF: 15,  sw: 0,   sB: 155, eB: 20,  hF: 14, kF: -4, hB: -14, kB: -4 },
  thrust:         { t: 20,  sF: 108, eF: 0,   sw: 0,   sB: -20, eB: 60,  ...LUNGE },
  slash_w:        { t: -10, sF: 170, eF: 30,  sw: 0,   sB: 30,  eB: 100, ...STANCE },
  slash:          { t: 18,  sF: 100, eF: 0,   sw: 10,  sB: -20, eB: 70,  hF: 40, kF: -25, hB: -35, kB: -5 },
  slash2:         { t: 10,  sF: 60,  eF: -20, sw: 0,   sB: 20,  eB: 90,  ...LUNGE },
  low_slash_w:    { t: 20,  sF: 10,  eF: 30,  sw: 0,   sB: 30,  eB: 90,  ...SQUAT },
  low_slash:      { t: 30,  sF: 80,  eF: 0,   sw: -10, sB: -20, eB: 60,  ...SQUAT },
  rising_slash_w: { t: 20,  sF: 20,  eF: 10,  sw: 0,   sB: 20,  eB: 90,  hF: 50, kF: -70, hB: -20, kB: -50 },
  rising_slash:   { t: -10, sF: 160, eF: 10,  sw: -10, sB: -20, eB: 60,  hF: 20, kF: -10, hB: -20, kB: -6 },
  overhead_slash_w:{ t: -15,sF: 185, eF: 40,  sw: 0,   sB: 60,  eB: 90,  ...STANCE },
  overhead_slash: { t: 28,  sF: 95,  eF: -15, sw: -10, sB: -20, eB: 60,  ...LUNGE },
  jump_slash:     { t: 20,  sF: 95,  eF: -15, sw: -10, sB: -20, eB: 60,  hF: 70, kF: -110, hB: 30, kB: -100 },
  shoulder_bash:  { t: 38,  sF: 10,  eF: 120, sw: 70,  sB: -10, eB: 120, ...LUNGE },
  thrust_w:       { t: -6,  sF: 10,  eF: 100, sw: -26, sB: 40,  eB: 100, ...STANCE },
  spin_mid:       { t: -10, sF: -30, eF: 80,  sw: 20,  sB: 60,  eB: 60,  ...STANCE },
  bash_w:         { t: -10, sF: 20,  eF: 120, sw: 70,  sB: 0,   eB: 100, ...STANCE },
};
// Attack timelines: [p, pose, how to move into it]. Each attack winds up, SNAPS into the strike (fast, with a
// small overshoot), is fully extended at the impact moment (p = 0.45), holds, then recovers to guard.
const ATTACKS = {
  jab:         [[0, 'guard'], [0.2, 'jab_w'], [0.36, 'jab', 'snap'], [0.56, 'jab'], [0.78, 'guard']],
  punch:       [[0, 'guard'], [0.22, 'punch_w'], [0.38, 'cross', 'snap'], [0.58, 'cross'], [0.82, 'guard']],
  uppercut:    [[0, 'guard'], [0.25, 'uppercut_w'], [0.41, 'uppercut_x', 'snap'], [0.6, 'uppercut_x'], [0.85, 'guard']],
  low_kick:    [[0, 'guard'], [0.2, 'low_kick_w'], [0.36, 'low_kick_x', 'snap'], [0.55, 'low_kick_x'], [0.8, 'guard']],
  kick:        [[0, 'guard'], [0.22, 'kick_w'], [0.38, 'kick', 'snap'], [0.58, 'kick'], [0.78, 'kick_w'], [0.92, 'guard']],
  high_kick:   [[0, 'guard'], [0.25, 'high_kick_w'], [0.41, 'high_kick_x', 'snap'], [0.6, 'high_kick_x'], [0.86, 'guard']],
  sweep:       [[0, 'guard'], [0.22, 'sweep_w'], [0.4, 'sweep', 'snap'], [0.6, 'sweep'], [0.86, 'guard']],
  double_kick: [[0, 'guard'], [0.12, 'kick_w'], [0.24, 'kick', 'snap'], [0.31, 'kick_w'], [0.43, 'kick2', 'snap'], [0.6, 'kick2'], [0.86, 'guard']],
  jump_kick:   [[0, 'guard'], [0.12, 'crouch_low'], [0.26, 'jump'], [0.41, 'jump_kick', 'snap'], [0.62, 'jump_kick'], [0.88, 'guard']],
  throw:       [[0, 'guard'], [0.25, 'throw_reach'], [0.38, 'throw_pull', 'snap'], [0.52, 'throw_toss', 'snap'], [0.66, 'throw_toss'], [0.88, 'guard']],
  thrust:         [[0, 'guard'], [0.22, 'thrust_w'], [0.38, 'thrust', 'snap'], [0.58, 'thrust'], [0.85, 'guard']],
  slash:          [[0, 'guard'], [0.22, 'slash_w'], [0.4, 'slash', 'snap'], [0.56, 'slash2'], [0.85, 'guard']],
  low_slash:      [[0, 'guard'], [0.22, 'low_slash_w'], [0.4, 'low_slash', 'snap'], [0.6, 'low_slash'], [0.86, 'guard']],
  rising_slash:   [[0, 'guard'], [0.22, 'rising_slash_w'], [0.4, 'rising_slash', 'snap'], [0.6, 'rising_slash'], [0.86, 'guard']],
  overhead_slash: [[0, 'guard'], [0.26, 'overhead_slash_w'], [0.42, 'overhead_slash', 'snap'], [0.62, 'overhead_slash'], [0.88, 'guard']],
  spin_slash:     [[0, 'guard'], [0.14, 'slash_w'], [0.27, 'slash', 'snap'], [0.34, 'spin_mid'], [0.43, 'slash2', 'snap'], [0.62, 'slash2'], [0.88, 'guard']],
  jump_slash:     [[0, 'guard'], [0.16, 'overhead_slash_w'], [0.42, 'jump_slash', 'snap'], [0.62, 'jump_slash'], [0.88, 'guard']],
  shoulder_bash:  [[0, 'guard'], [0.22, 'bash_w'], [0.38, 'shoulder_bash', 'snap'], [0.58, 'shoulder_bash'], [0.85, 'guard']],
};
// Extra height during some attacks (hops and leaps), in world px.
const ATTACK_LIFT = {
  jump_kick: (p) => Math.sin(clamp((p - 0.14) / 0.74, 0, 1) * Math.PI) * 120,
  jump_slash: (p) => Math.sin(clamp((p - 0.1) / 0.78, 0, 1) * Math.PI) * 115,
  uppercut: (p) => envelope(p, 0.3, 0.42, 0.56, 0.78) * 24,
  rising_slash: (p) => envelope(p, 0.3, 0.42, 0.6, 0.8) * 22,
  double_kick: (p) => envelope(p, 0.3, 0.43, 0.56, 0.8) * 36,
};
// Which fist or foot leaves a motion trail during each unarmed attack.
const TRAIL_LIMB = { jab: 'handF', punch: 'handB', uppercut: 'handF', low_kick: 'footF', kick: 'footF', high_kick: 'footF',
  sweep: 'footF', double_kick: 'footF', jump_kick: 'footF', throw: 'handF' };

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (t) => t * t * (3 - 2 * t);
const rad = (d) => (d * Math.PI) / 180;
function blend(a, b, t) {
  const o = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = lerp(a[k] ?? 0, b[k] ?? 0, t);
  return o;
}
// Rise to 1 by `up`, hold until `down`, fall back to 0 by `end`.
function envelope(p, start = 0.1, up = 0.32, down = 0.62, end = 0.92) {
  if (p <= start || p >= end) return 0;
  if (p < up) return ease((p - start) / (up - start));
  if (p <= down) return 1;
  return 1 - ease((p - down) / (end - down));
}
const poseFor = (r, name) => (r.character === 'swordsman' && SWORD_POSES[name]) || POSES[name] || POSES.guard;
// The pose tables are shared by every frame: freeze them so no caller can bend a stance for good.
for (const t of [POSES, SWORD_POSES]) Object.values(t).forEach(Object.freeze);
const snap = (t) => { const c = 1.6; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };   // fast, small overshoot

function timelinePose(r, keys, p) {
  let i = 0;
  while (i < keys.length - 1 && p >= keys[i + 1][0]) i++;
  if (i === keys.length - 1) return { ...poseFor(r, keys[i][1]) };   // a copy: callers adjust it (spin_slash), the pose table must stay untouched
  const [p0, from] = keys[i], [p1, to, how] = keys[i + 1];
  const t = clamp((p - p0) / (p1 - p0), 0, 1);
  return blend(poseFor(r, from), poseFor(r, to), how === 'snap' ? snap(t) : ease(t));
}

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('arena');
let ctx = canvas.getContext('2d');
let viewName = 'arena';   // which view is being drawn (keeps per-view trails apart)

// ---------- game state ----------
let robots = [];
let anim = null;            // current step animation
let fx = [];                // floating texts and sparks
let running = false, stopRequested = false;
let banner = null;
let card = null;            // intro/outro title card
let turnInfo = '';
let shake = { mag: 0, until: 0 };
let moveLimit = 24;
let suddenCap = 0;           // total move cap incl. sudden death (0 = regulation only)
let koFlash = 0;             // time of the KO flash
let models = {};
let settings = { cards: true, showcase: true, intro: '', outro: '', introSec: 3, outroSec: 3.5 };
const HITSTOP_MS = 110;
// Progress (0..1) of the current step animation, accounting for hit-stop freezes.
function animP(now) {
  if (!anim) return 0;
  if (anim.freezeUntil && now < anim.freezeUntil) return anim.freezeP;
  return clamp((now - anim.start - (anim.frozen || 0)) / anim.dur, 0, 1);
}

// One name per robot: the custom name if given, otherwise the model's name.
const modelName = (m) => models[m] || m;
function displayNames(sides) {
  const n = sides.map((s) => (s.alias || '').trim() || modelName(s.model));
  if (n[0] === n[1]) n[1] = `${n[1]} (2)`;   // mirror match: keep the two apart
  return n;
}

function makeRobot(i, side, name) {
  const character = CHARACTERS[side.character] ? side.character : 'brawler';
  return {
    i, model: side.model, alias: side.alias || '', name, color: COLORS[i], ...Engine.newFighter(i, character),
    plan: [], planIdx: -1, thought: '', thinking: false, history: [], cost: 0, brainMs: 0, endPose: null, trails: {},
    lastPlan: [], moveCounts: {}, stats: { dealt: 0, taken: 0, hits: 0, blocked: 0, dodged: 0, whiffs: 0, parried: 0 },
  };
}
const sideOf = (r) => ({ model: r.model, alias: r.alias, name: r.name, character: r.character });
const charName = (c) => (CHARACTERS[c] || CHARACTERS.brawler).name;

const facingOf = (r) => (r.i === 0 ? Math.sign(robots[1].x - r.x) : Math.sign(robots[0].x - r.x)) || (r.i === 0 ? 1 : -1);

// ---------- brain (LLM) ----------
const pctOf = (v) => `${Math.round(v * 100)}%`;

function describeState(r, turn, steps, movesUsed, maxMoves) {
  const o = robots[1 - r.i];
  const dist = Math.round(Math.abs(r.x - o.x));
  const myBack = Math.round(r.x < o.x ? r.x - WALL : W - WALL - r.x);
  const oppBack = Math.round(o.x < r.x ? o.x - WALL : W - WALL - o.x);
  const lead = r.hp - o.hp;
  const reach = (c) => {
    const attacks = Engine.attacksOf(c), range = (a) => Engine.moveOf(c, a).range;
    return {
      inRange: attacks.filter((a) => dist <= range(a)),
      outRange: attacks.filter((a) => dist > range(a)).map((a) => `${a} (needs ${dist - range(a)}px closer)`),
    };
  };
  const mine = reach(r.character), theirs = reach(o.character);
  const status = (x) => (x.status === 'down' ? 'KNOCKED DOWN: next step is spent getting up'
    : x.status === 'stunned' ? 'STUNNED: next step is lost' : 'ready');
  const lines = [
    `You are a ${charName(r.character)}. Your opponent is a ${charName(o.character)}. Planning turn ${turn}.`,
    movesUsed < maxMoves
      ? `MOVES: ${maxMoves} regular moves per robot. ${movesUsed} done, ${maxMoves - movesUsed} remaining before SUDDEN DEATH.`
      : `SUDDEN DEATH: all damage is doubled and the fight goes on until a KO. ${Math.max(0, suddenCap - movesUsed)} extra moves at most; only then does the higher HP win.`,
    '',
    'SCORE',
    `- Your HP: ${r.hp}/${MAX_HP}. Opponent HP: ${o.hp}/${MAX_HP}.`,
    `- ${lead > 0 ? `You lead by ${lead} HP` : lead < 0 ? `You trail by ${-lead} HP` : 'HP is tied'}.`,
    `- Damage you dealt: ${r.stats.dealt} (${r.stats.hits} clean hits, ${r.stats.blocked} blocked, ${r.stats.dodged} dodged, ${r.stats.whiffs} whiffs, ${r.stats.parried} parried). Damage you took: ${r.stats.taken}.`,
    '',
    'STAMINA AND STATUS',
    `- You: stamina ${r.stamina}/${MAX_STAMINA} — your attacks currently do ${pctOf(Engine.powerAt(r.stamina))} damage and ${pctOf(Engine.chipAt(r.stamina))} of a blocked attack leaks through your guard. Status: ${status(r)}.`,
    `- Opponent: stamina ${o.stamina}/${MAX_STAMINA} — their attacks currently do ${pctOf(Engine.powerAt(o.stamina))} damage and ${pctOf(Engine.chipAt(o.stamina))} leaks through their guard. Status: ${status(o)}.`,
    '',
    'POSITIONS (arena x from 60 to 940)',
    `- You are at x=${Math.round(r.x)}, the opponent is at x=${Math.round(o.x)}; the opponent is to your ${o.x > r.x ? 'right' : 'left'}.`,
    `- Distance between you: ${dist}px.`,
    `- Your attacks in range right now (if nobody moves): ${mine.inRange.length ? mine.inRange.join(', ') : 'none'}.`,
    `- Your attacks out of range: ${mine.outRange.length ? mine.outRange.join(', ') : 'none'}.`,
    `- Opponent attacks that can reach you right now: ${theirs.inRange.length ? theirs.inRange.join(', ') : 'none'}.`,
    `- Room behind you before the wall: ${myBack}px${myBack < 40 ? ' (YOU ARE CORNERED)' : ''}. Room behind the opponent: ${oppBack}px${oppBack < 40 ? ' (OPPONENT IS CORNERED)' : ''}.`,
  ];
  if (o.lastPlan.length) {
    lines.push('', 'OPPONENT TENDENCIES');
    lines.push(`- Opponent's moves last turn, in order: ${o.lastPlan.join(', ')}.`);
    if (o.lastShout) lines.push(`- Opponent shouted last turn: "${o.lastShout}"`);
    if (r.shouts && r.shouts.length) lines.push(`- Your own earlier shouts (say something new): ${r.shouts.slice(-6).map((x) => `"${x}"`).join(', ')}.`);
    const counts = Object.entries(o.moveCounts).sort((a, b) => b[1] - a[1]).map(([m, c]) => `${m} x${c}`);
    lines.push(`- Opponent's move usage so far: ${counts.join(', ')}.`);
  }
  const recent = r.history.slice(-Math.max(6, steps * 3));
  if (recent.length) {
    lines.push('', 'RECENT STEPS (oldest first):');
    for (const h of recent) lines.push(`- ${h}`);
  } else {
    lines.push('', 'This is the opening turn; nobody has moved yet.');
  }
  lines.push('', 'Goal: knock the opponent out (0 HP). No points win at the end of the regular moves: sudden death (double damage) until a KO.');
  return lines.join('\n');
}

async function askBrain(r, turn, steps, movesUsed, maxMoves) {
  r.thinking = true;
  renderBrainPanel(r);
  const t0 = performance.now();
  const state = describeState(r, turn, steps, movesUsed, maxMoves);
  $(`ctx${r.i + 1}`).textContent = state;
  let res;
  try {
    const resp = await fetch('/api/brain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: r.model, steps, state, character: r.character, opponent: robots[1 - r.i].character }),
    });
    res = await resp.json();
  } catch (e) {
    res = { moves: Array(steps).fill('block'), thought: `(network error: ${e.message})`, error: true };
  }
  r.thinking = false;
  r.plan = res.moves;
  r.planIdx = -1;
  r.thought = res.thought;
  r.shout = res.shout || '';
  r.cost += res.cost || 0;
  r.brainMs += performance.now() - t0;
  renderBrainPanel(r, res);
  return { ...res, state };
}

// ---------- UI panels ----------
function renderBrainPanel(r, res) {
  const n = r.i + 1;
  $(`brainTitle${n}`).textContent = r.name;
  $(`brainTitle${n}`).style.color = r.color.main;
  if (res) {
    const bits = [];
    if (res.ms) bits.push(`${(res.ms / 1000).toFixed(1)}s`);
    if (r.cost) bits.push(`$${r.cost.toFixed(4)} total`);
    if (res.invalid) bits.push(`${res.invalid} invalid move(s) replaced`);
    $(`brainMeta${n}`).textContent = bits.join(' · ');
  }
  const plan = $(`plan${n}`);
  plan.innerHTML = '';
  r.plan.forEach((m, k) => {
    const c = document.createElement('span');
    c.className = 'chip' + (k < r.planIdx ? ' done' : k === r.planIdx ? ' now' : '');
    c.textContent = labelOf(m, r.character);
    plan.appendChild(c);
  });
  const th = $(`thought${n}`);
  th.className = 'thought' + (r.thinking ? ' thinking' : '');
  th.textContent = r.thinking ? 'Thinking…' : r.thought ? `“${r.thought}”` : '';
  $(`shout${n}`).textContent = !r.thinking && r.shout ? `🗯 ${r.shout}` : '';
}

function log(text, cls) {
  const li = document.createElement('li');
  li.textContent = text;
  if (cls) li.className = cls;
  const el = $('log');
  el.appendChild(li);
  el.scrollTop = el.scrollHeight;
}

async function loadLeaderboard() {
  const { stats, names } = await (await fetch('/api/leaderboard')).json();
  const rows = Object.entries(stats).sort((a, b) => b[1].wins / b[1].fights - a[1].wins / a[1].fights || b[1].fights - a[1].fights);
  const label = (key) => { const [m, c] = key.split('|'); return `${names[m] || m} · ${charName(c)}`; };
  $('board').querySelector('tbody').innerHTML = rows.length
    ? rows.map(([k, s]) => `<tr><td>${label(k)}</td><td>${s.fights}</td><td>${s.wins}</td><td>${s.losses}</td><td>${s.draws}</td><td>${s.kos}</td>
        <td>${Math.round((100 * s.wins) / s.fights)}%</td><td>${(s.dmgDealt / s.fights).toFixed(1)}</td>
        <td>${(s.moves / s.fights).toFixed(1)}</td><td>${s.kos ? (s.koMoves / s.kos).toFixed(1) : '–'}</td><td>$${s.cost.toFixed(3)}</td></tr>`).join('')
    : '<tr><td colspan="11">No fights yet.</td></tr>';
}

// ---------- moves reference tab ----------
function renderMovesTab() {
  const groups = [['Movement', ['move']], ['Defence', ['guard', 'duck', 'parry']], ['Other', ['idle']], ['Attacks', ['attack', 'throw']]];
  const row = (c, a) => {
    const m = Engine.moveOf(c, a);
    const atk = Engine.isAttackMove(m);
    return `<tr><td><code>${a}</code></td><td>${m.label}</td><td>${atk ? m.h : '–'}</td><td>${atk ? m.range : '–'}</td><td>${atk ? m.dmg : '–'}</td><td>${atk ? m.speed : '–'}</td><td>${m.cost}</td><td>${atk ? m.note || '' : m.desc}</td></tr>`;
  };
  const chars = Object.entries(CHARACTERS).map(([id, c]) => {
    const body = groups.map(([title, kinds]) => {
      const list = Engine.movesOf(id).filter((a) => kinds.includes(Engine.moveOf(id, a).kind));
      return `<tr class="group"><td colspan="8">${title}</td></tr>${list.map((a) => row(id, a)).join('')}`;
    }).join('');
    return `<div class="move-card">
      <h3>${c.name}</h3><p class="hint">${c.desc} ${Engine.movesOf(id).length} moves.</p>
      <table><thead><tr><th>Move</th><th>Label</th><th>Height</th><th>Range</th><th>Damage</th><th>Speed</th><th>Stamina</th><th>Notes</th></tr></thead>
      <tbody>${body}</tbody></table>
    </div>`;
  }).join('');
  const rules = Engine.rulesText('brawler', 'swordsman').split('\nRULES\n')[1];
  $('movesRef').innerHTML = `${chars}
    <div class="move-card"><h3>Rules (exactly what the brains are told)</h3><pre class="rules">${rules}</pre></div>`;
}

// ---------- fight loop ----------
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const stepMs = () => parseInt($('speed').value, 10) || 750;   // a URL speed that isn't a menu option leaves the select empty

function playStep(result, dur = stepMs()) {
  const t0 = performance.now();   // stale floating texts from the previous step go away
  fx = fx.filter((e) => e.kind !== 'text' || t0 - e.born <= 350);
  for (let i = 0; i < 2; i++) {
    const m = moveOf(robots[i], result.acts[i]);
    if (m && m.kind === 'move') Sfx.play(m.air ? 'jump' : 'step');
  }
  return new Promise((resolve) => {
    anim = { result, start: performance.now(), dur, hitFired: false, swingFired: false, resolve };
  });
}

// Sound + visual feedback at the moment attacks land.
function applyHitFx(result) {
  const now = performance.now();
  const Y = (off) => GROUND - off * S;
  const imp = anim && anim.impact;
  for (const e of result.events) {
    const who = e.on ?? e.by;
    const h = e.h || e.height;
    const fDef = facingAt(result, who);
    // where the strike met its target (staged contact point), else a point in front of the defender
    const c = imp && imp.contacts.find((ct) => ct.ev === e);
    const cdx = (dflt) => (c ? c.dxU * BASE_S : fDef * dflt);
    const y = c ? BASE_GROUND - c.hU * BASE_S : h === 'high' ? Y(150) : h === 'low' ? Y(25) : h === 'overhead' ? Y(175) : Y(105);
    const atkColor = e.by !== undefined ? robots[e.by].color.main : '#fff';
    const sword = e.weapon === 'sword';
    if (e.type === 'hit') {
      const big = e.dmg >= 15;
      const tag = e.antiAir ? 'ANTI-AIR!' : e.counter ? 'COUNTER HIT!' : big ? 'SMASH!' : 'HIT!';
      robots[who].flashUntil = now + 260 + HITSTOP_MS;
      addBurst(who, cdx(30), y, big ? '#fff07d' : '#ffffff', big ? 80 : 56);
      addSpark(who, cdx(30), y, sword ? '#ff6b6b' : e.counter || e.antiAir ? '#fff07d' : '#ffffff', big ? 44 : 26);
      if (sword) addSlashMark(who, cdx(0), y, fDef);
      addText(who, 0, Y(225), `-${e.dmg}${e.power !== undefined && e.power < 0.85 ? `  TIRED ${pctOf(e.power)}` : ''}`, '#ff5a5a', big ? 50 : 40);
      addText(who, 0, Y(262), `${labelOf(e.move, robots[e.by].character)} · ${tag}`, atkColor, 24);
      shake = { mag: Math.min(14, 3 + e.dmg * 0.5), until: now + 260 };
      if (anim && !anim.freezeUntil) { anim.freezeP = animP(now); anim.freezeUntil = now + HITSTOP_MS; anim.frozen = (anim.frozen || 0) + HITSTOP_MS; }
      Sfx.play(e.move === 'throw' ? 'throw' : 'hit', { dmg: e.dmg, sword });
    } else if (e.type === 'block') {
      const steel = e.defWeapon === 'sword' || sword;
      robots[who].shieldUntil = now + 450;
      addRing(who, cdx(50), y, steel ? '#ffe9a0' : '#6fc3ff', steel ? 60 : 80);
      addSpark(who, cdx(55), y, steel ? '#ffe9a0' : '#9fd8ff', steel ? 34 : 18);
      if (steel) addBurst(who, cdx(55), y, '#fff7d6', 40);
      addText(who, 0, Y(235), `BLOCKED  -${e.dmg}${e.leak !== undefined && e.leak > 0.3 ? '  (TIRED GUARD)' : ''}`, '#6fc3ff', 32);
      // a short freeze on the clash so the blades visibly meet
      if (steel && anim && !anim.freezeUntil) { anim.freezeP = animP(now); anim.freezeUntil = now + 80; anim.frozen = (anim.frozen || 0) + 80; }
      Sfx.play('block', { sword: steel });
    } else if (e.type === 'parry') {
      robots[who].parryUntil = now + 500;
      addRing(who, cdx(40), y, '#c38bff', 120);
      addRing(who, cdx(40), y, '#ffffff', 70);
      addSpark(who, cdx(40), y, '#e9d6ff', 30);
      addText(who, 0, Y(235), 'PARRY!', '#c38bff', 42);
      shake = { mag: 6, until: now + 200 };
      if (anim && !anim.freezeUntil) { anim.freezeP = animP(now); anim.freezeUntil = now + 90; anim.frozen = (anim.frozen || 0) + 90; }
      Sfx.play('parry');
    } else if (e.type === 'dodge') {
      const overhead = h === 'high';
      addWhoosh(who, 0, overhead ? Y(170) : GROUND - 20, fDef);
      addText(who, 0, Y(235), overhead ? 'DUCKED!' : 'EVADED!', '#7dff9a', 34);
      Sfx.play('whoosh');
    } else if (e.type === 'tech') {
      addRing(e.by, 0, Y(110), '#ffb347', 60);
      addText(e.by, 0, Y(240), 'THROW TECH', '#ffb347', 24);
      Sfx.play('block');
    } else if (e.type === 'splat') {
      addBurst(who, 0, Y(120), '#ff9d3c', 90);
      addText(who, 0, Y(270), `WALL SPLAT -${e.dmg}`, '#ff9d3c', 28);
      shake = { mag: 16, until: now + 320 };
      Sfx.play('splat');
    } else if (e.type === 'interrupt') {
      addText(e.by, 0, Y(240), 'INTERRUPTED', '#ffb347', 22);
    } else if (e.type === 'whiff') {
      addText(e.by, 0, Y(240), 'MISS', '#8a91a6', 22);
      Sfx.play('miss');
    }
  }
  for (let i = 0; i < 2; i++) {
    if (result.after && result.after[i].status === 'down' && result.events.some((e) => e.type === 'hit' && e.on === i)) {
      addText(i, 0, Y(282), 'KNOCKDOWN!', '#ffd34e', 34);
      Sfx.play('knockdown');
    }
  }
}
const facingAt = (result, i) => Math.sign(result.x1[1 - i] - result.x1[i]) || 1;

function recordHistory(result, stepNo) {
  for (let i = 0; i < 2; i++) {
    const r = robots[i];
    r.moveCounts[result.acts[i]] = (r.moveCounts[result.acts[i]] || 0) + 1;
    r.stats.taken += result.dmg[i];
    r.stats.dealt += result.dmg[1 - i];
  }
  for (const e of result.events) {
    const s = robots[e.by].stats;
    if (e.type === 'hit') s.hits++;
    else if (e.type === 'block') s.blocked++;
    else if (e.type === 'dodge') s.dodged++;
    else if (e.type === 'whiff') s.whiffs++;
    if (e.type === 'parry') robots[e.on].stats.parried++;
  }
  for (let i = 0; i < 2; i++) {
    const j = 1 - i;
    const did = (k, who) => (result.planned && result.planned[k] !== result.acts[k] ? `${who} planned ${result.planned[k]} but was ${result.acts[k]}` : `${who} ${result.acts[k]}`);
    const parts = [`Step ${stepNo} (distance at strike ${result.dist}px): ${did(i, 'you')}, ${did(j, 'opponent')}.`];
    if (result.outcome[i]) parts.push(`Your ${result.acts[i]} ${result.outcome[i]}.`);
    if (result.outcome[j]) parts.push(`Their ${result.acts[j]} ${result.outcome[j]}.`);
    if (result.events.find((e) => e.type === 'parry' && e.on === i)) parts.push('You parried them; they are stunned next step.');
    parts.push(`Distance now ${Math.round(Math.abs(result.x2[0] - result.x2[1]))}px; you HP ${robots[i].hp}, stamina ${robots[i].stamina} / them HP ${robots[j].hp}, stamina ${robots[j].stamina}.`);
    robots[i].history.push(parts.join(' '));
  }
}

function startMatch(sides) {
  const names = displayNames(sides);
  robots = [makeRobot(0, sides[0], names[0]), makeRobot(1, sides[1], names[1])];
  fx = []; anim = null; banner = null;
  robots.forEach((r) => { renderBrainPanel(r, {}); $(`ctx${r.i + 1}`).textContent = 'Nothing yet.'; });
  log(robots.map((r) => r.name).join(' vs '), 'turn');
}

// Before the bell: both fighters stand apart and show off their three flashiest moves, each named on the floor.
// Display only — nothing here touches the fight or its record.
const SHOWCASE = { brawler: ['jump_kick', 'double_kick', 'high_kick'], swordsman: ['spin_slash', 'jump_slash', 'overhead_slash'] };
const showcaseMoves = (r) => (SHOWCASE[r.character] || Engine.attacksOf(r.character).slice(0, 3)).filter((a) => moveOf(r, a));
async function showcase() {
  const lists = robots.map(showcaseMoves);
  const n = Math.max(...lists.map((l) => l.length));
  turnInfo = 'MOVE SET';
  robots.forEach((r, i) => Object.assign(r, { plan: lists[i], thought: '', shout: '' }));
  for (let k = 0; k < n && !stopRequested; k++) {
    robots.forEach((r) => { r.planIdx = k; renderBrainPanel(r); });
    const acts = lists.map((l) => l[k] || 'wait'), xs = robots.map((r) => r.x);
    await playStep({ acts, planned: acts, x0: xs, x1: xs, x2: xs, dmg: [0, 0], events: [], outcome: ['', ''], interrupted: [false, false] },
      Math.max(stepMs(), 750));
  }
  robots.forEach((r) => { Object.assign(r, { plan: [], planIdx: -1 }); renderBrainPanel(r); });
  turnInfo = '';
}

async function fightIntro() {
  if (settings.showcase !== false) await showcase();
  banner = { text: 'ROUND 1', sub: 'FIGHT!', until: performance.now() + 1500 };
  Sfx.play('bell');
}

function logTurn(turn) {
  log(`Turn ${turn} — ${robots[0].name}: [${robots[0].plan.join(', ')}]  ${robots[1].name}: [${robots[1].plan.join(', ')}]`, 'turn');
  // the two shouts come one after the other (who goes first alternates by turn), like a reply
  const first = turn % 2 ? 0 : 1;
  [first, 1 - first].filter((i) => robots[i].shout).forEach((i, k) => {
    const r = robots[i];
    log(`${r.name} shouts: "${r.shout}"`, 'shout');
    fx.push({ kind: 'shout', who: r.i, text: r.shout, born: performance.now() + k * 550, life: 2200 });
  });
}

// Animate one resolved step, then apply it. Returns true on KO.
async function playAndApply(result, stepIdx, stepNo) {
  robots.forEach((r) => { r.planIdx = stepIdx; renderBrainPanel(r); });
  turnInfo = stepNo > moveLimit ? `SUDDEN DEATH · 2× DAMAGE` : `MOVE ${stepNo}/${moveLimit}`;
  await playStep(result);
  robots.forEach((r, i) => {
    if (result.after) { const { x, hp, status, stamina } = result.after[i]; Object.assign(r, { x, hp, status, stamina: stamina ?? MAX_STAMINA }); }
    else { r.x = result.x2[i]; r.hp = Math.max(0, r.hp - result.dmg[i]); }   // replays of the oldest fights
  });
  recordHistory(result, stepNo);
  const desc = [0, 1].map((i) => `${robots[i].name} ${result.acts[i]}${result.outcome[i] ? ' → ' + result.outcome[i] : ''}`).join(' | ');
  log(`${desc}  [HP ${robots[0].hp}–${robots[1].hp}]`, result.dmg.some((d) => d >= 10) ? 'big' : '');
  return robots.some((r) => r.hp <= 0);
}

function finishMatch(ko) {
  robots.forEach((r) => { r.planIdx = r.plan.length; renderBrainPanel(r); });
  let winner = 'draw';
  if (robots[0].hp !== robots[1].hp) winner = robots[0].hp > robots[1].hp ? 'p1' : 'p2';
  const wi = winner === 'p1' ? 0 : winner === 'p2' ? 1 : -1;
  if (wi >= 0) {
    robots[wi].endPose = 'win';
    robots[1 - wi].endPose = robots[1 - wi].hp <= 0 ? 'ko' : 'hit';
  }
  const final = wi >= 0
    ? { text: ko ? 'K.O.!' : 'DECISION', sub: `${robots[wi].name} WINS${ko ? '' : ' ON HP'}`, until: Infinity, color: robots[wi].color.main }
    : { text: 'DRAW', sub: 'Equal HP', until: Infinity };
  Sfx.play(ko ? 'ko' : 'decision');
  if (ko) {   // white flash on the knockout blow, let it land, then the banner
    koFlash = performance.now();
    banner = null;
    setTimeout(() => { banner = final; }, 700);
  } else banner = final;
  log(`${final.text} ${final.sub}`, 'turn');
  return winner;
}

function suddenBanner() {
  banner = { text: 'SUDDEN DEATH', sub: 'NO DECISION · DOUBLE DAMAGE · FIGHT TO THE KO', until: performance.now() + 1800, color: '#ff5a3c' };
  Sfx.play('impact');
}

async function runFight(sides, steps, maxMoves) {
  startMatch(sides);
  moveLimit = maxMoves;
  await fightIntro();
  const record = { at: new Date().toISOString(), steps, maxMoves, p1: sideOf(robots[0]), p2: sideOf(robots[1]), turns: [] };
  const fightId = await saveRecord(null, record);
  let stepNo = 0;
  let ko = false;

  suddenCap = maxMoves + Math.max(steps * 2, Math.round(maxMoves / 2));
  record.suddenDeath = { at: maxMoves, cap: suddenCap, dmgMult: 2 };
  for (let turn = 1; stepNo < suddenCap && !ko && !stopRequested; turn++) {
    if (stepNo >= maxMoves && stepNo < maxMoves + steps) suddenBanner();
    turnInfo = stepNo >= maxMoves ? 'SUDDEN DEATH · 2× DAMAGE' : `MOVE ${stepNo}/${maxMoves}`;
    const brains = await Promise.all(robots.map((r) => askBrain(r, turn, steps, stepNo, maxMoves)));
    if (stopRequested) break;
    const turnRec = { turn, brains, results: [] };
    record.turns.push(turnRec);
    logTurn(turn);

    for (let s = 0; s < steps && !ko && !stopRequested && stepNo < suddenCap; s++) {
      const sd = stepNo >= maxMoves;
      const result = Engine.resolveStep(robots, [robots[0].plan[s], robots[1].plan[s]], { dmgMult: sd ? 2 : 1 });
      if (sd) result.sudden = true;
      turnRec.results.push(result);
      ko = await playAndApply(result, s, ++stepNo);
    }
    robots.forEach((r) => { r.lastPlan = r.plan.slice(); r.lastShout = r.shout; if (r.shout) (r.shouts = r.shouts || []).push(r.shout); });
    saveRecord(fightId, record);
  }

  if (stopRequested) {
    robots.forEach((r) => { r.thinking = false; renderBrainPanel(r); });
    banner = { text: 'STOPPED', until: Infinity };
    await saveRecord(fightId, { ...record, stopped: true });
    loadReplays();
    return null;
  }

  const winner = finishMatch(ko);
  const final = (r) => ({ ...sideOf(r), hp: r.hp, cost: r.cost, brainMs: Math.round(r.brainMs) });
  record.result = { winner, ko, steps, maxMoves, stepsPlayed: stepNo, suddenDeath: stepNo > maxMoves, p1: final(robots[0]), p2: final(robots[1]) };
  await saveRecord(fightId, record);
  loadLeaderboard();
  loadReplays();
  return record;
}

// Create (id null) or update a saved fight. Returns the fight id.
async function saveRecord(id, record) {
  try {
    const resp = await fetch(id ? `/api/fights/${id}` : '/api/fights', {
      method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record),
    });
    return id || (await resp.json()).id;
  } catch (e) {
    log(`Could not save fight: ${e.message}`, 'big');
    return id;
  }
}

function setBusy(busy) {
  running = busy;
  $('fightBtn').disabled = busy; $('stopBtn').disabled = !busy; $('stopReplayBtn').disabled = !busy;
  document.querySelectorAll('.play-btn').forEach((b) => (b.disabled = busy));
}

const uiSides = () => [
  { model: $('model1').value, alias: $('name1').value.trim(), character: $('char1').value },
  { model: $('model2').value, alias: $('name2').value.trim(), character: $('char2').value },
];

async function startSeries() {
  if (running) return;
  Sfx.resume();
  setBusy(true); stopRequested = false;
  $('log').innerHTML = '';
  const steps = clamp(parseInt($('steps').value, 10) || 3, 1, 5);
  const maxTurns = clamp(parseInt($('maxTurns').value, 10) || 8, 1, 50);
  const maxMoves = maxTurns * steps;   // total moves per robot
  const series = clamp(parseInt($('series').value, 10) || 1, 1, 50);
  const sides = uiSides();
  for (let f = 0; f < series && !stopRequested; f++) {
    // Swap starting sides each fight so neither brain keeps the P1 slot advantage.
    await runFight(f % 2 === 1 ? [sides[1], sides[0]] : sides, steps, maxMoves);
    if (f < series - 1 && !stopRequested) await sleep(2500);
  }
  setBusy(false);
}

// ---------- replays ----------
async function loadReplays() {
  const { fights } = await (await fetch('/api/fights')).json();
  const name = (m) => models[m] || m;
  const who = (p, n) => `${n} · ${charName(p.character)}`;
  $('replayList').querySelector('tbody').innerHTML = fights.length
    ? fights.map((f) => {
        const names = displayNames([f.p1, f.p2]);
        const w = f.winner === 'p1' ? 0 : f.winner === 'p2' ? 1 : -1;
        return `<tr><td>${new Date(f.at).toLocaleString()}</td>
          <td style="color:var(--p1)">${who(f.p1, names[0])}</td>
          <td style="color:var(--p2)">${who(f.p2, names[1])}</td>
          <td>${f.status !== 'finished' ? `<em>${f.status}</em>` : w >= 0 ? `${names[w]}${f.ko ? ' · KO' : ''}` : 'Draw'}</td>
          <td>${f.p1.hp}–${f.p2.hp}</td><td>${f.stepsPlayed}${f.maxMoves ? `/${f.maxMoves}` : ''}</td>
          <td><button class="play-btn" data-id="${f.id}" ${running ? 'disabled' : ''}>▶ Play</button></td></tr>`;
      }).join('')
    : '<tr><td colspan="7">No saved fights yet. Fights are saved automatically.</td></tr>';
}

async function runReplay(record) {
  startMatch([record.p1, record.p2]);
  await fightIntro();
  await sleep(1400);
  let stepNo = 0;
  let ko = false;
  moveLimit = record.maxMoves || record.maxTurns * record.steps;   // older fights stored a turn limit
  for (const t of record.turns) {
    if (stopRequested) break;
    const sdAt = record.suddenDeath ? record.suddenDeath.at : Infinity;
    if (stepNo >= sdAt && stepNo < sdAt + (record.steps || 3)) suddenBanner();
    turnInfo = stepNo >= sdAt ? 'SUDDEN DEATH · 2× DAMAGE' : `MOVE ${stepNo}/${moveLimit}`;
    robots.forEach((r) => { r.thinking = true; renderBrainPanel(r); });
    await sleep(Math.min(900, stepMs() * 1.2));
    robots.forEach((r, i) => {
      const b = t.brains[i];
      Object.assign(r, { thinking: false, plan: b.moves, planIdx: -1, thought: b.thought, shout: b.shout || '' });
      r.cost += b.cost || 0;
      if (b.state) $(`ctx${i + 1}`).textContent = b.state;
      renderBrainPanel(r, b);
    });
    logTurn(t.turn);
    for (let s = 0; s < t.results.length && !stopRequested; s++) {
      ko = await playAndApply(t.results[s], s, ++stepNo);
    }
    robots.forEach((r) => { r.lastPlan = r.plan.slice(); r.lastShout = r.shout; });
  }
  if (stopRequested) { banner = { text: 'STOPPED', until: Infinity }; return; }
  if (!record.result) { banner = { text: 'UNFINISHED', sub: 'This fight was stopped before the end', until: Infinity }; return; }
  finishMatch(ko);
}

// ---------- intro / outro cards ----------
const DEFAULT_INTRO = 'I made two AIs fight each other.\n{p1} vs {p2}';
const DEFAULT_OUTRO = '{winner} wins {result}!\n{score}\nWho should fight next? 👇';

// Placeholder values (and their colours) for one fight.
function cardVars(record) {
  const nm = displayNames([record.p1, record.p2]);
  const res = record.result;
  const win = res && res.winner === 'p1' ? 0 : res && res.winner === 'p2' ? 1 : -1;
  const hp = res ? [res.p1.hp, res.p2.hp] : ['?', '?'];
  return {
    p1: [nm[0], COLORS[0].main], p2: [nm[1], COLORS[1].main],
    n1: [nm[0], COLORS[0].main], n2: [nm[1], COLORS[1].main],   // older templates
    c1: [charName(record.p1.character), COLORS[0].main], c2: [charName(record.p2.character), COLORS[1].main],
    winner: win >= 0 ? [nm[win], COLORS[win].main] : ['Nobody', '#ffd34e'],
    loser: win >= 0 ? [nm[1 - win], COLORS[1 - win].main] : ['Nobody', '#ffd34e'],
    score: [`${hp[0]} – ${hp[1]} HP`, '#ffd34e'],
    moves: [String(res ? res.stepsPlayed : ''), '#ffd34e'],
    result: [!res ? '' : res.winner === 'draw' ? '(draw)' : res.ko ? (res.suddenDeath ? 'by KO in SUDDEN DEATH' : 'by KO') : 'on points', '#ffd34e'],
    cost: [res ? `Brain bill: ${nm[0]} $${(res.p1.cost || 0).toFixed(2)} · ${nm[1]} $${(res.p2.cost || 0).toFixed(2)}` : '', '#9aa3b8'],
  };
}

// Turn template text into lines of coloured segments.
function buildCard(text, vars, durMs) {
  const lines = text.split('\n').map((line) => {
    const segs = [];
    let last = 0;
    line.replace(/\{(\w+)\}/g, (m, key, idx) => {
      if (idx > last) segs.push({ text: line.slice(last, idx), color: '#ffffff' });
      segs.push(vars[key] ? { text: vars[key][0], color: vars[key][1] } : { text: m, color: '#ffffff' });
      last = idx + m.length;
      return m;
    });
    if (last < line.length) segs.push({ text: line.slice(last), color: '#ffffff' });
    return segs;
  });
  return { lines, start: performance.now(), dur: durMs };
}

function drawCard(c, w, h, now) {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  const lines = card.lines.filter((l) => l.length);
  const size = Math.round(w / 15);
  const gap = size * 1.45;
  c.font = `900 ${size}px system-ui`;
  const fits = (segs) => segs.reduce((s, g) => s + c.measureText(g.text).width, 0);
  let y = h / 2 - ((lines.length - 1) * gap) / 2 + size * 0.35;
  lines.forEach((segs, k) => {
    const t = clamp((now - card.start - k * 380) / 450, 0, 1);   // each line fades and slides in
    let fsize = size;
    c.font = `900 ${fsize}px system-ui`;
    while (fits(segs) > w * 0.88 && fsize > 18) { fsize -= 2; c.font = `900 ${fsize}px system-ui`; }
    let x = w / 2 - fits(segs) / 2;
    c.globalAlpha = ease(t);
    c.textAlign = 'left';
    for (const g of segs) {
      c.fillStyle = g.color;
      c.fillText(g.text, x, y + (1 - ease(t)) * 30);
      x += c.measureText(g.text).width;
    }
    y += gap;
  });
  c.globalAlpha = 1;
}

async function showCard(text, sec, record, withCost = false) {
  if (withCost && record.result && !text.includes('{cost}')) text += '\n\n{cost}';
  card = buildCard(text, cardVars(record), sec * 1000);
  Sfx.play('impact');
  await sleep(sec * 1000);
}

async function playReplay(id) {
  if (running) return;
  Sfx.resume();
  setBusy(true); stopRequested = false;
  $('log').innerHTML = '';
  const record = await (await fetch(`/api/fights/${encodeURIComponent(id)}`)).json();
  const reel = $('format').value === 'reel';
  const recorder = $('recordVideo').checked ? startRecorder(reel ? reelCanvas : canvas) : null;
  if (settings.cards) { await showCard(settings.intro || DEFAULT_INTRO, settings.introSec, record); card = null; }
  if (!stopRequested) await runReplay(record);
  if (!stopRequested) {
    await sleep(record.result && record.result.ko ? 2700 : 2000);   // hold on the result screen (KO banner lands 0.7 s late)
    if (settings.cards) await showCard(settings.outro || DEFAULT_OUTRO, settings.outroSec, record, true);
  }
  if (recorder) {
    const slug = (m) => (models[m] || m).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await recorder.stop(`gg-fight-bench-${slug(record.p1.model)}-vs-${slug(record.p2.model)}-${id}${reel ? '-reel' : ''}`);
  }
  card = null;
  setBusy(false);
}

async function loadSettings() {
  try { settings = { ...settings, ...(await (await fetch('/api/settings')).json()) }; } catch { /* defaults */ }
  $('cardsOn').checked = settings.cards;
  $('showcaseOn').checked = settings.showcase !== false;
  $('introText').value = settings.intro || DEFAULT_INTRO;
  $('outroText').value = settings.outro || DEFAULT_OUTRO;
  $('introSec').value = settings.introSec;
  $('outroSec').value = settings.outroSec;
}

let saveTimer = null;
function saveSettings() {
  settings = {
    cards: $('cardsOn').checked,
    showcase: $('showcaseOn').checked,
    intro: $('introText').value, outro: $('outroText').value,
    introSec: clamp(parseFloat($('introSec').value) || 3, 1, 15),
    outroSec: clamp(parseFloat($('outroSec').value) || 3.5, 1, 15),
  };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) }), 400);
}

// ---------- video library ----------
async function loadVideos(highlight) {
  const { videos, folder } = await (await fetch('/api/videos')).json();
  $('videoFolder').textContent = folder;
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.mp4', { type: 'video/mp4' })] }));
  $('videoList').innerHTML = videos.length
    ? videos.map((v) => `<div class="video-card${v.file === highlight ? ' new' : ''}">
        <video src="/videos/${v.file}" controls preload="metadata" playsinline></video>
        <div class="video-name" title="${v.file}">${v.file}</div>
        <div class="video-meta">${new Date(v.at).toLocaleString()} · ${(v.size / 1048576).toFixed(1)} MB</div>
        <div class="video-actions">
          <a class="btn primary" href="/videos/${v.file}" download="${v.file}">⬇ Download</a>
          ${canShare ? `<button class="share-btn" data-file="${v.file}">Share…</button>` : ''}
        </div>
      </div>`).join('')
    : '<p class="hint">No videos yet. Tick "Record video while replaying" and play a replay.</p>';
}

async function shareVideo(file) {
  const blob = await (await fetch(`/videos/${file}`)).blob();
  try { await navigator.share({ files: [new File([blob], file, { type: blob.type })], title: 'GG Fight Bench' }); }
  catch { /* user cancelled */ }
}

function startRecorder(canvasEl) {
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const type = window.MediaRecorder && types.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) { log('This browser cannot record video (no MediaRecorder support).', 'big'); return null; }
  const stream = canvasEl.captureStream(30);
  const audio = Sfx.audioTrack();
  if (audio) stream.addTrack(audio);
  const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 });
  const chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.start(500);
  log(`● Recording video${audio ? ' with sound' : ''} (${type.split(';')[0]})…`, 'big');
  return {
    stop: (name) => new Promise((resolve) => {
      mr.onstop = async () => {
        const file = `${name}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
        log('Saving video to the library…', 'big');
        try {
          await fetch(`/api/videos/${file}`, { method: 'POST', body: new Blob(chunks, { type }) });
          log(`Saved video: ${file} (see "Saved videos" below the replays)`, 'big');
          loadVideos(file);
        } catch (e) {
          log(`Could not save video: ${e.message}`, 'big');
        }
        resolve();
      };
      mr.stop();
    }),
  };
}

// ---------- rendering ----------
// Effects are anchored to a fighter (index `a`, offset dx in arena px) so they follow where each view draws it;
// y is in arena coordinates. drawFx maps both into the view being drawn.
const anchorX = (a) => (robots[a] && robots[a].disp ? robots[a].disp.arena : W / 2);
function addText(a, dx, y, text, color, size) {
  const now = performance.now(), w = text.length * size * 0.6, x = anchorX(a) + dx;
  // stack above texts still on screen instead of printing over them
  for (let tries = 0; tries < 8; tries++) {
    const o = fx.find((t) => t.kind === 'text' && now - t.born < 900 && Math.abs(anchorX(t.a) + t.dx - x) < (w + t.w) / 2
      && Math.abs(t.y - y) < (size + t.size) * 0.6);
    if (!o) break;
    y = o.y - (o.size + size) * 0.62;
  }
  fx.push({ kind: 'text', a, dx, y, text, color, size, w, born: now, life: 1200 });
}
function addBurst(a, dx, y, color, size) { fx.push({ kind: 'burst', a, dx, y, color, size, born: performance.now(), life: 260 }); }
function addRing(a, dx, y, color, size) { fx.push({ kind: 'ring', a, dx, y, color, size, born: performance.now(), life: 420 }); }
function addWhoosh(a, dx, y, f) { fx.push({ kind: 'whoosh', a, dx, y, f, born: performance.now(), life: 450 }); }
function addSlashMark(a, dx, y, f) { fx.push({ kind: 'slash', a, dx, y, f, born: performance.now(), life: 380 }); }
function addSpark(a, dx, y, color, n) {
  for (let k = 0; k < n; k++) {
    const ang = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
    fx.push({ kind: 'spark', a, dx, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, color, born: performance.now(), life: 350 + Math.random() * 250 });
  }
}

// Skyline generated once so it doesn't flicker.
const skyline = Array.from({ length: 28 }, (_, k) => ({ x: k * 38 - 10, w: 30 + ((k * 53) % 22), h: 80 + ((k * 97) % 150) }));

function drawStage() {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, '#0b1030'); sky.addColorStop(1, '#3a1c48');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,211,78,0.85)';
  ctx.beginPath(); ctx.arc(700, GROUND * 0.34, 36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#140f28';
  for (const b of skyline) {
    const bh = b.h * (S / BASE_S);
    ctx.fillRect(b.x, GROUND - 40 - bh, b.w, bh + 40);
    ctx.fillStyle = 'rgba(255,220,120,0.25)';
    for (let wy = GROUND - 30 - bh; wy < GROUND - 50; wy += 14)
      for (let wx = b.x + 5; wx < b.x + b.w - 6; wx += 9) if ((wx * 7 + wy * 3) % 5 === 0) ctx.fillRect(wx, wy, 4, 6);
    ctx.fillStyle = '#140f28';
  }
  const floor = ctx.createLinearGradient(0, GROUND, 0, H);
  floor.addColorStop(0, '#2a2f42'); floor.addColorStop(1, '#11131c');
  ctx.fillStyle = floor; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
  for (let k = -10; k <= 30; k++) {
    ctx.beginPath(); ctx.moveTo(k * 50, GROUND); ctx.lineTo(W / 2 + (k * 50 - W / 2) * 1.8, H); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,211,78,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, GROUND); ctx.lineTo(W, GROUND); ctx.stroke();
  // walls: the arena boundaries
  ctx.fillStyle = 'rgba(255,90,78,0.28)';
  const wallH = 330 * (S / BASE_S), wallW = Math.max(WALL - 40, mapX(WALL) - 45 * (S / BASE_S));
  ctx.fillRect(0, GROUND - wallH, wallW, wallH); ctx.fillRect(W - wallW, GROUND - wallH, wallW, wallH);
}

// Green stamina bar, filling away from the screen center like the HP bar.
function staminaBar(c, r, x, y, w, h, alignRight, fontPx, labelOuter = false) {
  const frac = (r.stamina ?? MAX_STAMINA) / MAX_STAMINA;
  c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x, y, w, h);
  c.fillStyle = frac > 0.5 ? '#4ee08a' : frac > 0.25 ? '#e6c84e' : '#ff7a4e';
  c.fillRect(alignRight ? x + w - w * frac : x, y, w * frac, h);
  const right = labelOuter ? !alignRight : alignRight;
  c.fillStyle = '#c9cfdd'; c.font = `bold ${fontPx}px system-ui`; c.textAlign = right ? 'right' : 'left';
  c.fillText(`STAMINA ${r.stamina ?? MAX_STAMINA}`, right ? x + w : x, y + h + fontPx + 2);
}

function drawHud() {
  const barW = 400, barH = 24, y = 20;
  robots.forEach((r, i) => {
    const x = i === 0 ? 30 : W - 30 - barW;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 3, y - 3, barW + 6, barH + 6);
    ctx.fillStyle = '#3b1010'; ctx.fillRect(x, y, barW, barH);
    const frac = r.hp / MAX_HP;
    const fillW = barW * frac;
    const g = ctx.createLinearGradient(0, y, 0, y + barH);
    g.addColorStop(0, frac > 0.3 ? '#ffe46b' : '#ff6b4e'); g.addColorStop(1, frac > 0.3 ? '#e0a400' : '#b82a14');
    ctx.fillStyle = g;
    ctx.fillRect(i === 0 ? x + barW - fillW : x, y, fillW, barH);
    ctx.fillStyle = '#111'; ctx.font = '900 15px system-ui'; ctx.textAlign = i === 0 ? 'right' : 'left';
    ctx.fillText(`HP ${r.hp}`, i === 0 ? x + barW - 8 : x + 8, y + 18);
    staminaBar(ctx, r, x, y + barH + 4, barW, 6, i === 0, 11);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = i === 0 ? 'left' : 'right';
    ctx.fillText(`${r.name}`, i === 0 ? x : x + barW, y + barH + 29);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffd34e'; ctx.font = 'bold 15px system-ui';
  ctx.fillText(turnInfo, W / 2, y + 18);
}

function limb(x, y, angle, len, f) {
  return [x + Math.sin(rad(angle)) * len * f, y + Math.cos(rad(angle)) * len];
}
function seg(ax, ay, bx, by, width, color) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
}
function joint(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

const OUTLINE = '#05070c';
const FLASH_COLORS = { main: '#ffffff', dark: '#d9dde8', trim: '#ffffff', eye: '#ffffff' };

function drawShield(x, y, f, color, alpha, low) {
  const cy = low ? GROUND - 55 : y;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.shadowColor = color; ctx.shadowBlur = 20;
  ctx.lineWidth = 5;
  ctx.beginPath();
  const a0 = f > 0 ? -0.9 : Math.PI - 0.9, a1 = f > 0 ? 0.9 : Math.PI + 0.9;
  ctx.arc(x, cy, low ? 52 : 62, a0, a1);
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.25;
  ctx.lineTo(x, cy); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Hip height in unscaled robot space, with the lowest foot planted on the ground.
function hipYOf(pose, lift) {
  const extF = L.thigh * Math.cos(rad(pose.hF)) + L.shin * Math.cos(rad(pose.hF + pose.kF));
  const extB = L.thigh * Math.cos(rad(pose.hB)) + L.shin * Math.cos(rad(pose.hB + pose.kB));
  return GROUND - Math.max(extF, extB, 8) - lift / S;
}

// Joint positions of one robot in unscaled robot space around (x, GROUND); drawRobot scales them by S about that point.
function bones(r, x, pose, lift, f) {
  const hipX = x, hipY = hipYOf(pose, lift);
  const neckX = hipX + Math.sin(rad(pose.t)) * L.torso * f;
  const neckY = hipY - Math.cos(rad(pose.t)) * L.torso;
  const shX = lerp(hipX, neckX, 0.9), shY = lerp(hipY, neckY, 0.9);
  const leg = (h, k) => {
    const [kx, ky] = limb(hipX, hipY, h, L.thigh, f);
    const [fx, fy] = limb(kx, ky, h + k, L.shin, f);
    const [tx, ty] = limb(fx, fy, h + k - 90 + 180, 18, f);   // toe
    return { kx, ky, fx, fy, tx, ty, footA: h + k };
  };
  const arm = (s, e) => {
    const [ex, ey] = limb(shX, shY, s - pose.t, L.upper, f);
    const [hx, hy] = limb(ex, ey, s - pose.t + e, L.fore, f);
    return { ex, ey, hx, hy, foreA: s - pose.t + e };
  };
  const b = { hipX, hipY, neckX, neckY, shX, shY, legB: leg(pose.hB, pose.kB), legF: leg(pose.hF, pose.kF), armB: arm(pose.sB, pose.eB), armF: arm(pose.sF, pose.eF) };
  b.headX = neckX + Math.sin(rad(pose.t)) * (L.head * 0.55) * f;
  b.headY = neckY - Math.cos(rad(pose.t)) * (L.head * 0.55);
  if (r.character === 'swordsman') {
    const a = b.armF.foreA + (pose.sw || 0);
    const [tx, ty] = limb(b.armF.hx, b.armF.hy, a, L.blade, f);
    const [px, py] = limb(b.armF.hx, b.armF.hy, a + 180, 9, f);   // pommel
    b.blade = { a, tx, ty, px, py };
  }
  return b;
}

// Draws one robot. Coordinates are in unscaled robot space around (x, GROUND); the whole figure is scaled by S.
function drawRobot(r, x, pose, lift, f, label, vis = {}) {
  ctx.save();
  ctx.translate(x, GROUND); ctx.scale(S, S); ctx.translate(-x, -GROUND);
  const c = vis.flash ? FLASH_COLORS : r.color;
  const liftL = lift / S;
  const B = bones(r, x, pose, lift, f);
  const { hipX, hipY, neckX, neckY, shX, shY } = B;

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x, GROUND + 3, 46 - Math.min(liftL, 100) * 0.2, 7, 0, 0, Math.PI * 2); ctx.fill();
  // Outlined segment/joint so the silhouette reads clearly on any background.
  const oseg = (ax, ay, bx, by, w, color) => { seg(ax, ay, bx, by, w + 5, OUTLINE); seg(ax, ay, bx, by, w, color); };
  const ojoint = (jx, jy, rr, color) => { joint(jx, jy, rr + 2.5, OUTLINE); joint(jx, jy, rr, color); };
  const drawLeg = (lg, color, jc) => {
    oseg(hipX, hipY, lg.kx, lg.ky, 14, color);
    oseg(lg.kx, lg.ky, lg.fx, lg.fy, 12, color);
    ojoint(lg.kx, lg.ky, 7.5, jc);
    oseg(lg.fx, lg.fy, lg.tx, lg.ty, 9, jc);
  };
  const drawArm = (am, color, jc) => {
    oseg(shX, shY, am.ex, am.ey, 12, color);
    oseg(am.ex, am.ey, am.hx, am.hy, 11, color);
    ojoint(am.ex, am.ey, 6, jc);
    ojoint(am.hx, am.hy, 9.5, jc);   // fist
  };

  const { legB, legF, armB, armF } = B;
  const trailOf = (kind) => (r.trails[viewName + kind] ||= []);

  // glowing motion trail behind the striking fist or foot
  const lt = trailOf('limb');
  if (vis.limb) {
    const tip = vis.limb === 'handF' ? [armF.hx, armF.hy] : vis.limb === 'handB' ? [armB.hx, armB.hy] : [legF.tx, legF.ty];
    lt.push(tip);
    if (lt.length > 9) lt.shift();
    ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = c.eye; ctx.shadowBlur = 14;
    for (let k = 1; k < lt.length; k++) {
      const a = k / lt.length;
      ctx.globalAlpha = a * 0.7; ctx.strokeStyle = k > lt.length - 3 ? '#ffffff' : c.trim; ctx.lineWidth = 3 + a * 15;
      ctx.beginPath(); ctx.moveTo(lt[k - 1][0], lt[k - 1][1]); ctx.lineTo(lt[k][0], lt[k][1]); ctx.stroke();
    }
    ctx.restore();
  } else lt.length = 0;

  drawArm(armB, c.dark, '#555b6e');
  drawLeg(legB, c.dark, '#555b6e');

  // torso: armored trunk with chest plate, core light and pelvis
  oseg(hipX, hipY, neckX, neckY, 28, c.main);
  seg(lerp(hipX, neckX, 0.45), lerp(hipY, neckY, 0.45), lerp(hipX, neckX, 0.82), lerp(hipY, neckY, 0.82), 16, c.trim);
  seg(lerp(hipX, neckX, 0.5), lerp(hipY, neckY, 0.5), lerp(hipX, neckX, 0.78), lerp(hipY, neckY, 0.78), 9, c.main);
  ctx.save(); ctx.shadowColor = c.eye; ctx.shadowBlur = 12;
  joint(lerp(hipX, neckX, 0.64), lerp(hipY, neckY, 0.64), 4.5, c.eye);
  ctx.restore();
  ojoint(hipX, hipY, 13, '#3b4152');

  drawLeg(legF, c.main, '#8a91a6');

  // head
  const hx = B.headX, hy = B.headY;
  seg(neckX, neckY, hx, hy, 9, '#3b4152');
  ctx.save();
  ctx.translate(hx, hy - 4);
  ctx.rotate(rad(pose.t * 0.6) * f);
  ctx.fillStyle = OUTLINE;
  ctx.beginPath(); ctx.roundRect(-16, -18, 32, 34, 10); ctx.fill();
  ctx.fillStyle = c.main;
  ctx.beginPath(); ctx.roundRect(-14, -16, 28, 30, 9); ctx.fill();
  ctx.fillStyle = '#0a0d14';
  ctx.beginPath(); ctx.roundRect(f > 0 ? -2 : -14, -8, 16, 9, 4); ctx.fill();
  ctx.fillStyle = c.eye; ctx.shadowColor = c.eye; ctx.shadowBlur = 10;
  ctx.fillRect(f > 0 ? 4 : -10, -6, 6, 5);
  ctx.shadowBlur = 0;
  ctx.fillStyle = c.trim; ctx.fillRect(-2, -23, 4, 8);
  joint(0, -24, 3.5, c.eye);
  ctx.restore();

  // sword in the front hand (drawn behind the front arm so the fist grips it)
  if (B.blade) {
    const { a, tx, ty, px, py } = B.blade;
    const st = trailOf('sword');
    if (vis.trail) {
      st.push({ hx: armF.hx, hy: armF.hy, tx, ty });
      if (st.length > 7) st.shift();
      for (let k = 1; k < st.length; k++) {
        const p0 = st[k - 1], p1 = st[k];
        ctx.globalAlpha = (k / st.length) * 0.45;
        ctx.fillStyle = '#e6f6ff';
        ctx.beginPath();
        ctx.moveTo(lerp(p0.hx, p0.tx, 0.35), lerp(p0.hy, p0.ty, 0.35)); ctx.lineTo(p0.tx, p0.ty);
        ctx.lineTo(p1.tx, p1.ty); ctx.lineTo(lerp(p1.hx, p1.tx, 0.35), lerp(p1.hy, p1.ty, 0.35));
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else st.length = 0;
    seg(px, py, tx, ty, 10, OUTLINE);
    seg(armF.hx, armF.hy, tx, ty, 6.5, '#dfe7f2');
    seg(lerp(armF.hx, tx, 0.15), lerp(armF.hy, ty, 0.15), tx, ty, 1.6, '#ffffff');
    seg(px, py, armF.hx, armF.hy, 5, '#6b4a2b');
    const [g1x, g1y] = limb(armF.hx, armF.hy, a + 90, 8, f), [g2x, g2y] = limb(armF.hx, armF.hy, a - 90, 8, f);
    seg(g1x, g1y, g2x, g2y, 5, '#d4af37');   // crossguard
  }

  // shoulder pad over the front arm
  drawArm(armF, c.main, '#8a91a6');
  ojoint(shX, shY, 10, c.main);
  joint(shX, shY, 5, c.trim);
  ctx.restore();
  drawRobotExtras(r, x, hipY, f, label, vis);
}

// Guard shield (brawler) and parry glow (also drawn over the 3D fighters).
function drawRobotExtras(r, x, hipY, f, label, vis) {
  ctx.save();
  ctx.translate(x, GROUND); ctx.scale(S, S); ctx.translate(-x, -GROUND);
  if ((vis.guard || vis.shieldHit) && r.character !== 'swordsman') {   // a swordsman's blade does the guarding
    const low = vis.guard === 'low_block';
    drawShield(x + f * 26, hipY - 45, f, '#6fc3ff', vis.shieldHit ? 0.35 + 0.65 * vis.shieldHit : 0.28, low);
  }
  if (vis.parry) {
    ctx.save(); ctx.globalAlpha = vis.parry; ctx.strokeStyle = '#c38bff'; ctx.lineWidth = 4;
    ctx.shadowColor = '#c38bff'; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(x, hipY - 60, 85, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

// Each fighter's current move as a tag on the floor (below the hit texts); the two never overlap.
function drawTags(frames) {
  const k = S / BASE_S;
  ctx.font = `bold ${Math.round(17 * k)}px system-ui`; ctx.textAlign = 'center';
  const tags = frames.map((fr, i) => fr.label && { i, x: fr.x, w: ctx.measureText(fr.label).width + 18 * k, label: fr.label }).filter(Boolean)
    .sort((a, b) => a.x - b.x);
  if (tags.length === 2) {
    const over = tags[0].x + tags[0].w / 2 + 8 * k - (tags[1].x - tags[1].w / 2);
    if (over > 0) { tags[0].x -= over / 2; tags[1].x += over / 2; }
  }
  for (const t of tags) {
    t.x = clamp(t.x, t.w / 2 + 4, W - t.w / 2 - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.beginPath(); ctx.roundRect(t.x - t.w / 2, GROUND + 14 * k, t.w, 27 * k, 8 * k); ctx.fill();
    ctx.strokeStyle = robots[t.i].color.main; ctx.lineWidth = 2 * k; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(t.label, t.x, GROUND + 33 * k);
  }
}

// Transient look of a robot: hit flash, guard shield, parry glow, sword trail.
function robotVis(r, now) {
  const act = anim ? anim.result.acts[r.i] : null;
  const guard = act === 'block' || act === 'low_block' ? act : null;
  const p = animP(now);
  return {
    flash: now < (r.flashUntil || 0) && Math.floor(now / 55) % 2 === 0,
    guard,
    shieldHit: now < (r.shieldUntil || 0) ? (r.shieldUntil - now) / 450 : 0,
    parry: now < (r.parryUntil || 0) ? (r.parryUntil - now) / 500 : act === 'parry' ? 0.25 : 0,
    trail: !!act && (moveOf(r, act) || {}).weapon === 'sword' && p > 0.18 && p < 0.7 && !anim.result.interrupted[r.i],
    limb: act && TRAIL_LIMB[act] && r.character === 'brawler' && p > 0.2 && p < 0.62 && !anim.result.interrupted[r.i] ? TRAIL_LIMB[act] : null,
  };
}

// Fight footwork: fighters never stand frozen. A bounce in the stance plus small steps in and out, each fighter
// on its own rhythm. `amount` fades it out while attacking or travelling, so strikes and moves land where staged.
// Purely visual: engine positions are unchanged.
function footwork(r, fr, now, amount) {
  if (amount <= 0.001) return fr;
  const T = now / 1000, ph = (T * 2 * Math.PI) / (r.i ? 2.7 : 2.2) + r.i * 1.7;
  const sway = Math.sin(ph), vel = Math.cos(ph);
  const b = (0.5 + 0.5 * Math.sin((T * 2 * Math.PI) / 0.62 + r.i * 2)) * (r.character === 'brawler' ? 1 : 0.6) * amount;
  const step = Math.sin(ph * 2) * Math.abs(vel) * amount;   // feet step while drifting
  const p = fr.pose;
  return { ...fr, x: fr.x + fr.f * 24 * sway * amount, lift: fr.lift + 4 * b,
    pose: { ...p, kF: p.kF - 9 * (amount - b), kB: p.kB - 9 * (amount - b), hF: p.hF + 4 * (amount - b) + 14 * step, hB: p.hB - 14 * step } };
}

function robotFrame(r, now, pAt) {
  const f = facingOf(r);
  const G = poseFor(r, 'guard');
  const P = (name) => poseFor(r, name);
  let x = r.x, pose, lift = 0, label = '';
  pose = { ...G, t: G.t + Math.sin(now / 220 + r.i * 2) * 2 };   // idle breathing

  if (r.thinking) label = 'thinking' + '.'.repeat(1 + (Math.floor(now / 300) % 3));

  if (anim) {
    const res = anim.result;
    const p = pAt ?? animP(now);
    const act = res.acts[r.i];
    const m = moveOf(r, act) || {};
    label = labelOf(act, r.character);
    const ff = Math.sign(res.x1[1 - r.i] - res.x1[r.i]) || f;
    // position: move in first 40%, knockback after impact
    x = p < 0.45 ? lerp(res.x0[r.i], res.x1[r.i], ease(clamp(p / 0.4, 0, 1)))
                 : lerp(res.x1[r.i], res.x2[r.i], ease(clamp((p - 0.45) / 0.35, 0, 1)));
    const e = envelope(p);
    const hold = envelope(p, 0, 0.15, 0.85, 1);
    if (m.kind === 'move' && m.air) {
      lift = Math.sin(p * Math.PI) * 120;
      pose = blend(G, P('jump'), envelope(p, 0, 0.2, 0.7, 0.95));
    } else if (act === 'dash_forward' || act === 'backdash') {
      pose = blend(G, P(act === 'backdash' ? 'backdash' : 'dash'), hold);
      lift = Math.sin(clamp(p / 0.45, 0, 1) * Math.PI) * 10;
    } else if (m.kind === 'move') {
      const w = Math.sin(clamp(p / 0.45, 0, 1) * Math.PI * 2) * (m.dx > 0 ? 1 : -1);
      pose = { ...G, hF: G.hF + 28 * w, hB: G.hB - 28 * w, kF: G.kF - 20 * Math.max(0, -w), kB: G.kB - 20 * Math.max(0, w) };
    } else if (ATTACKS[act]) {
      pose = timelinePose(r, ATTACKS[act], p);
      if (act === 'spin_slash') pose.t += Math.sin(p * Math.PI * 2) * 12;
      if (ATTACK_LIFT[act]) lift = ATTACK_LIFT[act](p);
    } else if (m.kind === 'guard' || m.kind === 'duck' || m.kind === 'parry') {
      pose = blend(G, P(act), hold);
    } else if (act === 'get_up') {
      pose = blend(P('ko'), G, ease(clamp(p * 1.3, 0, 1)));
    } else if (act === 'stunned') {
      pose = { ...P('hit'), t: P('hit').t + Math.sin(now / 90) * 10 };
    } else if (POSES[act] || SWORD_POSES[act]) {
      pose = blend(G, P(act), e);
    }
    if (res.interrupted[r.i]) pose = blend(pose, G, clamp((p - 0.18) * 5, 0, 1));   // cut short before it lands
    const gotHit = res.events.some((ev) => ev.type === 'hit' && ev.on === r.i);
    const knocked = res.after && res.after[r.i].status === 'down';
    if (gotHit && p > 0.45) pose = blend(pose, knocked ? P('ko') : P('hit'), knocked ? ease(clamp((p - 0.45) * 2.5, 0, 1)) : envelope(p, 0.45, 0.49, 0.68, 0.95));
    if (gotHit && p > 0.45) lift *= 1 - clamp((p - 0.45) * 3, 0, 1);
    const fr = { x, pose, lift, f: ff, label };
    const settled = ['guard', 'duck', 'parry', 'idle'].includes(m.kind);
    const after = res.after && res.after[r.i].status;
    let amount = settled ? 1 : 1 - envelope(p, 0, 0.12, 0.88, 1);
    if (after === 'down' || after === 'stunned') amount = Math.min(amount, 1 - ease(clamp(p / 0.3, 0, 1)));
    if (act === 'get_up' || act === 'stunned') amount = ease(clamp((p - 0.6) / 0.4, 0, 1));
    return footwork(r, fr, now, amount);
  }
  if (r.status === 'down') return { x, pose: P('ko'), lift: 0, f, label: 'DOWN' };
  if (r.status === 'stunned') return { x, pose: { ...P('hit'), t: P('hit').t + Math.sin(now / 90) * 10 }, lift: 0, f, label: 'STUNNED' };
  if (r.endPose) {
    pose = P(r.endPose);
    label = r.endPose === 'win' ? 'WINNER' : '';
    if (r.endPose === 'win') lift = Math.abs(Math.sin(now / 250)) * 18;
  }
  return footwork(r, { x, pose, lift, f, label }, now, r.endPose ? 0 : 1);
}

// ---------- staging: where the fighters are drawn ----------
// The engine decides positions and outcomes; staging only decides where each view draws the fighters, so that
// bodies never sink into each other, misses stay clear, and landed hits / blocks actually touch.
// Distances here are in unscaled robot units ("u"): world px = u * S.

// Bigger views (the reel) spread the fighters out in proportion to their size, compressing smoothly near the walls.
function mapX(x) {
  const k = S / BASE_S;
  if (k <= 1.001) return x;
  const C = W / 2, U = 470, u = x - C;
  return C + Math.sign(u) * U * Math.tanh((k * Math.abs(u)) / U);
}

// The robot's silhouette as circles: { fwd (u toward the opponent), h (u above ground), r, tag }.
function bodyCircles(b, f) {
  const out = [];
  const add = (ax, ay, bx, by, r, tag, n) => {
    for (let j = 0; j <= n; j++) {
      const t = n ? j / n : 0;
      out.push({ fwd: lerp(ax, bx, t) * f, h: GROUND - lerp(ay, by, t), r, tag });
    }
  };
  add(b.hipX, b.hipY, b.neckX, b.neckY, 16, 'core', 5);
  add(b.headX, b.headY - 4, b.headX, b.headY - 4, 17, 'core', 0);
  for (const [lg, tag] of [[b.legF, 'legF'], [b.legB, 'legB']]) {
    add(b.hipX, b.hipY, lg.kx, lg.ky, 7.5, tag, 3);
    add(lg.kx, lg.ky, lg.fx, lg.fy, 6.5, tag, 3);
    add(lg.fx, lg.fy, lg.tx, lg.ty, 5, tag, 1);
  }
  for (const [am, tag] of [[b.armF, 'armF'], [b.armB, 'armB']]) {
    add(b.shX, b.shY, am.ex, am.ey, 6.5, tag, 2);
    add(am.ex, am.ey, am.hx, am.hy, 6, tag, 2);
    add(am.hx, am.hy, am.hx, am.hy, 9.5, tag, 0);
  }
  if (b.blade) add(b.armF.hx, b.armF.hy, b.blade.tx, b.blade.ty, 3, 'blade', 8);
  return out;
}

// How far forward the silhouette reaches at height h (or -Infinity if nothing is at that height).
function frontAt(circles, h, keep = () => true) {
  let best = -Infinity;
  for (const c of circles) {
    const dh = Math.abs(c.h - h);
    if (dh < c.r && keep(c)) best = Math.max(best, c.fwd + Math.sqrt(c.r * c.r - dh * dh));
  }
  return best;
}

// Smallest distance (u) at which the two silhouettes don't overlap. Blades may cross each other (that's a bind),
// but nothing passes through a body; `excl` lists parts left out (a strike that is staged to land separately).
function clearanceU(circ, excl) {
  const keep = (i, blade) => (c) => (c.tag === 'blade') === blade && !excl[i].includes(c.tag);
  let need = 0;
  for (let h = 0; h <= 300; h += 5) {
    const a = frontAt(circ[0], h, keep(0, false)), ab = frontAt(circ[0], h, keep(0, true));
    const b = frontAt(circ[1], h, keep(1, false)), bb = frontAt(circ[1], h, keep(1, true));
    need = Math.max(need, a + b + 2, ab + b, a + bb);
  }
  return need;
}

// The part that lands for each attack. Sword attacks land with the blade.
const STRIKE_POINT = { jab: 'handF', uppercut: 'handF', throw: 'hands', punch: 'handB', low_kick: 'toeF', kick: 'toeF', high_kick: 'toeF',
  sweep: 'toeF', double_kick: 'toeF', jump_kick: 'toeF', shoulder_bash: 'shoulder' };
const STRIKE_TAGS = { handF: ['armF'], handB: ['armB'], hands: ['armF', 'armB'], toeF: ['legF'], shoulder: ['armF', 'armB'], blade: ['blade', 'armF'] };
function strikeKind(r, act) {
  const m = moveOf(r, act);
  if (!Engine.isAttackMove(m)) return null;
  return m.weapon === 'sword' ? 'blade' : STRIKE_POINT[act] || 'handF';
}
// Striking point { fwd, h, r } in u. q = how far along the blade (1 = tip).
function strikePoint(b, kind, f, q) {
  const P = (x, y, r) => ({ fwd: x * f, h: GROUND - y, r });
  if (kind === 'handB') return P(b.armB.hx, b.armB.hy, 9.5);
  if (kind === 'toeF') return P(b.legF.tx, b.legF.ty, 5);
  if (kind === 'shoulder') return P(b.shX, b.shY, 16);
  if (kind === 'blade') return P(lerp(b.armF.hx, b.blade.tx, q), lerp(b.armF.hy, b.blade.ty, q), 3);
  return P(b.armF.hx, b.armF.hy, kind === 'hands' ? 0 : 9.5);
}

// For a step where an attack connects: the distance at which the strike exactly meets its target at the impact
// moment, where the effects go, and (sword against sword) the angle the defending blade takes to catch it.
const IMPACT_P = 0.45;
function impactOf(a, now) {
  if (a.impact !== undefined) return a.impact;
  const res = a.result;
  const k = S / BASE_S;
  const imp = { gapU: 0, bind: null, contacts: [], excl: [[], []], defender: null, throw: false };
  const defenders = new Set();
  for (const e of res.events) {
    if (!['hit', 'block', 'parry'].includes(e.type) || e.by === undefined || e.on === undefined || res.interrupted[e.by]) continue;
    const A = robots[e.by], D = robots[e.on];
    const act = res.acts[e.by], kind = strikeKind(A, act);
    if (!kind) continue;
    const pi = act === 'throw' ? 0.3 : IMPACT_P;
    const fa = robotFrame(A, now, pi), fd = robotFrame(D, now, pi);
    const ba = bones(A, 0, fa.pose, fa.lift * k, fa.f), bd = bones(D, 0, fd.pose, fd.lift * k, fd.f);
    const bind = e.type !== 'hit' && !!bd.blade;
    const sp = strikePoint(ba, kind, fa.f, e.type === 'hit' ? 0.9 : 0.78);
    let tf;
    if (bind) {
      // the defender's blade swings to meet the strike about 60% along its length
      const hF = bd.armF.hx * fd.f, hH = GROUND - bd.armF.hy, dh = sp.h - hH, R = 0.62 * L.blade;
      const horiz = Math.sqrt(Math.max(R * R - dh * dh, (0.25 * L.blade) ** 2));
      tf = hF + horiz;
      imp.bind = { who: e.on, angle: (Math.atan2(horiz, -dh) * 180) / Math.PI };
      imp.excl[e.on].push('blade');
    } else {
      tf = frontAt(bodyCircles(bd, fd.f), sp.h, (c) => e.type !== 'hit' || c.tag !== 'blade');
      if (!Number.isFinite(tf)) tf = 16;
    }
    imp.gapU = Math.max(imp.gapU, sp.fwd + sp.r + tf - (e.type === 'hit' ? 3 : 0));
    imp.excl[e.by].push(...STRIKE_TAGS[kind]);
    imp.contacts.push({ ev: e, anchor: e.on, dxU: fd.f * tf, hU: sp.h });
    imp.throw ||= act === 'throw';
    defenders.add(e.on);
  }
  if (!imp.contacts.length) return (a.impact = null);
  // an attack cut short by a faster one pulls back, so it doesn't hold the fighters apart either
  for (let i = 0; i < 2; i++) {
    const kind = res.interrupted[i] && strikeKind(robots[i], res.acts[i]);
    if (kind) imp.excl[i].push(...STRIKE_TAGS[kind]);
  }
  if (defenders.size === 1) imp.defender = [...defenders][0];
  return (a.impact = imp);
}
const impactWeight = (imp, p) => (imp.throw ? envelope(p, 0.05, 0.25, 0.6, 0.85) : envelope(p, 0.12, 0.36, 0.56, 0.85));

// Where this view draws both fighters this frame (copies of the frames with staged x, and pose tweaks).
function stageFrames(frames, now) {
  const k = S / BASE_S;
  const out = frames.map((fr) => ({ ...fr, pose: { ...fr.pose } }));
  const imp = anim ? impactOf(anim, now) : null;
  const w = imp ? impactWeight(imp, animP(now)) : 0;
  if (imp && imp.bind && w > 0) {
    const fr = out[imp.bind.who], foreA = fr.pose.sF - fr.pose.t + fr.pose.eF;
    fr.pose.sw = lerp(fr.pose.sw || 0, imp.bind.angle - foreA, w);
  }
  const circ = out.map((fr, i) => bodyCircles(bones(robots[i], 0, fr.pose, fr.lift * k, fr.f), fr.f));
  const needU = clearanceU(circ, w > 0 ? imp.excl : [[], []]);

  const xs = out.map((fr) => mapX(fr.x));
  const L0 = frames[0].x <= frames[1].x ? 0 : 1, R0 = 1 - L0;
  const base = xs[R0] - xs[L0];
  let gap = Math.max(base, needU * S);
  if (w > 0) gap = Math.max(lerp(gap, imp.gapU * S, w), needU * S);
  const delta = gap - base;
  const share = [0.5, 0.5];
  if (w > 0 && imp.defender !== null) { share[imp.defender] = 0.7; share[1 - imp.defender] = 0.3; }
  let pl = xs[L0] - delta * share[L0], pr = xs[R0] + delta * share[R0];
  const lo = WALL - 20, hi = W - WALL + 20;
  if (pl < lo) { pr += lo - pl; pl = lo; }
  if (pr > hi) { pl = Math.max(lo, pl - (pr - hi)); pr = hi; }
  out[L0].x = pl; out[R0].x = pr;
  return out;
}

// Speech bubbles sit in their own lane above the hit texts (higher in the tall reel stage), each behind its
// fighter; when both are up and would touch, they are pushed apart.
function shoutBubbles(now, k, dispX) {
  const out = new Map();
  const lane = viewName === 'reel' ? 330 : 236;
  for (const e of fx) {
    if (e.kind !== 'shout' || !robots[e.who] || now < e.born) continue;
    const r = robots[e.who], f = r.drawF || 1;
    const pop = Math.min(1, ((now - e.born) / e.life) * 8);
    const font = `900 ${Math.round(24 * k * (0.7 + 0.3 * pop))}px system-ui`;
    ctx.font = font;
    const w = ctx.measureText(e.text).width + 28 * k, h = 40 * k;
    out.set(e, { cx: dispX(e.who) - f * 95 * k, cy: GROUND - lane * S, w, h, font, who: e.who });
  }
  const bs = [...out.values()].sort((a, b) => a.cx - b.cx);
  for (let j = 1; j < bs.length; j++) {
    const a = bs[j - 1], b = bs[j], over = a.cx + a.w / 2 + 12 * k - (b.cx - b.w / 2);
    if (over > 0) { a.cx -= over / 2; b.cx += over / 2; }
  }
  for (const b of bs) b.cx = clamp(b.cx, b.w / 2 + 6, W - b.w / 2 - 6);
  if (bs.length === 2 && bs[0].cx + bs[0].w / 2 > bs[1].cx - bs[1].w / 2) bs[1].cy -= bs[1].h + 10 * k;   // squeezed at a wall
  return out;
}

function drawFx(now) {
  fx = fx.filter((e) => now - e.born < e.life);
  const k = S / BASE_S;
  const dispX = (i) => (robots[i] && robots[i].disp && robots[i].disp[viewName] !== undefined ? robots[i].disp[viewName] : W / 2);
  const bubbles = shoutBubbles(now, k, dispX);
  for (const raw of fx) {
    if (now < raw.born) continue;   // scheduled for a moment later
    const x = raw.a !== undefined ? dispX(raw.a) + (raw.dx || 0) * k : raw.x;
    const e = { ...raw, x, y: GROUND - (BASE_GROUND - raw.y) * k, size: raw.size && raw.size * k, vx: raw.vx && raw.vx * k, vy: raw.vy && raw.vy * k };
    const t = (now - e.born) / e.life;
    ctx.globalAlpha = 1 - t;
    if (e.kind === 'text') {
      const pop = 1 + 0.3 * Math.max(0, 1 - t * 6);   // pops in, then floats up
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = `900 ${Math.round(e.size * pop)}px system-ui`; ctx.textAlign = 'center';
      ctx.lineWidth = 6 * k; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round';
      ctx.strokeText(e.text, e.x, e.y - t * 36 * k); ctx.fillStyle = e.color; ctx.fillText(e.text, e.x, e.y - t * 36 * k);
    } else if (e.kind === 'burst') {
      const r = e.size * (0.4 + t * 0.8);
      ctx.fillStyle = e.color;
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, rr = k % 2 ? r * 0.45 : r;
        ctx.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
    } else if (e.kind === 'ring') {
      ctx.strokeStyle = e.color; ctx.lineWidth = (8 * (1 - t) + 1) * k;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (0.3 + t), 0, Math.PI * 2); ctx.stroke();
    } else if (e.kind === 'whoosh') {
      ctx.strokeStyle = '#e8fff0'; ctx.lineCap = 'round';
      for (let j = 0; j < 3; j++) {
        ctx.lineWidth = (7 - j * 2) * k;
        ctx.beginPath();
        ctx.moveTo(e.x + e.f * (110 - t * 240) * k, e.y - j * 11 * k);
        ctx.quadraticCurveTo(e.x, e.y - (22 + j * 11) * k, e.x - e.f * (50 + t * 190) * k, e.y - j * 11 * k);
        ctx.stroke();
      }
    } else if (e.kind === 'shout') {
      const r = robots[e.who], bx = bubbles.get(raw);
      if (!r || !bx) continue;
      const f = r.drawF || 1, { cx, cy, w, h } = bx;
      ctx.globalAlpha = t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2;
      ctx.font = bx.font; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = r.color.main; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 14); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + f * 10 * k, cy + h / 2 - 2); ctx.lineTo(cx + f * 34 * k, cy + h / 2 + 18 * k); ctx.lineTo(cx + f * 26 * k, cy + h / 2 - 2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.fillText(e.text, cx, cy + 8 * k);
    } else if (e.kind === 'slash') {
      // diagonal cut mark across the target
      ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = (9 * (1 - t) + 2) * k;
      ctx.shadowColor = '#ff4d4d'; ctx.shadowBlur = 16;
      const len = 90 * k * Math.min(1, t * 4), o = 45 * k;
      ctx.beginPath(); ctx.moveTo(e.x - e.f * o, e.y - o); ctx.lineTo(e.x - e.f * o + e.f * len, e.y - o + len); ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      const dt = (now - e.born) / 16;
      joint(e.x + e.vx * dt, e.y + e.vy * dt + 0.05 * k * dt * dt, (3 * (1 - t) + 1) * k, e.color);
    }
  }
  ctx.globalAlpha = 1;
}

function drawBanner(now) {
  if (!banner || now > banner.until) return;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 190, W, 130);
  ctx.textAlign = 'center';
  ctx.font = '900 70px system-ui'; ctx.lineWidth = 6; ctx.strokeStyle = '#000';
  ctx.strokeText(banner.text, W / 2, 265); ctx.fillStyle = banner.color || '#ffd34e'; ctx.fillText(banner.text, W / 2, 265);
  if (banner.sub) { ctx.font = 'bold 24px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(banner.sub, W / 2, 302); }
}

// ---------- vertical 9:16 reel composition ----------
// The reel draws its own taller stage: the full arena width, bigger fighters, then a compact strip of
// plans and thoughts filling the frame to the bottom.
const RW = 1080, RH = 1920;
const reelCanvas = $('reel');
const rctx = reelCanvas.getContext('2d');
const REEL = { arenaY: 300, arenaH: 960, stripY: 1272 };   // strip ends ~1690: clear of Instagram's caption overlay
const sceneCanvas = document.createElement('canvas');   // the reel's stage, composed into the reel
sceneCanvas.width = RW; sceneCanvas.height = REEL.arenaH;
const sctx = sceneCanvas.getContext('2d');

function wrapText(c, text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (c.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function drawReel(now) {
  const R = rctx;
  R.fillStyle = '#07080d'; R.fillRect(0, 0, RW, RH);
  if (card) return drawCard(R, RW, RH, now);
  R.textAlign = 'center';
  R.fillStyle = '#ffd34e'; R.font = '900 46px system-ui';
  R.fillText('GG FIGHT BENCH', RW / 2, 74);
  if (!robots.length) return;

  // names and HP / stamina bars
  robots.forEach((r, i) => {
    R.textAlign = 'center';
    R.fillStyle = r.color.main; R.font = '900 52px system-ui'; R.fillText(r.name, i === 0 ? RW * 0.27 : RW * 0.73, 150);
    const bw = 480, bh = 54, bx = i === 0 ? 40 : RW - 40 - bw, by = 176;
    R.fillStyle = '#3b1010'; R.fillRect(bx, by, bw, bh);
    const fw = (bw * r.hp) / MAX_HP;
    R.fillStyle = r.hp > 30 ? '#ffd34e' : '#ff5a3c';
    R.fillRect(i === 0 ? bx + bw - fw : bx, by, fw, bh);
    R.strokeStyle = r.color.main; R.lineWidth = 5; R.strokeRect(bx, by, bw, bh);
    R.fillStyle = r.hp > 30 ? '#111' : '#fff'; R.font = '900 34px system-ui'; R.textAlign = i === 0 ? 'right' : 'left';
    R.fillText(`HP ${r.hp}`, i === 0 ? bx + bw - 14 : bx + 14, by + 39);
    staminaBar(R, r, bx, by + bh + 8, bw, 12, i === 0, 22, true);
  });
  R.fillStyle = '#fff'; R.font = '900 42px system-ui'; R.textAlign = 'center'; R.fillText('VS', RW / 2, 150);

  // the stage, edge to edge
  R.drawImage(sceneCanvas, 0, REEL.arenaY);
  R.strokeStyle = 'rgba(255,211,78,0.35)'; R.lineWidth = 3;
  R.strokeRect(1, REEL.arenaY, RW - 2, REEL.arenaH);
  if (turnInfo) {
    R.font = 'bold 32px system-ui';
    const w = R.measureText(turnInfo).width + 36;
    R.fillStyle = 'rgba(0,0,0,0.55)'; R.beginPath(); R.roundRect(RW / 2 - w / 2, REEL.arenaY + 16, w, 46, 23); R.fill();
    R.fillStyle = '#ffd34e'; R.textAlign = 'center'; R.fillText(turnInfo, RW / 2, REEL.arenaY + 50);
  }

  if (banner && now <= banner.until) {
    const cy = REEL.arenaY + REEL.arenaH * 0.36;
    R.fillStyle = 'rgba(0,0,0,0.55)'; R.fillRect(0, cy - 110, RW, 190);
    R.textAlign = 'center'; R.lineWidth = 10; R.strokeStyle = '#000';
    R.font = '900 110px system-ui'; R.strokeText(banner.text, RW / 2, cy + 8);
    R.fillStyle = banner.color || '#ffd34e'; R.fillText(banner.text, RW / 2, cy + 8);
    if (banner.sub) { R.font = 'bold 40px system-ui'; R.fillStyle = '#fff'; R.fillText(banner.sub, RW / 2, cy + 62); }
  }

  // compact strip: each robot's plan (current move highlighted), shout and thought
  robots.forEach((r, i) => {
    const top = REEL.stripY + i * 206;
    R.fillStyle = r.color.main; R.fillRect(40, top + 6, 8, 180);
    R.textAlign = 'left'; R.font = '900 34px system-ui'; R.fillStyle = r.color.main;
    R.fillText(r.name, 66, top + 38);
    if (r.shout && !r.thinking) {
      const nw = R.measureText(r.name).width;
      R.font = '900 italic 30px system-ui'; R.fillStyle = '#ffd34e';
      R.fillText(`🗯 ${r.shout}`, 66 + nw + 24, top + 38);
    }
    let x = 66;
    R.font = 'bold 28px system-ui';
    if (r.thinking) {
      R.fillStyle = '#ffd34e'; R.fillText('thinking' + '.'.repeat(1 + (Math.floor(now / 300) % 3)), x, top + 88);
    } else {
      // chips wrap onto up to 3 rows (the showcase lists a whole move set)
      const many = r.plan.length > 5;
      R.font = `bold ${many ? 24 : 28}px system-ui`;
      const ch = many ? 40 : 46;
      let row = 0;
      r.plan.forEach((m, k) => {
        const lbl = labelOf(m, r.character), w = R.measureText(lbl).width + (many ? 26 : 34);
        if (x + w > RW - 40 && x > 66) { x = 66; row++; }
        if (row > 2) return;
        const cy = top + 54 + row * (ch + 8);
        R.globalAlpha = k < r.planIdx && !many ? 0.35 : 1;
        R.fillStyle = k === r.planIdx ? '#ffd34e' : '#2a3042';
        R.beginPath(); R.roundRect(x, cy, w, ch, ch / 2); R.fill();
        R.fillStyle = k === r.planIdx ? '#111' : '#e6e8ef'; R.fillText(lbl, x + (many ? 13 : 17), cy + ch * 0.71);
        R.globalAlpha = 1;
        x += w + (many ? 9 : 12);
      });
    }
    if (r.thought && !r.thinking) {
      R.font = 'italic 27px system-ui'; R.fillStyle = '#b4bacb';
      wrapText(R, `“${r.thought}”`, RW - 120).slice(0, 2).forEach((ln, k) => R.fillText(ln, 66, top + 138 + k * 32));
    }
  });
}

// Draws the stage, both fighters and effects into one view. A view sets the drawing globals
// (ctx, H, GROUND, S) for the duration; effects are stored in arena coordinates and mapped by drawFx.
function drawScene(view, frames, now) {
  const saved = [ctx, H, GROUND, S, viewName];
  [ctx, H, GROUND, S, viewName] = [view.ctx, view.height, view.ground, view.scale, view.name];
  const k = S / BASE_S;
  ctx.save();
  ctx.scale(view.res || 1, view.res || 1);
  if (now < shake.until) ctx.translate((Math.random() - 0.5) * shake.mag * k, (Math.random() - 0.5) * shake.mag * k);
  drawStage();
  if (frames) {
    frames = stageFrames(frames, now);
    frames.forEach((fr, i) => { (robots[i].disp ||= {})[view.name] = fr.x; });
    // draw the robot who is attacking last so its strike is in front
    const order = anim && isAttack(robots[0], anim.result.acts[0]) ? [1, 0] : [0, 1];
    const vis = robots.map((r) => robotVis(r, now));
    if (use3d()) {
      Render3D.draw(ctx, view, Render3D.fightersFromGame(robots, anim, animP(now), frames, now), now);
      for (const i of order) drawRobotExtras(robots[i], frames[i].x, hipYOf(frames[i].pose, frames[i].lift * k), frames[i].f, null, vis[i]);
    } else {
      for (const i of order) drawRobot(robots[i], frames[i].x, frames[i].pose, frames[i].lift * k, frames[i].f, null, vis[i]);
    }
    drawTags(frames);
  }
  drawFx(now);
  ctx.restore();
  [ctx, H, GROUND, S, viewName] = saved;
}

function frame(now) {
  let frames = null;
  if (robots.length) {
    const p = animP(now);
    if (anim && !anim.swingFired && p > 0.22) {
      anim.swingFired = true;
      anim.result.acts.forEach((a, i) => {
        const m = moveOf(robots[i], a);
        if (Engine.isAttackMove(m)) Sfx.play('swing', { sword: m.weapon === 'sword', heavy: m.speed <= 1 });
      });
    }
    if (anim && !anim.hitFired && p > 0.45) { anim.hitFired = true; applyHitFx(anim.result); }
    frames = robots.map((r) => robotFrame(r, now));
    frames.forEach((fr, i) => { robots[i].drawF = fr.f; });
  }
  drawScene(ARENA_VIEW, frames, now);
  if (robots.length) drawHud();
  drawBanner(now);
  if (card) drawCard(ctx, W, H, now);
  if (reelMode()) {
    drawScene(REEL_VIEW, frames, now);
    drawReel(now);
  }
  if (koFlash && now - koFlash < 420) {
    const a = 0.85 * (1 - (now - koFlash) / 420);
    for (const [c, w, h] of [[ctx, W, H], [rctx, RW, RH]]) { c.fillStyle = `rgba(255,255,255,${a})`; c.fillRect(0, 0, w, h); }
  }
  if (anim && animP(now) >= 1) { const done = anim.resolve; anim = null; done(); }
  requestAnimationFrame(frame);
}

const reelMode = () => document.body.dataset.tab === 'replays' && $('format').value === 'reel';

// ---------- 3D fighters (render3d/) ----------
// Realistic Mixamo fighters drawn by render3d/renderer.js in place of the stick robots; 2D is the fallback.
const ARENA_VIEW = { name: 'arena', ctx, width: W, height: H, ground: GROUND, scale: S };
// The reel's stage: the same 1000px-wide arena drawn taller (more sky) with bigger fighters, at 1080px wide.
const REEL_VIEW = { name: 'reel', ctx: sctx, width: W, height: REEL.arenaH / (RW / W), ground: REEL.arenaH / (RW / W) - 72, scale: 1.95, res: RW / W };
function use3d() {
  if ($('renderer').value !== '3d' || !window.Render3D || Render3D.failed) return false;
  if (!Render3D.loading) {
    $('renderer').options[0].textContent = '3D realistic (loading…)';   // 2D keeps drawing meanwhile
    Render3D.load().then(() => { $('renderer').options[0].textContent = '3D realistic'; });
  }
  return Render3D.ready;
}
function initRendererChoice() {
  const store = (v) => { try { localStorage.setItem('renderer', v); } catch { /* private mode */ } };
  try { $('renderer').value = localStorage.getItem('renderer') || '2d'; } catch { /* private mode */ }
  $('renderer').addEventListener('change', () => store($('renderer').value));
  addEventListener('render3d-failed', () => {
    $('renderer').value = '2d';
    log(`3D fighters could not load (${(Render3D.error && Render3D.error.message) || 'unknown error'}) — showing 2D classic.`, 'big');
  });
}

// ---------- init ----------
async function init() {
  renderMovesTab();
  initRendererChoice();
  const data = await (await fetch('/api/models')).json();
  models = data.models;
  for (const [sel, def] of [['model1', 'claude-sonnet-5-5'], ['model2', 'claude-haiku-5-5']]) {
    $(sel).innerHTML = Object.entries(models).map(([id, name]) => `<option value="${id}">${name}</option>`).join('');
    $(sel).value = def;
  }
  for (const [sel, def] of [['char1', 'brawler'], ['char2', 'swordsman']]) {
    $(sel).innerHTML = Object.entries(CHARACTERS).map(([id, c]) => `<option value="${id}">${c.name}</option>`).join('');
    $(sel).value = def;
  }
  const syncPreview = () => {
    if (running) return;
    const sides = uiSides(), names = displayNames(sides);
    robots = sides.map((s, i) => makeRobot(i, s, names[i]));
    $('name1').placeholder = modelName(sides[0].model); $('name2').placeholder = modelName(sides[1].model);
    robots.forEach((r) => renderBrainPanel(r));
  };
  ['model1', 'model2', 'name1', 'name2', 'char1', 'char2'].forEach((id) => $(id).addEventListener('input', syncPreview));
  syncPreview();
  $('fightBtn').addEventListener('click', startSeries);
  $('stopBtn').addEventListener('click', () => { stopRequested = true; });
  $('refreshBoard').addEventListener('click', loadLeaderboard);
  $('stopReplayBtn').addEventListener('click', () => { stopRequested = true; });
  $('refreshReplays').addEventListener('click', () => { loadReplays(); loadVideos(); });
  $('openFolder').addEventListener('click', () => fetch('/api/videos/open-folder', { method: 'POST' }));
  $('videoList').addEventListener('click', (e) => {
    const btn = e.target.closest('.share-btn');
    if (btn) shareVideo(btn.dataset.file);
  });
  $('replayList').addEventListener('click', (e) => {
    const btn = e.target.closest('.play-btn');
    if (btn) playReplay(btn.dataset.id);
  });
  ['cardsOn', 'showcaseOn', 'introText', 'outroText', 'introSec', 'outroSec'].forEach((id) => $(id).addEventListener('input', saveSettings));
  $('resetCards').addEventListener('click', () => { $('introText').value = DEFAULT_INTRO; $('outroText').value = DEFAULT_OUTRO; saveSettings(); });
  const soundLabel = () => { $('soundBtn').textContent = Sfx.muted ? '🔇 Sound off' : '🔊 Sound on'; };
  $('soundBtn').addEventListener('click', () => { Sfx.resume(); Sfx.setMuted(!Sfx.muted); soundLabel(); });
  soundLabel();
  const showTab = (tab) => {
    document.body.dataset.tab = tab;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    if (tab === 'replays') { loadReplays(); loadVideos(); }
    document.body.classList.toggle('reel', reelMode());
  };
  $('format').addEventListener('change', () => document.body.classList.toggle('reel', reelMode()));
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  showTab('live');
  loadLeaderboard();
  await loadSettings();
  requestAnimationFrame(frame);
  // Optional URL setup, e.g. ?m1=random&m2=random&c2=swordsman&speed=120&autostart
  const q = new URLSearchParams(location.search);
  for (const [param, id] of [['m1', 'model1'], ['m2', 'model2'], ['c1', 'char1'], ['c2', 'char2'], ['n1', 'name1'], ['n2', 'name2'],
    ['speed', 'speed'], ['turns', 'maxTurns'], ['steps', 'steps'], ['series', 'series']]) {
    if (q.has(param)) $(id).value = q.get(param);
  }
  if (q.has('format')) $('format').value = q.get('format');
  if (q.has('record')) $('recordVideo').checked = q.get('record') !== '0';
  if (q.has('showcase')) settings.showcase = q.get('showcase') !== '0';   // this page only, not saved
  if (q.has('tab')) showTab(q.get('tab'));
  syncPreview();
  if (q.has('replay')) playReplay(q.get('replay'));
  else if (q.has('autostart')) startSeries();
}
init();
