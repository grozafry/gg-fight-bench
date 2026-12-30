// Crude procedural clips for any Mixamo rig, used only when no real clip exists for an action.
// Poses aim limbs in the body frame; directions are [out, up, fwd] where out = away from the midline
// on that limb's side. lean/yaw/pitch are degrees (pitch < 0 falls backwards). y pins the hips at a
// fraction of standing height; otherwise the lowest foot is planted on the floor unless air is set.
import * as THREE from 'three';

const GUARD = {
  L: [[0.3, -0.75, 0.4], [-0.15, 0.8, 0.6]], R: [[0.3, -0.8, 0.25], [-0.2, 0.85, 0.45]],
  LL: [[0.12, -0.96, 0.22], [0.05, -0.97, -0.1]], RL: [[0.14, -0.96, -0.22], [0.05, -0.99, -0.06]], lean: 6,
};
const SGUARD = { ...GUARD, R: [[0.25, -0.85, 0.3], [-0.05, -0.15, 1]], L: [[0.25, -0.9, 0.2], [0.05, -0.5, 0.7]] };
const CROUCH = { LL: [[0.15, -0.4, 0.9], [0.05, -0.9, -0.45]], RL: [[0.18, -0.55, 0.6], [0.05, -0.6, -0.8]], lean: 22 };
const LUNGE = { LL: [[0.1, -0.55, 0.83], [0.05, -0.98, 0.15]], RL: [[0.1, -0.75, -0.65], [0.05, -0.9, -0.45]] };
const TUCK = { LL: [[0.1, -0.15, 1], [0.05, -1, 0.1]], RL: [[0.1, -0.45, 0.85], [0.05, -0.9, -0.4]], air: true };
const LYING = {
  pitch: -90, y: 0.14, lean: 0,
  L: [[0.9, 0.3, 0], [0.9, 0.5, 0]], R: [[0.9, 0.3, 0], [0.9, 0.5, 0]],
  LL: [[0.1, -1, 0], [0.1, -1, 0]], RL: [[0.15, -1, 0.05], [0.12, -1, 0]],
};
const DIZZY = { L: [[0.15, -1, 0.1], [0.1, -1, 0.2]], R: [[0.15, -1, 0.1], [0.1, -1, 0.2]] };
const KICK = { RL: [[-0.05, 0.05, 1], [-0.05, 0.08, 1]], lean: -22 };
const SWORD_UP = { R: [[0.15, 1, -0.1], [0, 0.5, -0.9]] };
const SWORD_DOWN = { R: [[0, 0.05, 1], [0, -0.3, 1]] };

// name → { len, impact | fit | loop, base, keys: [[time, pose overrides]] }
const SPECS = {
  jab: { len: 0.6, impact: 0.22, keys: [[0, {}], [0.22, { L: [[0.05, 0.12, 1], [0.03, 0.1, 1]], lean: 10, yaw: -10 }], [0.6, {}]] },
  punch: { len: 0.8, impact: 0.3, keys: [[0, {}], [0.14, { R: [[0.4, -0.6, -0.3], [0, 0.9, 0.3]] }], [0.3, { R: [[-0.08, 0.12, 1], [-0.08, 0.1, 1]], lean: 16, yaw: 18 }], [0.8, {}]] },
  uppercut: { len: 1, impact: 0.45, keys: [[0, {}], [0.25, { R: [[0.3, -0.9, 0.1], [0, 0.3, 0.9]], ...CROUCH }], [0.45, { R: [[0, 0.3, 1], [0, 1, 0.15]], lean: -8, yaw: 18 }], [1, {}]] },
  low_kick: { len: 0.8, impact: 0.32, keys: [[0, {}], [0.32, { RL: [[-0.15, -0.55, 0.85], [-0.1, -0.65, 0.75]], lean: -8 }], [0.8, {}]] },
  kick: { len: 1, impact: 0.42, keys: [[0, {}], [0.2, { RL: [[0, -0.3, 0.95], [0, -0.95, -0.3]], lean: -10 }], [0.42, KICK], [1, {}]] },
  high_kick: { len: 1.1, impact: 0.5, keys: [[0, {}], [0.25, { RL: [[0, 0.2, 0.98], [0, -0.9, 0.4]], lean: -15 }], [0.5, { RL: [[-0.05, 0.6, 0.8], [-0.05, 0.7, 0.72]], lean: -35 }], [1.1, {}]] },
  sweep: { len: 1, impact: 0.5, keys: [[0, {}], [0.2, CROUCH], [0.5, { ...CROUCH, RL: [[0.3, -0.3, 0.9], [0.3, -0.2, 0.93]], yaw: 40 }], [1, {}]] },
  double_kick: { len: 1.2, impact: 0.42, keys: [[0, {}], [0.2, { RL: [[0, -0.3, 0.95], [0, -0.95, -0.3]] }], [0.42, KICK], [0.6, {}], [0.8, { LL: [[-0.05, 0.4, 0.9], [-0.05, 0.5, 0.86]], lean: -30 }], [1.2, {}]] },
  jump_kick: { len: 1, impact: 0.5, keys: [[0, { air: true }], [0.25, TUCK], [0.5, { ...TUCK, RL: [[0, -0.35, 0.95], [0, -0.35, 0.95]], lean: -15 }], [0.8, TUCK], [1, { air: true }]] },
  throw: { len: 1.4, impact: 0.55, keys: [[0, {}], [0.35, { L: [[0.05, 0, 1], [-0.2, 0, 1]], R: [[0.05, 0, 1], [-0.2, 0, 1]], lean: 15 }], [0.55, { L: [[0.05, 0, 1], [-0.25, 0.1, 1]], R: [[0.05, 0, 1], [-0.25, 0.1, 1]], lean: 18 }], [0.95, { L: [[0.5, -0.2, 0.5], [0, 0.3, 0.9]], R: [[0.3, -0.5, -0.4], [0, 0.4, 0.8]], yaw: 70, lean: 12 }], [1.4, {}]] },
  block: { len: 0.7, impact: 0.25, keys: [[0, {}], [0.2, { L: [[0.35, -0.2, 0.9], [-0.35, 0.9, 0.25]], R: [[0.35, -0.25, 0.9], [-0.35, 0.9, 0.2]], lean: -4 }]] },
  low_block: { len: 0.7, impact: 0.25, keys: [[0, {}], [0.2, { ...CROUCH, L: [[0.3, -0.6, 0.7], [-0.2, -0.3, 0.9]], R: [[0.3, -0.6, 0.7], [-0.2, -0.35, 0.9]] }]] },
  crouch: { len: 0.6, impact: 0.25, keys: [[0, {}], [0.25, CROUCH]] },
  parry: { len: 0.8, impact: 0.35, keys: [[0, {}], [0.35, { R: [[0.05, 0.4, 0.92], [-0.45, 0.8, 0.3]], lean: -6 }], [0.8, {}]] },
  sword_block: { len: 0.7, impact: 0.25, base: 'sword', keys: [[0, {}], [0.2, { R: [[0.3, 0.1, 0.85], [-0.8, 0.45, 0.3]], lean: -4 }]] },
  hit_head: { len: 0.7, keys: [[0, {}], [0.15, { lean: -28, L: [[0.6, -0.6, -0.2], [0.3, -0.4, -0.3]], R: [[0.6, -0.6, -0.2], [0.3, -0.4, -0.3]], yaw: 12 }], [0.7, { lean: -4 }]] },
  hit_body: { len: 0.7, keys: [[0, {}], [0.15, { lean: 32, L: [[0.25, -0.7, 0.5], [-0.4, 0.2, 0.8]], R: [[0.25, -0.7, 0.5], [-0.4, 0.2, 0.8]] }], [0.7, { lean: 10 }]] },
  knockdown: { len: 0.9, keys: [[0, {}], [0.2, { lean: -30, pitch: -20, ...DIZZY }], [0.55, LYING], [0.7, { ...LYING, y: 0.2 }], [0.9, LYING]] },
  ko: { len: 1.5, keys: [[0, DIZZY], [0.5, { ...DIZZY, lean: 20 }], [0.9, { lean: -20, pitch: -35, ...DIZZY }], [1.3, LYING], [1.5, LYING]] },
  get_up: { len: 1, fit: [0, 0.95], keys: [[0, LYING], [0.35, { pitch: -55, y: 0.3, LL: [[0.15, -0.3, 0.95], [0.1, -0.95, -0.3]], RL: [[0.15, -0.6, 0.8], [0.1, -0.9, -0.4]], L: [[0.5, -0.8, -0.3], [0.2, -0.9, 0]], R: [[0.5, -0.8, -0.3], [0.2, -0.9, 0]] }], [0.65, { ...CROUCH, lean: 30 }], [1, {}]] },
  stunned: { len: 1.6, loop: true, keys: [[0, { ...DIZZY, lean: 14, yaw: -12 }], [0.8, { ...DIZZY, lean: 8, yaw: 12 }], [1.6, { ...DIZZY, lean: 14, yaw: -12 }]] },
  victory: { len: 1.2, loop: true, keys: [[0, { L: [[0.3, 0.95, 0], [0.2, 1, 0]], R: [[0.3, 0.95, 0], [0.2, 1, 0]], lean: 0 }], [0.6, { L: [[0.45, 0.85, 0], [0.3, 1, 0]], R: [[0.45, 0.85, 0], [0.3, 1, 0]], lean: -8 }], [1.2, { L: [[0.3, 0.95, 0], [0.2, 1, 0]], R: [[0.3, 0.95, 0], [0.2, 1, 0]], lean: 0 }]] },
  jump: { len: 1, fit: [0, 0.95], keys: [[0, { air: true }], [0.25, TUCK], [0.75, TUCK], [1, { air: true }]] },
  backdash: { len: 0.6, fit: [0, 0.5], keys: [[0, {}], [0.3, { lean: -15, LL: [[0.1, -0.8, 0.6], [0.05, -1, 0]], RL: [[0.1, -0.7, -0.7], [0.05, -0.8, -0.6]] }], [0.6, {}]] },
  thrust: { len: 0.9, impact: 0.35, base: 'sword', keys: [[0, {}], [0.18, { R: [[0.35, -0.5, -0.6], [0, 0.05, 1]], yaw: -15 }], [0.35, { R: [[-0.05, 0.1, 1], [-0.05, 0.08, 1]], lean: 18, yaw: 20, ...LUNGE }], [0.9, {}]] },
  slash: { len: 1, impact: 0.4, base: 'sword', keys: [[0, {}], [0.2, { R: [[0.5, 0.75, -0.3], [0.2, 0.6, -0.75]], lean: -8, yaw: -25 }], [0.4, { R: [[-0.1, 0.25, 1], [-0.35, 0, 1]], lean: 15, yaw: 20 }], [0.6, { R: [[-0.5, -0.4, 0.75], [-0.8, -0.5, 0.3]], yaw: 35, lean: 12 }], [1, {}]] },
  low_slash: { len: 1, impact: 0.42, base: 'sword', keys: [[0, {}], [0.2, { ...CROUCH, R: [[0.5, 0.5, -0.5], [0.3, 0.3, -0.9]] }], [0.42, { ...CROUCH, R: [[-0.1, -0.45, 0.9], [-0.3, -0.5, 0.8]], yaw: 25 }], [1, {}]] },
  rising_slash: { len: 1, impact: 0.4, base: 'sword', keys: [[0, {}], [0.2, { ...CROUCH, R: [[0.3, -0.85, -0.4], [0.1, -0.7, 0.6]] }], [0.4, { R: [[0, 0.9, 0.4], [0, 1, 0.15]], lean: -12 }], [1, {}]] },
  overhead_slash: { len: 1.3, impact: 0.6, base: 'sword', keys: [[0, {}], [0.35, { ...SWORD_UP, lean: -12 }], [0.6, { ...SWORD_DOWN, lean: 25, ...LUNGE }], [1.3, {}]] },
  spin_slash: { len: 1.3, impact: 0.55, base: 'sword', keys: [[0, {}], [0.25, { yaw: -60 }], [0.55, { yaw: 90, R: [[0.95, 0.1, 0.3], [1, 0, 0.2]] }], [0.85, { yaw: 230, R: [[0.95, 0.1, 0.3], [1, 0, 0.2]] }], [1.1, { yaw: 360 }], [1.3, {}]] },
  jump_slash: { len: 1.1, impact: 0.55, base: 'sword', keys: [[0, { air: true }], [0.3, { ...TUCK, ...SWORD_UP }], [0.55, { ...TUCK, ...SWORD_DOWN, lean: 20 }], [0.85, TUCK], [1.1, { air: true }]] },
  shoulder_bash: { len: 0.8, impact: 0.3, base: 'sword', keys: [[0, {}], [0.3, { lean: 30, yaw: -45, ...LUNGE }], [0.8, {}]] },
};

export const hasSynth = (name) => !!SPECS[name];

const LIMBS = {
  L: ['LeftArm', 'LeftForeArm', 'LeftHand', 1], R: ['RightArm', 'RightForeArm', 'RightHand', -1],
  LL: ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 1], RL: ['RightUpLeg', 'RightLeg', 'RightFoot', -1],
};
const FEET = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const deg = THREE.MathUtils.degToRad;

// Builds the named clip for one rig. Returns { clip, meta } or null.
export function synthClip(name, rig) {
  const spec = SPECS[name];
  if (!spec) return null;
  const b = rig.bones;
  if (!b.Hips || !b.Spine || !Object.values(LIMBS).every(([u, l, e]) => b[u] && b[l] && b[e])) return null;
  const base = spec.base === 'sword' ? SGUARD : GUARD;
  rig.invModelQ = rig.model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const tracked = [b.Hips, b.Spine, ...Object.values(LIMBS).flatMap(([u, l]) => [b[u], b[l]])];
  // The mixer only writes bones whose value changed since its last frame, so put the current pose back after.
  const saved = [...rig.restLocal.keys()].map((bone) => [bone, bone.quaternion.clone(), bone.position.clone()]);
  const times = [], quats = tracked.map(() => []), hipsPos = [];
  for (const [t, over] of spec.keys) {
    applyPose(rig, { ...base, ...over });
    times.push(t);
    tracked.forEach((bone, k) => quats[k].push(...bone.quaternion.toArray()));
    hipsPos.push(...b.Hips.position.toArray());
  }
  for (const [bone, q, p] of saved) { bone.quaternion.copy(q); bone.position.copy(p); }
  const tracks = tracked.map((bone, k) => new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, quats[k]));
  tracks.push(new THREE.VectorKeyframeTrack(`${b.Hips.name}.position`, times, hipsPos));
  const clip = new THREE.AnimationClip(`synth:${name}`, spec.len, tracks);
  const meta = { impact: spec.impact, fit: spec.fit, loop: spec.loop };
  return { clip, meta };
}

const modelQuat = (rig, obj) => obj.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.invModelQ);
const modelPos = (rig, obj) => rig.model.worldToLocal(obj.getWorldPosition(new THREE.Vector3()));

function applyPose(rig, pose) {
  rig.resetPose();
  const b = rig.bones;
  const body = new THREE.Quaternion().setFromAxisAngle(Y, deg(pose.yaw || 0))
    .multiply(new THREE.Quaternion().setFromAxisAngle(X, deg(pose.pitch || 0)));
  const lean = new THREE.Quaternion().setFromAxisAngle(X, deg(pose.lean || 0));
  // world-space rotation of a bone relative to its bind orientation: local = parentW⁻¹ · R · boneW_bind
  const rotate = (bone, R) => {
    const parentW = modelQuat(rig, bone.parent);
    bone.quaternion.copy(parentW.invert().multiply(R).multiply(rig.bindW.get(bone)));
  };
  rotate(b.Hips, body);
  rotate(b.Spine, body.clone().multiply(lean));
  const armFrame = body.clone().multiply(lean);
  for (const [key, [upper, lower, end, side]] of Object.entries(LIMBS)) {
    const dirs = pose[key];
    if (!dirs) continue;
    const frame = key.length === 1 ? armFrame : body;
    aim(rig, b[upper], b[lower], dirs[0], side, frame);
    aim(rig, b[lower], b[end], dirs[1], side, frame);
  }
  // Height: explicit, airborne (stand height), or plant the lowest foot on the floor.
  const hipsM = modelPos(rig, b.Hips);
  if (pose.y !== undefined) hipsM.y = rig.hipsModelY * pose.y;
  else if (!pose.air) {
    rig.model.updateMatrixWorld(true);
    const low = Math.min(...FEET.filter((n) => b[n]).map((n) => modelPos(rig, b[n]).y));
    hipsM.y += rig.restFootY - low;
  }
  b.Hips.position.copy(b.Hips.parent.worldToLocal(rig.model.localToWorld(hipsM)));
}

// Point bone → child along a body-frame direction.
function aim(rig, bone, child, [out, up, fwd], side, frame) {
  const want = new THREE.Vector3(out * side, up, fwd).normalize().applyQuaternion(frame);
  const parentW = modelQuat(rig, bone.parent);
  const inParent = want.applyQuaternion(parentW.invert());
  const axis = child.position.clone().normalize().applyQuaternion(rig.restLocal.get(bone).q);
  bone.quaternion.setFromUnitVectors(axis, inParent).multiply(rig.restLocal.get(bone).q);
}
