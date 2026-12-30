# Mixamo assets for the 3D renderer

The "3D realistic" renderer (`public/render3d/`) loads these files at runtime. Anything missing falls
back automatically (to a related clip, then to a crude procedural pose, then to idle); while the
characters are missing, three.js's Xbot robot stands in. Open
<http://localhost:3000/render3d/test.html> to check what loaded (the status line lists, per action,
which clip is used: `file:…`, `stand-in:…` or `synth:…`).

```
public/assets/mixamo/
  characters/
    brawler.fbx   body used by the Brawler (either side)
    swordsman.fbx body used by the Swordsman (either side)
  anims/
    idle.fbx  sword_idle.fbx  walk_forward.fbx  ...   one file per clip name below
```

## Characters (`characters/brawler.fbx`, `characters/swordsman.fbx`)

Any Mixamo character, downloaded as **FBX Binary (.fbx)**, **With Skin**, **T-pose**. Player 1 is
tinted blue and player 2 red: clothing materials are tinted, materials whose names look like
skin/face/hair/eyes are left alone (see `noTint` in `render3d/manifest.js`).

## Animations (`anims/<name>.fbx`)

Download each as **FBX Binary (.fbx)**, **Without Skin**, **30 fps**, and tick **In Place** when
Mixamo offers it (root drift is stripped anyway). All Mixamo rigs share the `mixamorig` skeleton, so a
clip downloaded on any character works on both.

| file | used for | Mixamo search ideas |
| --- | --- | --- |
| idle | brawler idle, wait | "Fighting Idle", "Bouncing Fight Idle" |
| sword_idle | swordsman idle, wait | "Sword And Shield Idle", "Great Sword Idle" |
| walk_forward / walk_backward | move_forward / move_backward | "Walking" (fight stance), "Walking Backwards" |
| dash / backdash | dash_forward / backdash | "Fast Run", "Jump Back" / "Dodging Back" |
| jump / jump_forward / jump_back | jumps | "Jump" (in place) |
| crouch | crouch | "Crouch Idle" |
| block / low_block / sword_block | guards | "Center Block", "Crouched Block", "Sword And Shield Block" |
| parry | parry | "Sword And Shield Block", "Outward Block" |
| hit_head / hit_body | clean hits (high/overhead vs mid/low/throw) | "Head Hit", "Stomach Hit" |
| knockdown / get_up | sweep knockdowns, next step | "Knocked Down" / "Getting Up" |
| stunned | parried, lost on points | "Dizzy" |
| ko / victory | end of fight | "Dying" / "Victory", "Cheering" |
| jab punch uppercut | brawler | "Lead Jab", "Cross Punch", "Uppercut" |
| low_kick kick high_kick sweep double_kick jump_kick | brawler | "Low Kick", "Mma Kick", "Roundhouse Kick", "Leg Sweep", "Flying Kick" |
| throw | brawler | "Throw", "Grab" |
| thrust slash low_slash rising_slash overhead_slash spin_slash jump_slash shoulder_bash | swordsman | "Stable Sword Inward Slash", "Sword And Shield Slash", "Great Sword Slash", "Great Sword Jump Attack", "Sword And Shield Kick" |

## Tuning

All timing lives in `public/render3d/manifest.js`:

- `clips.<name>.impact` — seconds into the clip where the strike connects; it is lined up with the
  engine's impact moment. Use the **Scrub one step** mode on the test page: pick the move, drag `p`
  to 0.45 and adjust `impact` until the fist/blade lands there.
- `clips.<name>.start` / `end` — trim long clips; `speed`; `loop`; `fit` (stretch over part of a step).
- `actions` — which clip plays for each game action; `fallbacks` — what to use if a file is missing.
- `sword.grip` / `sword.rotate` — nudge the sword in the right hand if the grip looks off on your
  character.
