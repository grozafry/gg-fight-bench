// Loads the Mixamo characters and clips (or the Xbot stand-in) and retargets clips onto a rig.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// Mixamo bone names come as "mixamorig:Hips", "mixamorig1:Hips" or (after three.js sanitising) "mixamorigHips".
export const canon = (name) => name.replace(/^mixamorig\d*[:_]?/i, '');

const fbx = new FBXLoader();
const gltf = new GLTFLoader();
const loadFbx = (url) => fbx.loadAsync(url);

// Resolves to null instead of throwing, so a missing file is just "not there".
async function tryLoad(url, fn) {
  try { return await fn(url); } catch { return null; }
}

// Everything the renderer needs: one body per game character and raw clips by name.
export async function loadAssets(M, log) {
  const url = (p) => M.base + p;
  const ids = Object.keys(M.characters);
  const [chars, animList] = await Promise.all([
    Promise.all(ids.map((id) => tryLoad(url(M.characters[id]), loadFbx))),
    Promise.all(Object.keys(M.clips).map(async (name) => [name, await tryLoad(url(`${M.anims}${name}.fbx`), loadFbx)])),
  ]);
  const clips = new Map();
  for (const [name, obj] of animList) {
    const clip = obj && longest(obj.animations);
    if (clip) clips.set(name, { clip, source: 'file' });
  }
  const missingChars = chars.map((c, i) => (c ? null : M.characters[ids[i]])).filter(Boolean);
  let standIn = null;
  if (missingChars.length || !clips.has('idle')) {
    const g = await gltf.loadAsync(M.standIn.model);
    standIn = g.scene;
    const skel = restSkeleton(standIn, standIn);
    for (const [name, src] of Object.entries(M.standIn.clips)) {
      const clip = g.animations.find((a) => a.name === src);
      if (clip && !clips.has(name)) clips.set(name, { clip, source: 'stand-in', skel });
    }
  }
  log(`characters: ${chars.map((c, i) => `${ids[i]}=${c ? M.characters[ids[i]] : 'Xbot stand-in'}`).join(', ')}; `
    + `clips from files: ${[...clips].filter(([, c]) => c.source === 'file').map(([n]) => n).join(', ') || 'none'}`);
  const models = Object.fromEntries(ids.map((id, i) => [id, chars[i] || SkeletonUtils.clone(standIn)]));
  return { models, clips, usingStandIn: !!missingChars.length };
}

// Rest pose of a Mixamo skeleton in the space of `space` (its model root): per bone the local rest
// rotation and the parent's rest rotation, plus the hips parent transform. Used to retarget clips
// between rigs whose bones have different local axes (glTF Xbot vs FBX characters).
export function restSkeleton(root, space) {
  space.updateMatrixWorld(true);
  const inv = space.matrixWorld.clone().invert();
  const invQ = space.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bones = {};
  root.traverse((o) => {
    if (!o.isBone || bones[canon(o.name)]) return;
    bones[canon(o.name)] = {
      bone: o,
      rest: o.quaternion.clone(),
      parentW: o.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(invQ),
    };
  });
  const hips = bones.Hips;
  if (!hips) return null;
  const parentM = inv.clone().multiply(hips.bone.parent.matrixWorld);
  return { bones, hipsParentM: parentM, hipsParentInv: parentM.clone().invert(), hipsRestM: hips.bone.position.clone().applyMatrix4(parentM) };
}

const longest = (list) => (list || []).reduce((a, b) => (!a || b.duration > a.duration ? b : a), null);

// ---------- materials ----------
const asStandard = (m) => {
  if (m.isMeshStandardMaterial) return m.clone();
  const s = new THREE.MeshStandardMaterial({
    name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, emissive: m.emissive,
    emissiveMap: m.emissiveMap, alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity,
    roughness: 0.75, metalness: 0, side: m.side,
  });
  if (s.map) s.map.colorSpace = THREE.SRGBColorSpace;
  if (s.emissiveMap) s.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return s;
};

// Player-coloured fresnel rim and a white hit flash, injected into each standard material.
function addRimAndFlash(mat, uniforms) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform float uFlash;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 rimView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
        float rimF = pow(1.0 - saturate(dot(normal, rimView)), 2.6);
        totalEmissiveRadiance += uRim * rimF + vec3(uFlash);`);
  };
  mat.customProgramCacheKey = () => 'rimflash';
}

// Clone, convert and tint the materials of one fighter (clothes toward the player colour, skin untouched).
export function prepareMaterials(obj, M, i, uniforms) {
  const team = new THREE.Color(M.colors[i]);
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;
    o.frustumCulled = false;   // bind-pose bounds don't cover lying down or jumping
    const conv = (m) => {
      const s = asStandard(m);
      if (!M.noTint.test(s.name || '') && !M.noTint.test(o.name || '')) s.color.lerp(team.clone().multiplyScalar(s.map ? 1.6 : 1), M.tint);
      if (s.transparent || s.alphaMap) { s.alphaTest = 0.4; s.transparent = false; s.depthWrite = true; s.side = THREE.DoubleSide; }
      s.envMapIntensity = 0.45;
      addRimAndFlash(s, uniforms);
      return s;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

// ---------- clips ----------
// Rename tracks onto the rig's bones, drop per-bone translation/scale (proportions come from the rig),
// and pin the hips so the engine's x drives placement.
export function bindClip(raw, rig, meta = {}, src = null) {
  if (src) return retarget(raw, src, rig.rest, meta);
  const hips = rig.bones.Hips;
  const tracks = [];
  for (const t of raw.tracks) {
    const dot = t.name.lastIndexOf('.');
    const node = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
    const bone = rig.bones[canon(node)];
    if (!bone || prop === 'scale') continue;
    if (prop === 'position' && bone !== hips) continue;
    const nt = t.clone();
    nt.name = `${bone.name}.${prop}`;
    if (prop === 'position') fixHips(nt, rig, meta.root);
    tracks.push(nt);
  }
  let clip = new THREE.AnimationClip(raw.name, -1, tracks);
  if (meta.start || meta.end) {
    const s = meta.start || 0, e = meta.end || clip.duration;
    clip.tracks.forEach((t) => { t.trim(s, e); t.shift(-s); });
    clip.resetDuration();
  }
  return clip;
}

function fixHips(track, rig, root = 'lock') {
  const v = track.values, rest = rig.hipsRest;
  let maxY = 0;
  for (let k = 1; k < v.length; k += 3) maxY = Math.max(maxY, Math.abs(v[k]));
  // Only correct gross unit mismatches (metres vs centimetres); crouches and get-ups legitimately differ.
  const ratio = maxY ? rest.y / maxY : 1;
  const unit = ratio > 30 || ratio < 1 / 30 ? 10 ** Math.round(Math.log10(ratio)) : 1;
  const x0 = v[0], z0 = v[2];
  for (let k = 0; k < v.length; k += 3) {
    v[k] = root === 'keep' ? rest.x + (v[k] - x0) * unit : rest.x;
    v[k + 1] *= unit;
    v[k + 2] = root === 'keep' ? rest.z + (v[k + 2] - z0) * unit : rest.z;
  }
}

// Retarget a clip from skeleton `src` onto skeleton `dst` (both T-pose rest, model spaces Y-up/Z-forward):
// the world-space rotation change of each bone is preserved. qT = A⁻¹ · qS · rS⁻¹ · A · rT with
// A = parentS_rest⁻¹ · parentT_rest. Hips height is scaled by the ratio of hip heights.
function retarget(raw, src, dst, meta) {
  const tracks = [];
  const q = new THREE.Quaternion();
  for (const t of raw.tracks) {
    const dot = t.name.lastIndexOf('.');
    const c = canon(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
    const S = src.bones[c], T = dst.bones[c];
    if (!S || !T) continue;
    if (prop === 'quaternion') {
      const A = S.parentW.clone().invert().multiply(T.parentW);
      const pre = A.clone().invert();
      const post = S.rest.clone().invert().multiply(A).multiply(T.rest);
      const v = t.values.slice();
      for (let k = 0; k < v.length; k += 4) {
        q.fromArray(v, k);
        pre.clone().multiply(q).multiply(post).toArray(v, k);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${T.bone.name}.quaternion`, t.times.slice(), v));
    } else if (prop === 'position' && c === 'Hips') {
      const v = t.values.slice(), p = new THREE.Vector3();
      const ratio = dst.hipsRestM.y / src.hipsRestM.y;
      const p0 = new THREE.Vector3().fromArray(v, 0).applyMatrix4(src.hipsParentM);
      for (let k = 0; k < v.length; k += 3) {
        p.fromArray(v, k).applyMatrix4(src.hipsParentM);
        const out = dst.hipsRestM.clone();
        out.y = p.y * ratio;
        if (meta.root === 'keep') { out.x += (p.x - p0.x) * ratio; out.z += (p.z - p0.z) * ratio; }
        out.applyMatrix4(dst.hipsParentInv).toArray(v, k);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${T.bone.name}.position`, t.times.slice(), v));
    }
  }
  return new THREE.AnimationClip(raw.name, -1, tracks);
}
