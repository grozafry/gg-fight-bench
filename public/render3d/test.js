// Standalone test bench for the 3D renderer: a scripted fight resolved by the real engine, a scrubber
// for tuning clip impact times, and alignment guides for the 2D overlay mapping.
// URL params: mode=script|scrub, c1, c2, a1, a2, p, speed, strip=0.1,0.3,... (renders a p filmstrip).
import manifest from './manifest.js';
import { createRenderer3D } from './renderer.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const VIEWS = {
  arena: { width: 1000, height: 560, ground: 500, scale: 1.4 },
  reel: { width: 1000, height: 1300, ground: 1000, scale: 2.2 },
};
const HITSTOP = 110;

for (const id of ['mode', 'c1', 'c2', 'speed', 'p']) if (q.has(id)) $(id).value = q.get(id);
const fillActions = () => {
  for (const [sel, c] of [['a1', $('c1').value], ['a2', $('c2').value]]) {
    const keep = $(sel).value || q.get(sel);
    $(sel).innerHTML = [...Engine.movesOf(c), 'get_up', 'stunned'].map((a) => `<option>${a}</option>`).join('');
    if (keep && [...$(sel).options].some((o) => o.value === keep)) $(sel).value = keep;
  }
};
fillActions();
['c1', 'c2'].forEach((id) => $(id).addEventListener('change', () => { fillActions(); resetFight(); }));

let R = null;
try {
  R = await createRenderer3D(manifest, { log: (m) => console.log(`[3D] ${m}`) });
} catch (e) {
  $('status').textContent = `3D renderer failed: ${e.stack || e}`;
  throw e;
}

// ---------- scripted fight ----------
const SCRIPTS = {
  brawler: ['move_forward', 'dash_forward', 'jab', 'punch', 'kick', 'low_kick', 'uppercut', 'sweep', 'throw', 'double_kick',
    'high_kick', 'block', 'jump_kick', 'crouch', 'parry', 'low_block', 'jump', 'backdash', 'move_forward', 'jab'],
  swordsman: ['move_forward', 'wait', 'block', 'slash', 'thrust', 'low_block', 'jump', 'rising_slash', 'wait', 'parry',
    'overhead_slash', 'spin_slash', 'shoulder_bash', 'low_slash', 'jump_slash', 'thrust', 'backdash', 'crouch', 'slash', 'wait'],
};
let fighters, step, stepNo, koAt;
function resetFight() {
  fighters = [0, 1].map((i) => ({ ...Engine.newFighter(i, $(`c${i + 1}`).value), endPose: null, flashUntil: 0 }));
  step = null; stepNo = 0; koAt = 0;
}
resetFight();

function nextStep(now) {
  const dist = Math.abs(fighters[0].x - fighters[1].x);
  const planned = fighters.map((f, i) => {
    if (dist > 220) return 'dash_forward';
    const s = SCRIPTS[f.character];
    return s[(stepNo + i * 3) % s.length];
  });
  stepNo++;
  step = { result: Engine.resolveStep(fighters, planned), start: now, dur: +$('speed').value || 750, frozen: 0, hitFired: false };
}

function stepP(now) {
  if (!step) return 0;
  if (step.freezeUntil && now < step.freezeUntil) return step.freezeP;
  return clamp((now - step.start - step.frozen) / step.dur, 0, 1);
}

function advance(now) {
  if (koAt) { if (now - koAt > 4000) resetFight(); else return; }
  if (!step) nextStep(now);
  const p = stepP(now);
  if (!step.hitFired && p > 0.45) {
    step.hitFired = true;
    for (const e of step.result.events) {
      if (e.type !== 'hit') continue;
      fighters[e.on].flashUntil = now + 260 + HITSTOP;
      if (!step.freezeUntil) Object.assign(step, { freezeP: p, freezeUntil: now + HITSTOP, frozen: step.frozen + HITSTOP });
    }
  }
  if (p >= 1) {
    step.result.after.forEach((a, i) => Object.assign(fighters[i], { x: a.x, hp: a.hp, status: a.status, stamina: a.stamina }));
    step = null;
    if (fighters.some((f) => f.hp <= 0)) {
      koAt = now;
      const w = fighters[0].hp > fighters[1].hp ? 0 : 1;
      fighters[w].endPose = 'win'; fighters[1 - w].endPose = 'ko';
    }
  }
}

// Same placement rules as game.js robotFrame.
function states(res, p, now, stepId, dur) {
  return fighters.map((f, i) => {
    let x = f.x, facing = Math.sign(fighters[1 - i].x - f.x) || (i ? -1 : 1);
    const hitEv = res && res.events.find((e) => e.type === 'hit' && e.on === i);
    const m = res && Engine.moveOf(f.character, res.acts[i]);
    if (res) {
      x = p < 0.45 ? lerp(res.x0[i], res.x1[i], ease(clamp(p / 0.4, 0, 1))) : lerp(res.x1[i], res.x2[i], ease(clamp((p - 0.45) / 0.35, 0, 1)));
      facing = Math.sign(res.x1[1 - i] - res.x1[i]) || facing;
    }
    return {
      character: f.character, x, facing, act: res ? res.acts[i] : null, p, stepId, stepMs: dur,
      interrupted: !!(res && res.interrupted[i]), hit: hitEv ? hitEv.h || 'mid' : null,
      knocked: !!(hitEv && res.after[i].status === 'down'), attacking: !!(m && Engine.isAttackMove(m)),
      status: f.status, endPose: f.endPose, flash: now < f.flashUntil && Math.floor(now / 55) % 2 === 0,
    };
  });
}

// ---------- scrub mode ----------
function scrubResult() {
  const acts = [$('a1').value, $('a2').value];
  const ranges = acts.map((a, i) => (Engine.moveOf(fighters[i].character, a) || {}).range).filter(Boolean);
  const d = clamp(ranges.length ? Math.min(...ranges) - 10 : 110, 70, 200);
  const fs = fighters.map((f, i) => ({ ...f, x: 500 + (i ? d / 2 : -d / 2), status: null, hp: 100, stamina: 100 }));
  const planned = acts.map((a) => (Engine.moveOf('brawler', a) || Engine.moveOf('swordsman', a) ? a : 'wait'));
  const forced = acts.map((a) => (a === 'get_up' ? 'down' : a === 'stunned' ? 'stunned' : null));
  fs.forEach((f, i) => { f.status = forced[i]; });
  const res = Engine.resolveStep(fs, planned);
  fighters.forEach((f, i) => { f.x = fs[i].x; f.status = null; f.endPose = null; });
  return res;
}

// ---------- drawing ----------
function drawStage(c, v) {
  const sky = c.createLinearGradient(0, 0, 0, v.ground);
  sky.addColorStop(0, '#0b1030'); sky.addColorStop(1, '#3a1c48');
  c.fillStyle = sky; c.fillRect(0, 0, v.width, v.height);
  const floor = c.createLinearGradient(0, v.ground, 0, v.height);
  floor.addColorStop(0, '#2a2f42'); floor.addColorStop(1, '#11131c');
  c.fillStyle = floor; c.fillRect(0, v.ground, v.width, v.height - v.ground);
  c.strokeStyle = 'rgba(255,211,78,0.5)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, v.ground); c.lineTo(v.width, v.ground); c.stroke();
}

function drawGuides(c, v, fs, p) {
  c.save();
  c.strokeStyle = 'rgba(0,255,200,0.7)'; c.lineWidth = 1; c.setLineDash([4, 4]);
  for (const f of fs) {
    const top = v.ground - 250 * (v.scale / 1.4);
    c.beginPath(); c.moveTo(f.x, v.ground + 10); c.lineTo(f.x, top - 10); c.stroke();
    c.beginPath(); c.moveTo(f.x - 30, top); c.lineTo(f.x + 30, top); c.stroke();
  }
  c.setLineDash([]);
  c.fillStyle = '#fff'; c.font = 'bold 16px system-ui'; c.textAlign = 'left';
  c.fillText(`p=${p.toFixed(2)}  ${fs.map((f) => `${f.act || f.endPose || f.status || 'idle'}${f.hit ? ` (hit ${f.hit})` : ''}`).join('  vs  ')}`, 12, 24);
  if (Math.abs(p - 0.45) < 0.04) { c.fillStyle = '#ffd34e'; c.font = '900 28px system-ui'; c.fillText('IMPACT', 12, 60); }
  c.restore();
}

function drawView(canvas, v, fs, now, p) {
  const c = canvas.getContext('2d');
  drawStage(c, v);
  R.draw(c, v, fs, now);
  if ($('guides').checked) drawGuides(c, v, fs, p);
}

// Filmstrip of one step at several p values, 2 columns × 3 rows of 500×400 crops.
function drawStrip(ps) {
  const res = scrubResult();
  const tmp = document.createElement('canvas'); tmp.width = 1000; tmp.height = 560;
  const out = $('reel').getContext('2d');
  out.fillStyle = '#000'; out.fillRect(0, 0, 1000, 1300);
  const dur = +$('speed').value || 750;
  let now = 100000;
  ps.slice(0, 6).forEach((p, k) => {
    // Play up to p at 60 fps from earlier in the step, so crossfades and the sword trail are realistic.
    now += 5000;
    for (let pp = Math.max(0, p - 0.3); pp < p; pp += 16 / dur, now += 16) R.render(VIEWS.arena, states(res, pp, now, k + 1, dur), now);
    const fs = states(res, p, now, k + 1, dur);
    drawView(tmp, VIEWS.arena, fs, now, p);
    out.drawImage(tmp, 250, 140, 500, 420, (k % 2) * 500, Math.floor(k / 2) * 430, 500, 420);
  });
  drawView($('arena'), VIEWS.arena, states(res, ps[0], now, 1, 750), now, ps[0]);
}

// ---------- loop ----------
let frames = 0, fpsAt = performance.now(), fps = 0, scrubKey = '', scrubRes = null;
function frame(now) {
  let fs, p;
  if ($('mode').value === 'scrub') {
    const key = `${$('a1').value}|${$('a2').value}|${$('c1').value}|${$('c2').value}`;
    if (key !== scrubKey) { scrubKey = key; scrubRes = scrubResult(); }
    p = +$('p').value;
    fs = states(scrubRes, p, now, key, +$('speed').value || 750);
    if (q.has('end')) {   // e.g. end=win,ko or end=,down: between-step poses
      const e = q.get('end').split(',');
      fs = fs.map((f, i) => ({ ...f, act: null, endPose: ['win', 'ko', 'hit'].includes(e[i]) ? e[i] : null, status: ['down', 'stunned'].includes(e[i]) ? e[i] : null }));
    }
  } else {
    advance(now);
    p = stepP(now);
    fs = states(step && step.result, p, now, step ? step.start : 0, step ? step.dur : 750);
  }
  $('pv').textContent = p.toFixed(2);
  drawView($('arena'), VIEWS.arena, fs, now, p);
  drawView($('reel'), VIEWS.reel, fs, now, p);
  frames++;
  if (now - fpsAt > 1000) {
    fps = Math.round((frames * 1000) / (now - fpsAt)); frames = 0; fpsAt = now;
    const rep = R.report();
    $('status').textContent = `${fps} fps (two views per frame)${R.usingStandIn ? ' · Xbot stand-in' : ''}\n`
      + rep.map((r, i) => `P${i + 1}: ${Object.entries(r).flatMap(([c, acts]) => Object.entries(acts).map(([a, s]) => `${c}:${a}→${s}`)).join(', ')}`).join('\n');
  }
  requestAnimationFrame(frame);
}

if (q.has('strip')) {
  $('mode').value = 'scrub';
  $('reel').style.width = '1000px';
  drawStrip(q.get('strip').split(',').map(Number));
  $('status').textContent = JSON.stringify(R.report());
  document.title = 'ready';
} else {
  requestAnimationFrame(frame);
  setTimeout(() => { document.title = 'ready'; }, 500);
}
