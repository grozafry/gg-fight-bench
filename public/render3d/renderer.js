// Realistic 3D fighters for GG Fight Bench, rendered with three.js into an offscreen WebGL canvas and
// composited into the game's 2D canvases.
//
// Scene units are the view's pixels: x = world x (0..1000), y = height above the ground line, z = depth
// (+z toward the viewer). An orthographic camera tilted down by camera.tilt keeps x exact and puts
// the feet (y = 0, z = 0) exactly on the view's ground line, so the 2D overlays stay aligned.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadAssets, prepareMaterials, bindClip, canon, restSkeleton } from './assets.js';
import { synthClip } from './synth.js';
import { makeSword, makeTrail } from './sword.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const IMPACT_P = 0.45;
const HIT_HIGH = new Set(['high', 'overhead']);

export async function createRenderer3D(M, { log = console.log } = {}) {
  const assets = await loadAssets(M, log);
  const tilt = THREE.MathUtils.degToRad(M.camera.tilt);

  const glCanvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.OrthographicCamera(0, 1000, 500, -60, 1, 8000);
  const CAM_DIST = 3000;
  camera.position.set(0, CAM_DIST * Math.sin(tilt), CAM_DIST * Math.cos(tilt));
  camera.rotation.set(-tilt, 0, 0);

  const lights = makeLights(scene);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // One rig per side per character (each a clone), so either side can use any character, even both the same.
  const rigs = [0, 1].map((i) => Object.fromEntries(Object.entries(assets.models)
    .map(([c, model]) => [c, makeRig(SkeletonUtils.clone(model), i, M, assets.clips)])));
  const allRigs = rigs.flatMap((side) => Object.values(side));
  allRigs.forEach((r) => scene.add(r.root));
  const rigOf = (i, f) => rigs[i][f.character] || Object.values(rigs[i])[0];

  let lastUpdate = -1, size = { w: 0, h: 0 };

  // Pose both fighters for this moment. Runs once per `now`, however many views are rendered.
  function update(fighters, now) {
    if (now === lastUpdate) return;
    const dt = lastUpdate < 0 ? 0 : Math.min(0.1, (now - lastUpdate) / 1000);
    lastUpdate = now;
    fighters.forEach((f, i) => {
      const rig = rigOf(i, f);
      for (const r of Object.values(rigs[i])) r.root.visible = r === rig;
      rig.update(f, now, dt);
    });
  }

  // Renders one view. Returns the region of the shared WebGL canvas holding it, valid until the next call.
  function render(view, fighters, now) {
    update(fighters, now);
    const res = view.res || 1;
    const w = Math.round(view.width * res), h = Math.round(view.height * res);
    if (w > size.w || h > size.h) {
      size = { w: Math.max(w, size.w), h: Math.max(h, size.h) };
      renderer.setSize(size.w, size.h, false);
    }
    renderer.setViewport(0, size.h - h, w, h);
    renderer.setScissor(0, size.h - h, w, h);
    renderer.setScissorTest(true);
    Object.assign(camera, { left: 0, right: view.width, top: view.ground, bottom: view.ground - view.height });
    camera.updateProjectionMatrix();
    const s = view.scale;   // robot units → view pixels, exactly like the 2D robots
    allRigs.forEach((r) => r.place(s));
    const below = Math.max(view.height - view.ground, 10) / Math.sin(tilt) + 50;
    floor.scale.set(view.width * 3, below + 40 * s, 1);
    floor.position.set(view.width / 2, 0, below / 2 - 20 * s);
    lights.fit(view, s);
    renderer.render(scene, camera);
    return { canvas: glCanvas, sx: 0, sy: 0, sw: w, sh: h };
  }

  // Render and immediately composite into a 2D context at (0, 0, view.width, view.height).
  function draw(ctx, view, fighters, now) {
    const r = render(view, fighters, now);
    ctx.drawImage(r.canvas, r.sx, r.sy, r.sw, r.sh, 0, 0, view.width, view.height);
  }

  // Which source each action ends up using, per player (for debugging / the test page).
  const report = () => rigs.map((side) => Object.fromEntries(Object.entries(side).map(([c, r]) => [c, r.report()])));

  return { render, draw, report, usingStandIn: assets.usingStandIn, rigs, scene };
}

function makeLights(scene) {
  scene.add(new THREE.HemisphereLight(0xc4d6ff, 0x2a2233, 0.9));
  const key = new THREE.DirectionalLight(0xfff0dd, 2.4);
  const fill = new THREE.DirectionalLight(0x9db8ff, 0.6);
  const top = new THREE.DirectionalLight(0xffffff, 1.3);   // high and behind: casts the floor shadows toward the viewer
  const back = new THREE.DirectionalLight(0xdfe8ff, 1.6);  // rim from behind
  top.castShadow = true;
  top.shadow.mapSize.set(2048, 2048);
  top.shadow.bias = -0.0005;
  top.shadow.normalBias = 0.5;
  for (const l of [key, fill, top, back]) { scene.add(l); scene.add(l.target); }
  return {
    fit(view, s) {
      const cx = view.width / 2;
      const at = (l, dx, dy, dz) => { l.target.position.set(cx, 80 * s, 0); l.position.set(cx + dx * s, dy * s, dz * s); };
      at(key, -500, 700, 900);
      at(fill, 600, 200, 700);
      at(top, 0, 1000, -350);
      at(back, 200, 450, -900);
      const sc = top.shadow.camera;
      Object.assign(sc, { left: -view.width * 0.6, right: view.width * 0.6, top: 450 * s, bottom: -450 * s, near: 10, far: 3000 * s });
      sc.updateProjectionMatrix();
    },
  };
}

// ---------- one fighter ----------
function makeRig(source, i, M, rawClips) {
  const root = new THREE.Group();     // placed at the fighter's x on the floor; scaled per view
  const pivot = new THREE.Group();    // facing
  const model = new THREE.Group();    // normalises the source to M.height robot units, feet on the floor
  root.add(pivot); pivot.add(model); model.add(source);

  const uniforms = { uRim: { value: new THREE.Color(M.colors[i]).multiplyScalar(M.rim) }, uFlash: { value: 0 } };
  prepareMaterials(source, M, i, uniforms);

  const bones = {};
  source.traverse((o) => { if (o.isBone && !bones[canon(o.name)]) bones[canon(o.name)] = o; });
  if (!bones.Hips) throw new Error(`player ${i + 1} model has no Mixamo skeleton (no Hips bone)`);

  // Normalise size: bind-pose height → M.height, compensating the camera tilt so it projects exactly.
  source.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(source);
  const k = M.height / Math.cos(THREE.MathUtils.degToRad(M.camera.tilt)) / (box.max.y - box.min.y);
  const hipsW = bones.Hips.getWorldPosition(new THREE.Vector3());
  model.scale.setScalar(k);
  model.position.set(-hipsW.x * k, -box.min.y * k, -hipsW.z * k);
  model.updateMatrixWorld(true);

  const rig = { root, pivot, model, bones, hipsRest: bones.Hips.position.clone() };
  rig.invModelQ = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  rig.rest = restSkeleton(source, model);
  rig.restLocal = new Map();
  source.traverse((o) => { if (o.isBone) rig.restLocal.set(o, { q: o.quaternion.clone(), p: o.position.clone() }); });
  rig.resetPose = () => { for (const [b, r] of rig.restLocal) { b.quaternion.copy(r.q); b.position.copy(r.p); } model.updateMatrixWorld(true); };
  rig.bindW = new Map([...rig.restLocal.keys()].map((b) => [b, b.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.invModelQ)]));
  rig.hipsModelY = model.worldToLocal(bones.Hips.getWorldPosition(new THREE.Vector3())).y;
  const feet = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].filter((n) => bones[n]);
  rig.restFootY = Math.min(...feet.map((n) => model.worldToLocal(bones[n].getWorldPosition(new THREE.Vector3())).y));

  const ring = makeRing(M.colors[i]);
  root.add(ring);

  const sword = makeSword(M.sword.length);
  attachSword(sword, rig, M);
  const trail = makeTrail(M.colors[i]);
  root.add(trail.mesh);

  const mixer = new THREE.AnimationMixer(source);
  const library = makeLibrary(rig, M, rawClips, mixer);
  const anim = { cur: null, prev: null, yaw: null, z: 0, lift: 0 };
  let character = null;

  rig.update = (F, now, dt) => {
    if (F.character !== character) { character = F.character; sword.visible = character === 'swordsman'; }
    const seg = planSegment(F, M);
    const entry = library.get(seg.action, character);
    if (!anim.cur || anim.cur.key !== seg.key) switchTo(anim, entry, seg, now, M);
    const cur = anim.cur;
    cur.action.time = clipTime(cur, F, now, M);
    const w = clamp((now - cur.since) / (M.crossfade * 1000), 0, 1);
    cur.action.setEffectiveWeight(anim.prev ? w : 1);
    if (anim.prev) {
      anim.prev.action.setEffectiveWeight(1 - w);
      if (w >= 1) { anim.prev.action.stop(); anim.prev = null; }
    }
    mixer.update(0);

    // Facing (turned slightly toward the camera), depth order and airborne lift.
    const turn = THREE.MathUtils.degToRad(90 - M.turnToCamera);
    const yaw = (F.facing >= 0 ? 1 : -1) * turn;
    anim.yaw = anim.yaw === null ? yaw : anim.yaw + (yaw - anim.yaw) * clamp(dt * 10, 0, 1);
    pivot.rotation.y = anim.yaw;
    anim.z += ((F.attacking ? 8 : -8) - anim.z) * clamp(dt * 8, 0, 1);
    anim.lift = seg.air ? Math.sin(clamp(F.p, 0, 1) * Math.PI) * seg.air * (F.hit && F.p > IMPACT_P ? 1 - clamp((F.p - IMPACT_P) * 3, 0, 1) : 1) : 0;
    anim.x = F.x;
    uniforms.uFlash.value = F.flash ? 0.3 : 0;

    // Sword trail, sampled in root space at unit scale so every view can share it.
    if (sword.visible) {
      rig.place(1);
      root.updateMatrixWorld(true);
      const base = root.worldToLocal(sword.localToWorld(sword.userData.base.clone()));
      const tip = root.worldToLocal(sword.localToWorld(sword.userData.tip.clone()));
      trail.update(now, base, tip, swordStrike(F));
    } else trail.update(now, null, null, false);
  };

  rig.place = (s) => {
    root.scale.setScalar(s);
    root.position.set(anim.x ?? 0, anim.lift * s, anim.z * s);
  };
  rig.report = () => library.report();
  return rig;
}

function makeRing(color) {
  const g = new THREE.Group();
  const mat = (opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(38, 46, 64), mat(0.9));
  const glow = new THREE.Mesh(new THREE.RingGeometry(26, 62, 64), mat(0.25));
  for (const m of [glow, ring]) { m.rotation.x = -Math.PI / 2; m.position.y = 0.6; m.renderOrder = 2; g.add(m); }
  return g;
}

// Parent the sword to the right hand so the blade leaves the fist along the thumb (forward in T-pose),
// edge vertical, grip in the palm.
function attachSword(sword, rig, M) {
  const { bones, model } = rig;
  const hand = bones.RightHand;
  if (!hand) return;
  rig.resetPose();
  const mid = bones.RightHandMiddle1 || hand;
  const palm = model.worldToLocal(hand.getWorldPosition(new THREE.Vector3()))
    .lerp(model.worldToLocal(mid.getWorldPosition(new THREE.Vector3())), 0.55)
    .add(new THREE.Vector3(...M.sword.grip).divideScalar(model.scale.x));
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
  const swordQ = new THREE.Quaternion().setFromRotationMatrix(basis)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...M.sword.rotate.map(THREE.MathUtils.degToRad))));
  hand.add(sword);
  sword.position.copy(hand.worldToLocal(model.localToWorld(palm)));
  sword.quaternion.copy(rig.bindW.get(hand).clone().invert().multiply(swordQ));
  // Size the sword in robot units whatever the bone space units are.
  const handScale = hand.getWorldScale(new THREE.Vector3()).x / rig.root.getWorldScale(new THREE.Vector3()).x;
  sword.scale.setScalar(1 / handScale);
}

const swordStrike = (F) => {
  const m = F.act && globalThis.Engine && Engine.moveOf(F.character, F.act);
  return !!(m && m.weapon === 'sword' && F.p > 0.15 && F.p < 0.75 && !F.interrupted);
};

// ---------- clip library ----------
function makeLibrary(rig, M, rawClips, mixer) {
  const bound = new Map();   // clip name → { clip, meta, source, actions: [a, b] } | null
  const used = new Map();    // "character:action" → resolution note

  const real = (name) => {
    if (!bound.has(name)) {
      const raw = rawClips.get(name);
      if (!raw) bound.set(name, null);
      else {
        const meta = M.clips[name] || {};
        bound.set(name, withActions({ clip: bindClip(raw.clip, rig, meta, raw.skel), meta, source: `${raw.source}:${name}` }));
      }
    }
    return bound.get(name);
  };
  const synth = (name) => {
    const key = `synth:${name}`;
    if (!bound.has(key)) {
      const s = M.synthesizeMissing ? synthClip(name, rig) : null;
      bound.set(key, s ? withActions({ ...s, source: key }) : null);
    }
    return bound.get(key);
  };
  // Two mixer actions per clip, so a clip can crossfade into a fresh copy of itself.
  const withActions = (e) => {
    const copy = e.clip.clone();
    e.actions = [mixer.clipAction(e.clip), mixer.clipAction(copy)];
    e.duration = e.clip.duration;
    return e;
  };

  const entryFor = (action, character) => {
    const a = M.actions;
    const v = (a[character] && a[character][action]) || a.common[action] || action;
    return typeof v === 'string' ? { clip: v } : v;
  };

  return {
    // Resolve a game action to a playable clip: file → fallbacks → procedural → idle.
    get(action, character) {
      const entry = entryFor(action, character);
      const chain = [entry.clip, ...(M.fallbacks[entry.clip] || [])];
      let found = null;
      for (const n of chain) if ((found = real(n))) break;
      if (!found) for (const n of chain) if ((found = synth(n))) break;
      if (!found) found = real(entryFor('idle', character).clip) || real('idle') || synth('block');
      used.set(`${character}:${action}`, found ? found.source : 'none');
      return { ...entry, ...found };
    },
    report: () => Object.fromEntries(used),
  };
}

// ---------- what to play ----------
// Decides which action's clip should be showing for a fighter state, and a key that changes whenever a
// new play-through should start (the key changing is what triggers a crossfade).
function planSegment(F, M) {
  if (F.act) {
    const step = `${F.stepId}:`;
    if (F.hit && F.p >= IMPACT_P) {
      const action = F.knocked ? 'knockdown' : HIT_HIGH.has(F.hit) ? 'hit_head' : 'hit_body';
      return { action, key: step + action, kind: 'reaction' };
    }
    if (F.interrupted && F.p >= 0.32) return { action: 'idle', key: 'idle', kind: 'loop' };
    const entry = (M.actions[F.character] || {})[F.act] || M.actions.common[F.act];
    const until = entry && entry.until;
    if (until && F.p >= until) return { action: 'idle', key: 'idle', kind: 'loop' };
    return { action: F.act, key: step + F.act, kind: 'step', air: entry && entry.air };
  }
  if (F.status === 'down') return { action: 'knockdown', key: 'down', kind: 'held' };
  if (F.endPose === 'ko') return { action: 'ko', key: 'ko', kind: 'timed' };
  if (F.status === 'stunned') return { action: 'stunned', key: 'stunned', kind: 'loop' };
  if (F.endPose === 'win') return { action: 'victory', key: 'win', kind: 'timed' };
  if (F.endPose === 'hit') return { action: 'defeat', key: 'defeat', kind: 'timed' };
  return { action: 'idle', key: 'idle', kind: 'loop' };
}

function switchTo(anim, entry, seg, now, M) {
  const old = anim.cur;
  if (anim.prev) anim.prev.action.stop();
  // Use the clip's spare action if the outgoing segment is playing the same clip.
  const action = old && old.action === entry.actions[0] ? entry.actions[1] : entry.actions[0];
  action.reset().play();
  action.setEffectiveWeight(0);
  anim.prev = old && old.action !== action ? old : null;
  if (old && !anim.prev) old.action.stop();
  anim.cur = { ...seg, entry, action, since: now };
}

// Clip time for the current segment.
function clipTime(cur, F, now, M) {
  const { entry, kind } = cur;
  const meta = entry.meta || {};
  const dur = entry.duration;
  const stepSec = (F.stepMs || 750) / 1000;
  const { minRate, maxRate } = M.playback;
  const speed = meta.speed || 1;
  if (kind === 'held') return dur;
  if (meta.loop || kind === 'loop') {
    const rate = speed * (entry.clip && kind === 'step' ? clamp(0.75 / stepSec, 0.7, 2.5) : 1);
    return ((now / 1000) * rate) % dur;
  }
  if (kind === 'timed') return clamp(((now - cur.since) / 1000) * speed, 0, dur);
  if (kind === 'reaction') {
    const rate = clamp(Math.max(speed, dur / ((1 - IMPACT_P) * stepSec)), minRate, maxRate);
    return clamp((F.p - IMPACT_P) * stepSec * rate, 0, dur);
  }
  if (meta.fit) {
    const [p0, p1] = meta.fit;
    return clamp((F.p - p0) / (p1 - p0), 0, 1) * dur;
  }
  if (meta.impact !== undefined) {
    const rate = clamp(meta.impact / (IMPACT_P * stepSec), minRate, maxRate);
    return clamp(meta.impact + (F.p - IMPACT_P) * stepSec * rate, 0, dur);
  }
  return clamp(F.p * stepSec * speed, 0, dur);
}

// ---------- adapter for game.js ----------
// Builds the renderer's per-fighter state from the game's robots, current step animation and 2D frames
// (frames supply x and facing so 3D bodies sit exactly where the 2D overlays expect them).
export function fightersFromGame(robots, anim, p, frames, now) {
  const res = anim && anim.result;
  return robots.map((r, i) => {
    const hitEv = res && res.events.find((e) => e.type === 'hit' && e.on === i);
    const m = res && Engine.moveOf(r.character, res.acts[i]);
    return {
      character: r.character,
      x: frames[i].x,
      facing: frames[i].f,
      act: res ? res.acts[i] : null,
      p,
      stepId: anim ? anim.start : 0,
      stepMs: anim ? anim.dur : 750,
      interrupted: !!(res && res.interrupted[i]),
      hit: hitEv ? hitEv.h || 'mid' : null,
      knocked: !!(hitEv && res.after && res.after[i].status === 'down'),
      attacking: !!(m && Engine.isAttackMove(m)),
      status: r.status,
      endPose: r.endPose,
      flash: now < (r.flashUntil || 0) && Math.floor(now / 55) % 2 === 0,
    };
  });
}
