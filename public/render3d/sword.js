// Procedural sword (blade, fuller, crossguard, wrapped grip, pommel) and its motion trail.
// Sword space: grip centre at the origin, blade along +Y, edges along ±X. Units are robot units (~cm).
import * as THREE from 'three';

export function makeSword(length = 95) {
  const g = new THREE.Group();
  // Not fully metallic: a pure mirror goes black whenever it reflects the dark side of the room.
  const steel = new THREE.MeshStandardMaterial({ color: 0xe8eef5, metalness: 0.75, roughness: 0.28, envMapIntensity: 1.4, emissive: 0x1c2430 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a233, metalness: 1, roughness: 0.35 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.85 });
  const bladeLen = length * 0.82, tipLen = length * 0.1, w = 4.6, t = 0.9;

  // Blade: a flattened diamond cross-section that tapers to a point.
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(-w / 2 * 0.86, bladeLen); shape.lineTo(0, bladeLen + tipLen);
  shape.lineTo(w / 2 * 0.86, bladeLen); shape.lineTo(w / 2, 0); shape.closePath();
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
    depth: t * 0.2, bevelEnabled: true, bevelThickness: t * 0.45, bevelSize: w * 0.18, bevelSegments: 1, steps: 1,
  }), steel);
  blade.geometry.translate(0, 0, -t * 0.1);
  blade.position.y = 5.5;
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.7, bladeLen * 0.7, t * 1.3), new THREE.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 1, roughness: 0.4 }));
  fuller.position.y = 5.5 + bladeLen * 0.38;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(17, 2.2, 3), gold);
  guard.position.y = 4.4;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 13, 10), leather);
  grip.position.y = -2.5;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), gold);
  pommel.position.y = -10;
  for (const m of [blade, fuller, guard, grip, pommel]) { m.castShadow = true; g.add(m); }
  g.userData.base = new THREE.Vector3(0, 5.5 + bladeLen * 0.3, 0);   // where the trail starts on the blade
  g.userData.tip = new THREE.Vector3(0, 5.5 + bladeLen + tipLen, 0);
  return g;
}

// A fading ribbon between successive (base, tip) samples, in the parent's local space.
export function makeTrail(color, maxSamples = 12) {
  const pos = new Float32Array(maxSamples * 2 * 3), col = new Float32Array(maxSamples * 2 * 4);
  const idx = [];
  for (let k = 0; k < maxSamples - 1; k++) {
    const a = k * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55);
  const samples = [];
  return {
    mesh,
    // Add one sample (or none when inactive) and rebuild the ribbon. Samples older than `life` ms fade out.
    update(now, base, tip, active, life = 200) {
      if (active && (!samples.length || samples[samples.length - 1].tip.distanceTo(tip) > 0.5)) {
        samples.push({ base: base.clone(), tip: tip.clone(), at: now });
      }
      while (samples.length && (samples.length > maxSamples || now - samples[0].at > life)) samples.shift();
      const n = samples.length;
      for (let k = 0; k < maxSamples; k++) {
        const s = samples[Math.min(k, n - 1)];
        const a = n ? Math.min(k, n - 1) / Math.max(n - 1, 1) * (1 - (now - (s ? s.at : now)) / life) : 0;
        for (const [j, v] of [[0, s && s.base], [1, s && s.tip]]) {
          const o = k * 2 + j;
          if (v) pos.set([v.x, v.y, v.z], o * 3);
          col.set([c.r, c.g, c.b, k < n ? Math.max(0, a) * (j ? 0.85 : 0) : 0], o * 4);
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      mesh.visible = n > 1;
    },
  };
}
