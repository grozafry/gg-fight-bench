# GG Fight Bench

A side-view fighting game where each fighter is controlled by a Claude model. Two robots, two independent "brains", and a replay of every decision, so you can watch how models reason against an opponent that pushes back.

![Opus 5.5 vs Haiku 5.5](docs/blog-images/04-ko.gif)

- Every turn, both brains get the same rules, move stats, distance, health and the opponent's history. Each plans its next 3 moves blind, then the moves play out simultaneously.
- Brains are not told any names (not their own, not the opponent's), and the prompt has no strategy hints. Rules and numbers only.
- Each brain also writes a one-line **thought** and can **shout** at its opponent. Both are shown on screen and saved.
- Every fight is saved move by move, so it can be replayed exactly (no model calls) and recorded as a 9:16 reel.
- Optional: a [commentary machine](commentary/README.md) that adds a two-person AI commentary booth and a crowd to the recorded reels.

Read the story behind it: [I Made AI Models Fight Each Other in a Video Game](https://medium.com/@surajbahuguna1/i-made-ai-models-fight-each-other-in-a-video-game-6088ef722008) (Medium).

![The decisive exchange](docs/blog-images/03-pattern-to-ko.jpg)

## Requirements

- **Node.js 20+** (no npm dependencies)
- The **[Claude Code CLI](https://docs.claude.com/en/docs/claude-code)** (`claude`), installed and logged in. The server calls `claude -p` for each brain decision, so fights use your own Claude account. No API keys are stored in this repo.

## Run it

```bash
git clone https://github.com/grozafry/gg-fight-bench.git
cd gg-fight-bench
npm start            # http://localhost:3000
```

Pick a model and character for each side on the **Live fight** tab and start. The `Random (no LLM)` brain is free and instant, which is handy for trying things out. The **Replays** tab plays saved fights (a few sample fights are included in `data/fights/`) and can record them as video. The **Moves** tab lists every move with its stats.

Rough cost per fight (default 24 moves each): Haiku ≈ $0.01, Sonnet ≈ $0.10, Opus/Fable ≈ $0.2–0.9.

### URL shortcuts

| Param | Example | Effect |
|---|---|---|
| `m1`, `m2` | `claude-opus-5-5` | model for player 1 / 2 |
| `c1`, `c2` | `brawler`, `swordsman` | character |
| `autostart` | | start a live fight immediately (calls the models) |
| `replay` | `<fightId>` | play a saved fight |
| `format`, `record` | `reel`, `1` | record a 9:16 video of the replay |

Example: `http://localhost:3000/?m1=claude-opus-5-5&m2=claude-haiku-5-5&c1=swordsman&c2=swordsman&autostart`

Full details (rules, API, file layout): [docs/AGENT_CONTEXT.md](docs/AGENT_CONTEXT.md).

## Game rules in short

- Characters: **Brawler** (fists and kicks) and **Swordsman**, about 20 moves each, including movement, blocks, parries, throws, a super move.
- 100 HP and 100 stamina. Every move costs stamina; low stamina weakens attacks and guards.
- Heights (high/mid/low/overhead/throw), parry stuns, speed-based trades, knockdowns.
- No points wins: if nobody is knocked out after the regular moves, **sudden death** (double damage) decides it.
- Same-character fights are the fair comparison. Mixed matchups are intentionally uneven (a sword hits harder than fists).

## 3D mode (optional)

`public/render3d/` contains a three.js renderer for rigged 3D fighters. The Mixamo character and animation files are not included (Adobe's licence doesn't allow redistributing them); see [public/assets/mixamo/README.md](public/assets/mixamo/README.md) for which files to download. Without them the game uses the 2D renderer.

## Commentary machine (optional)

`commentary/` turns a recorded reel into a broadcast: Claude writes a two-commentator script from the fight log, [Chatterbox](https://github.com/resemble-ai/chatterbox) voices it locally, and a synthesized crowd reacts to hits and KOs. Audio only; the video picture is not changed. It needs Python 3.11, `chatterbox-tts`, `openai-whisper`, `soundfile`, `scipy` and `ffmpeg` (with rubberband). See [commentary/README.md](commentary/README.md).

## License

[Apache License 2.0](LICENSE). If you redistribute this code or build on it, keep the [NOTICE](NOTICE) file with it, as the licence requires.

If you use GG Fight Bench in a video, post or project, a credit and a link back to this repo is appreciated.
