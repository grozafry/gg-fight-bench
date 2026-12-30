# Commentary agent: hand-off brief

Give this to the agent that coordinates the Instagram Reel pipeline.

## What it does
Adds an **audio track only** to a finished GG Robot Fight video:
- a continuous **two-person commentary booth**: A, the play-by-play caller (thick voice), calls the big moments;
  B, the analyst (even deeper voice), fills the gaps with banter, momentum and what the AIs were thinking.
  It talks about what matters (knockdowns, lead changes, comebacks, mind games, the KO), never move-by-move.
- the script is written by Claude (Opus) from the game's own fight log (`data/fights/<id>.json`), not by reading
  the screen. Only the HP bars are read from the video, to sync timing.
- a stadium crowd that reacts (cheers on hits, "oohs" on parries and blocks, a roar plus applause on the KO)
- hit, block and KO sound effects

The video picture is **never changed**: frames are stream-copied (bit-identical), with no text, captions or overlays.
Same length as the input. Audio is loudness-normalized to -14 LUFS (Instagram/Shorts level).

## When to call it
After the video agent has **recorded the fight video** (from the game's replay/record button) and before posting.
It is the last step; the output is ready to upload.

## How to call it
Run from the project root:
```bash
cd gg-fight-bench   # the cloned repository folder
/opt/anaconda3/envs/chatterbox/bin/python commentary/commentate.py "data/videos/<video>.mp4"
```
- **Input:** the recorded `.mp4`. Its file name must contain the fight id (`<13 digits>-<4 chars>`, e.g.
  `robofight-opus-5-5-vs-fable-5-1-1797691664193-0k12-reel.mp4`). The tool loads `data/fights/<id>.json`
  automatically. If the name has no id, add `--fight data/fights/<id>.json`.
- **Output:** `data/videos/commentary/<video name>-commentary.mp4` (or `--out <path>`).
  The last line of stdout is `▸ ✅ <output path>`. Exit code 0 means success; non-zero means failure, with the error on stderr.
- **Several videos:** pass several paths, or the folder `data/videos/`.
- **Time:** about 10-15 min per 40 s video on this Mac (8 GB M2), mostly voice generation. Run it in the background
  and wait; don't run two at once (memory). Re-runs of the same script are fast (voice lines are cached).

## Options a coordinator may want
| flag | use |
|---|---|
| `--fast` | **~1-2 min instead of ~30**: Kokoro voices (separate env `commentary/.kokoro-env`, models in `commentary/models/`), no Whisper retry loop. Fight-night delivery: script asks for screamed bursts on big hits, and the caller's voice is sped up, pitched up, compressed and given arena echo by energy. Big calls cut off any line still playing so they land on the hit. No voice cloning. |
| `--style "<persona>"` | change the commentary tone, e.g. `"calm and sarcastic"` or `"Hinglish cricket commentator"` |
| `--crowd 1.3` / `--sfx 0.7` | crowd / sound-effect volume (1.0 = default) |
| `--script-only` | just write and print the script (about 1 min, light): preview before the heavy render |
| `--commentators 1` | a single commentator instead of the two-person booth |
| `--pitch-a -3 --pitch-b -5.5` | voice depth of each commentator in semitones (these are the defaults) |
| `--voice-a <file> --voice-b <file>` | clone real voices (default: `commentary/voice/a*.*`, `b*.*`) |
| `--reuse-script` | re-render using the existing script (after editing `commentary/.work/<video>/script.json`) |

## Requirements and assumptions
- The video must be the game's own recording in the **reel format (1080x1920)**, with the HP bars visible:
  the tool syncs the commentary to the video by reading the HP bars (verified on reel recordings only).
  If it can't read them, it falls back to estimated timing, which is less precise.
- Commentary is written by `claude -p` (Opus) from the fight log, including what each AI was thinking. If Claude is
  unavailable it uses simple built-in lines.
- The commentary uses robot names (e.g. VOLT, RUST) and short brain names ("Opus", "Fable", "Sonnet", "Haiku"). It never speaks numbers.
- **Voices:** Chatterbox (local voice cloning). Until real samples exist in `commentary/voice/` (`a.wav` for the caller,
  `b.wav` for the analyst), both commentators use Chatterbox's built-in voice, told apart by depth, delivery
  and left/right position.
- **Game changes are fine:** new characters, moves, powers and event types flow through from the fight log as text,
  and any game speed is detected. It needs the fight log to keep its basic shape (`turns[].results[]` with
  `acts`, `dmg`, `events`, `after`) and the HP bars to stay yellow-filled bars near the top of the reel.
- Every spoken line is checked with Whisper and re-generated if it isn't clearly understandable.

## Don'ts
- Don't ask it to add text, captions, stickers or any visual: it only does audio, by design.
- Don't pass a video that already has commentary (`*-commentary.mp4`); always use the original recording.

## Example request to this agent
> Add commentary to `data/videos/robofight-sonnet-5-5-vs-haiku-5-5-1797690709925-q3fn-reel.mp4` and tell me the output path.
