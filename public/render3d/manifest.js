// 3D renderer manifest: which Mixamo file plays for each game action, and how it is timed.
// Everything here is safe to edit; reload the page to see the change (render3d/test.html has a scrubber
// for tuning `impact` times).
//
// Timing model (per step, p = step progress 0..1, the engine's hit lands at p = 0.45):
//   loop:   true          plays continuously (idle, walks, dizzy...). `speed` scales it.
//   impact: seconds       the frame where the strike connects; it is lined up with p = 0.45. The clip
//                         is sped up / slowed down (within playback.minRate..maxRate) so the wind-up fits
//                         the time before impact. Frames before/after the clip are held.
//   fit:    [p0, p1]      the whole clip is stretched over that part of the step (get-ups, jumps).
//   start/end: seconds    optional trim of the source clip.
//   root:   'lock'        (default) pins the hips over the feet; the engine's x drives placement.
//           'keep'        keeps the clip's own forward/back drift (e.g. a stagger), relative to frame 0.
// Clips without loop/impact/fit play once from p = 0 at `speed` and hold their last frame.

export default {
  base: '/assets/mixamo/',
  // One body per game character (any side can use any character; side colour comes from the side).
  // Missing files fall back to the stand-in below.
  characters: { brawler: 'characters/brawler.fbx', swordsman: 'characters/swordsman.fbx' },
  anims: 'anims/',          // <base><anims><clip>.fbx

  // Used while the real files are missing: three.js's Mixamo-rigged example robot and its clips.
  standIn: {
    model: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/Xbot.glb',
    clips: { idle: 'idle', sword_idle: 'idle', walk_forward: 'walk', walk_backward: 'walk', dash: 'run' },
  },
  // Build crude procedural clips (render3d/synth.js) for actions that still have no clip after the
  // fallbacks below, so attacks never freeze in idle. Set false to fall straight back to idle.
  synthesizeMissing: true,

  height: 178,              // standing height in robot units (the 2D robot is ~250px tall at scale 1.4)
  crossfade: 0.15,          // seconds
  turnToCamera: 22,         // degrees the fighters turn toward the camera from a pure side profile
  camera: { tilt: 12 },     // degrees the camera looks down; shows the floor ring and shadows
  playback: { minRate: 0.5, maxRate: 3 },
  colors: ['#3aa0ff', '#ff5a4e'],
  tint: 0.55,               // how strongly clothing is tinted toward the player colour (0..1)
  // Materials (or meshes) whose name matches this are never tinted (skin, faces, hair, eyes). Characters
  // with a single body texture atlas (e.g. Ch15_body) stay untinted; the rim light and ring mark the side.
  noTint: /skin|face|head|eye|lash|brow|teeth|tongue|mouth|hair|beard|joints|^body|_body\d*$/i,
  rim: 1.3,                 // strength of the player-coloured fresnel rim

  sword: {
    length: 95,             // blade length in model units (Mixamo characters are in cm)
    grip: [0, -2, 9],       // grip offset from the hand bone toward the middle finger, hand space (cm)
    rotate: [0, 0, 0],      // extra rotation of the sword in degrees (x, y, z) if the grip looks off
  },

  clips: {
    idle:           { loop: true },
    sword_idle:     { loop: true },
    walk_forward:   { loop: true, speed: 1.2 },
    walk_backward:  { loop: true, speed: 1.2 },
    dash:           { loop: true, speed: 1.3 },
    backdash:       { fit: [0, 0.5] },
    jump:           { fit: [0, 0.95] },
    jump_forward:   { fit: [0, 0.95] },
    jump_back:      { fit: [0, 0.95] },
    crouch:         { loop: true },
    block:          { impact: 0.35 },
    low_block:      { impact: 0.35 },
    parry:          { impact: 0.4 },
    sword_block:    { impact: 0.35 },
    hit_head:       { speed: 1.3 },
    hit_body:       { speed: 1.3 },
    knockdown:      { speed: 1.4 },
    get_up:         { fit: [0, 0.95] },
    stunned:        { loop: true },
    ko:             { speed: 1 },
    victory:        { loop: true },
    jab:            { impact: 0.25 },
    punch:          { impact: 0.35 },
    uppercut:       { impact: 0.5 },
    low_kick:       { impact: 0.4 },
    kick:           { impact: 0.5 },
    high_kick:      { impact: 0.6 },
    sweep:          { impact: 0.6 },
    double_kick:    { impact: 0.55 },
    jump_kick:      { impact: 0.6 },
    throw:          { impact: 0.8 },
    thrust:         { impact: 0.5 },
    slash:          { impact: 0.55 },
    low_slash:      { impact: 0.55 },
    rising_slash:   { impact: 0.5 },
    overhead_slash: { impact: 0.8 },
    spin_slash:     { impact: 0.9 },
    jump_slash:     { impact: 0.8 },
    shoulder_bash:  { impact: 0.4 },
  },

  // Game action → clip. A string, or { clip, until, air }:
  //   until: p after which the fighter settles back into idle (movement only happens early in a step)
  //   air:   peak lift in robot units added on top of the clip (engine-airborne moves)
  // Character tables override `common`.
  actions: {
    common: {
      idle: 'idle',
      wait: 'idle',
      move_forward: { clip: 'walk_forward', until: 0.5 },
      move_backward: { clip: 'walk_backward', until: 0.5 },
      dash_forward: { clip: 'dash', until: 0.5 },
      backdash: { clip: 'backdash', until: 0.6 },
      jump: { clip: 'jump', air: 70 },
      jump_forward: { clip: 'jump_forward', air: 70 },
      jump_back: { clip: 'jump_back', air: 70 },
      crouch: 'crouch',
      block: 'block',
      low_block: 'low_block',
      parry: 'parry',
      get_up: 'get_up',
      stunned: 'stunned',
      hit_head: 'hit_head',
      hit_body: 'hit_body',
      knockdown: 'knockdown',
      ko: 'ko',
      victory: 'victory',
      defeat: 'stunned',     // lost on points
    },
    brawler: {
      jab: 'jab', punch: 'punch', uppercut: 'uppercut', low_kick: 'low_kick', kick: 'kick',
      high_kick: 'high_kick', sweep: 'sweep', double_kick: 'double_kick',
      jump_kick: { clip: 'jump_kick', air: 50 }, throw: 'throw',
    },
    swordsman: {
      idle: 'sword_idle', wait: 'sword_idle', block: 'sword_block',
      thrust: 'thrust', slash: 'slash', low_slash: 'low_slash', rising_slash: 'rising_slash',
      overhead_slash: 'overhead_slash', spin_slash: 'spin_slash',
      jump_slash: { clip: 'jump_slash', air: 50 }, shoulder_bash: 'shoulder_bash',
    },
  },

  // When a clip file is missing, try these (in order) before the procedural stand-in and then idle.
  fallbacks: {
    sword_idle: ['idle'],
    walk_backward: ['walk_forward'],
    dash: ['walk_forward'],
    backdash: ['walk_backward', 'jump_back'],
    jump_forward: ['jump'],
    jump_back: ['jump'],
    crouch: ['low_block'],
    low_block: ['crouch', 'block'],
    sword_block: ['block'],
    parry: ['block', 'sword_block'],
    hit_head: ['hit_body'],
    hit_body: ['hit_head'],
    knockdown: ['ko'],
    ko: ['knockdown'],
    stunned: ['hit_body', 'hit_head'],
    jab: ['punch'],
    punch: ['jab'],
    uppercut: ['punch'],
    low_kick: ['kick'],
    kick: ['high_kick', 'low_kick'],
    high_kick: ['kick'],
    sweep: ['low_kick'],
    double_kick: ['kick', 'high_kick'],
    jump_kick: ['kick', 'high_kick'],
    throw: ['punch'],
    thrust: ['slash'],
    slash: ['overhead_slash', 'thrust'],
    low_slash: ['slash'],
    rising_slash: ['slash'],
    overhead_slash: ['slash'],
    spin_slash: ['slash'],
    jump_slash: ['overhead_slash', 'slash'],
    shoulder_bash: ['punch'],
  },
};
