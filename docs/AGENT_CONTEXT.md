# GG Fight Bench — context for an orchestrating agent

GG Fight Bench is a side-view fighting game used as a **benchmark of AI models**. Two fighters battle on a 2D stage; each fighter's moves are chosen by an **independent LLM "brain"** (a separate headless Claude call per fighter, per turn). Fights are saved, can be replayed exactly (no LLM calls), and replays can be recorded as **Instagram-ready videos** (9:16 reel or landscape, with sound and intro/outro title cards).

Project root: the repository folder (e.g. `gg-fight-bench/`)

---

## 1. Running it

```bash
cd gg-fight-bench   # the cloned repository folder
npm start            # = node server.js → http://localhost:3000
```

Requirements: Node 20+, and the `claude` CLI installed and logged in on this machine (the server shells out to `claude -p` for every brain decision). No npm dependencies.

## 2. Files

| Path | What it is |
|---|---|
| `server.js` | Zero-dependency HTTP server: serves `public/`, runs brains, stores fights/videos/settings |
| `public/engine.js` | Shared fight engine: characters, every move's stats, rules text sent to the brains, step resolution (used by browser and server) |
| `public/game.js` | Browser game: fight loop, rendering, HUD, reel composition, replays, recording, title cards |
| `public/sfx.js` | Synthesized sound effects (Web Audio), also routed into recordings |
| `public/index.html`, `style.css` | UI: tabs **Live fight**, **Replays**, **Moves** |
| `public/render3d/` | (in progress) realistic 3D character renderer — see §9 |
| `data/fights/<id>.json` | One file per fight (full step-by-step record) |
| `data/results.jsonl` | One line per finished fight (feeds the leaderboard) |
| `data/videos/*.mp4` | Recorded videos |
| `data/settings.json` | Intro/outro card text and durations |

All data persists across restarts. Never delete anything in `data/` unless the user asks.

## 3. Game rules in one minute

- **Characters** (chosen per side): `brawler` (fists/kicks, 22 moves) and `swordsman` (sword, 20 moves). Each character owns its full move table, including movement and defence. Full table with stats: **Moves** tab, or `Engine.CHARACTERS` in `public/engine.js`.
- **Turns and moves**: every turn both brains plan `steps` moves (default 3) blind and simultaneously; then the moves execute one step at a time. Total moves per fighter = `turns × steps` (default 8 × 3 = 24). Ends early on KO. **v2 (2026-12-20): no points win at the end of the regular moves** — if nobody is KO'd, SUDDEN DEATH follows (all damage ×2, `Engine.resolveStep(..., {dmgMult: 2})`) until a KO, with a hard cap of `max(2×steps, regular/2)` extra moves; only at the cap does the higher HP win. Recorded in the fight as `suddenDeath: {at, cap, dmgMult}` and `result.suddenDeath`.
- **HP** 100. **Stamina** 100: every move costs stamina, +8 recovered per step (`wait` recovers extra). Low stamina weakens attacks (down to 30% damage at 0) and guards (blocks leak up to 60%).
- Mechanics: heights (high/mid/low/overhead/throw), guards, parry (stuns the attacker), speed-based trades, counter-hits, anti-air, knockdown, wall splat.
- **Shouts**: each turn a brain may shout up to 6 words (whole words, max 44 chars, told its earlier shouts so it doesn't repeat) (trash talk, threats, celebration, swearing allowed). Shown as speech bubbles; the opponent hears it next turn.

## 4. Fairness — user's requirements (do not change without asking)

- The two brains are fully independent processes with separate context; no central controller.
- Brains are **not told any names** (not their own, not the opponent's model) — only "you" and "the opponent" plus character types.
- Prompts are **neutral**: rules and numbers only, no strategy hints, no recommended moves.
- **No balancing by judgment**: characters keep natural stats (a sword hits harder than fists). Same-character matchups are the fair comparison; mixed matchups are intentionally uneven.
- On the fight stage only **one name per fighter** is shown: the model name (e.g. "Opus 5.5"), or a custom display name. No character labels on stage.

## 5. Models

| id | shown as |
|---|---|
| `claude-fable-5-1` | Fable 5.1 |
| `claude-opus-5-5` | Opus 5.5 |
| `claude-sonnet-5-5` | Sonnet 5.5 |
| `claude-haiku-5-5` | Haiku 5.5 |
| `random` | Random (no LLM) — free, instant, for testing |

A brain call takes ~2–8 s (Opus/Fable slower). A default 24-move fight takes ~1–3 minutes live. Cost per fight: Haiku ≈ $0.01, Sonnet ≈ $0.10, Opus/Fable ≈ $0.2–0.5.

## 6. Driving it remotely

**Fights and recordings run inside a browser tab** (the fight loop, rendering and MediaRecorder are client-side). An orchestrator needs a real browser (e.g. Claude in Chrome, Playwright with a visible/real-time window). Important:
- Keep the tab **visible and in real time** — background tabs and headless "virtual time" freeze animation, which freezes recording.
- For sound in recordings without a user click, launch Chrome with `--autoplay-policy=no-user-gesture-required` (otherwise videos may be silent).

### URL parameters (open `http://localhost:3000/?...`)

| Param | Values | Effect |
|---|---|---|
| `m1`, `m2` | model ids from §5 | brain for player 1 / 2 |
| `c1`, `c2` | `brawler` \| `swordsman` | character for player 1 / 2 |
| `n1`, `n2` | text | optional display name (default: model name) |
| `steps` | 1–5 | moves planned per turn (default 3) |
| `turns` | 1–50 | max turns (default 8) |
| `series` | 1–50 | fights in a row, sides swap each fight |
| `speed` | `1100` slow, `750` normal, `400` fast, `120` turbo | animation step length (ms) |
| `autostart` | (flag) | start the live fight immediately — **calls LLMs and costs money** |
| `tab` | `live` \| `replays` \| `moves` | open a tab |
| `format` | `reel` (1080×1920) \| `landscape` (1000×560) | video format (Replays tab) |
| `record` | `1` | record video during the replay |
| `replay` | fight id | play that saved fight immediately (no LLM calls) |
| `showcase` | `0` | skip the move showcase for this page (default: on, from settings) |

Examples:
- Live fight: `/?m1=claude-opus-5-5&m2=claude-sonnet-5-5&c1=swordsman&c2=swordsman&autostart`
- Record a reel of a saved fight: `/?tab=replays&format=reel&record=1&speed=750&replay=<fightId>`

### HTTP API

| Method & path | Body / response |
|---|---|
| `GET /api/models` | `{models: {id: name}, actions: [...]}` |
| `GET /api/fights` | `{fights: [{id, at, status: finished\|stopped\|unfinished, winner: p1\|p2\|draw, ko, stepsPlayed, maxMoves, p1: {model, character, name, hp, cost}, p2: {...}}]}` newest first |
| `GET /api/fights/<id>` | full record: settings, `p1`/`p2`, `turns[]` (each with both brains' `moves`, `thought`, `shout`, the exact `state` prompt, and per-step `results`), `result` |
| `GET /api/leaderboard` | per `model|character`: fights, wins, losses, draws, KOs, damage, moves, cost |
| `GET /api/videos` | `{videos: [{file, size, at}], folder}` newest first |
| `GET /videos/<file>` | the video file (supports HTTP range) |
| `GET /api/settings`, `PUT /api/settings` | `{cards, intro, outro, introSec, outroSec}` — title-card text; placeholders `{p1} {p2} {winner} {loser} {score} {result} {moves} {c1} {c2}` |
| `POST /api/brain` | internal: `{model, steps, state, character, opponent}` → `{moves, thought, shout, ms, cost}` |

### Recipe: produce a ready-to-post reel

1. Optionally set the title cards: `PUT /api/settings`.
2. Open a live fight URL with `autostart` (§6 example). Wait until `GET /api/fights` shows a new fight whose `status` is `finished` (or poll every ~10 s; a fight is saved after every turn).
3. Open `/?tab=replays&format=reel&record=1&replay=<thatId>` in a visible tab. The replay plays intro card → fight → result → outro card, then uploads the video.
4. Wait until `GET /api/videos` lists a new file named `gg-fight-bench-<p1>-vs-<p2>-<fightId>-reel.mp4` (or `.webm` if the browser can't record MP4). It lives in `data/videos/`.
5. Hand that file (plus `GET /api/fights/<id>` for the play-by-play: moves, thoughts, shouts, hits per step — ideal for commentary) to the commentary/stitching agent. Commentary output can go in `data/videos/commentary/` (that folder already exists and is not used by this app).

Reel length ≈ intro (3 s) + move showcase (3 moves ≈ 2.5 s) + 1.4 s + moves × step speed (24 × 0.75 s ≈ 18 s) + think pauses (~0.9 s per turn) + 2 s hold + outro (3.5 s) ≈ 37–42 s at normal speed.

## 7. Video layout (current)

- **Move showcase** (setting `showcase`, on by default, live and replays): before the bell both fighters show off three signature moves at their start positions (Brawler: jump kick, double kick, high kick; Swordsman: spin slash, jumping slash, overhead), listed in the strip. Display only — not part of the fight record.
- **Staging**: drawn positions are adjusted per frame so bodies never overlap, landed hits touch the target, blocks meet the guard (sword blocks cross blades), and interrupted attacks are cut short. Purely visual; outcomes come from the engine.
- **Reel 9:16 (1080×1920)**: title, the two names with VS, HP + stamina bars, move counter, the full arena edge to edge, and a strip with each fighter's planned moves (current one highlighted), shout and one-line thought. Intro/outro black title cards (outro adds the brain bill per model). Sound effects included. v2: arena 960 px tall (less sky), strip at y 1272–1690 so it stays clear of Instagram's caption overlay; KO = white flash, K.O. banner 0.7 s later, 2.7 s hold; HP number turns white at ≤30.
- **Landscape**: the arena canvas with HUD.
- The reel layout will be redesigned once the 3D characters land (the user wants the stage to take more of the frame).

## 8. Status of the other agent working on this project

A sub-agent is building **realistic 3D fighters** (three.js, rigged human characters with hair/faces/clothes, Mixamo motion-capture animations, a 3D sword attached to the hand, blue/red tint) in `public/render3d/`, with a "3D realistic / 2D classic" toggle and automatic fallback to 2D. It renders into the existing 2D pipeline so recording, reel, HUD and effects keep working. It needs the user's Mixamo downloads (§9); until then it uses a stand-in model. After it lands, the reel layout gets redesigned.

## 9. Mixamo assets (user-provided, free Adobe account at mixamo.com)

Place files here (FBX Binary; characters **With Skin**, animations **Without Skin**, 30 fps, **In Place** ticked when offered):

- `public/assets/mixamo/characters/brawler.fbx`, `swordsman.fbx` (one body per character; side colour comes from the side)
- `public/assets/mixamo/anims/<name>.fbx` with names:
  `idle, sword_idle, walk_forward, walk_backward, dash, backdash, jump, jump_forward, jump_back, crouch, block, low_block, parry, sword_block, hit_head, hit_body, knockdown, get_up, stunned, ko, victory, jab, punch, uppercut, low_kick, kick, high_kick, sweep, double_kick, jump_kick, throw, thrust, slash, low_slash, rising_slash, overhead_slash, spin_slash, jump_slash, shoulder_bash`

Missing clips fall back to the nearest available one.
