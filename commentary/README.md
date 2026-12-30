# 🎙️ Commentary machine

Turns a recorded GG Robot Fight video into a fight-night broadcast:
a two-person commentary booth (caller + analyst) **in cloned voices**, a stadium crowd that reacts to the action,
and hit/block/KO sound effects. Only audio is added: the video picture is copied untouched (no text, no re-encode).

## How it works
1. **Sync**: reads the HP bars in the video, frame by frame, and lines them up with the saved fight log
   (`data/fights/<id>.json`, found from the id in the video's file name). Every hit, parry and KO gets an exact on-screen time.
2. **Script**: Claude (`claude -p`, Opus 5.5 by default) writes timed commentary from the fight log,
   including what each AI was *thinking*. Without Claude it uses built-in lines.
3. **Voice**: [Chatterbox](https://github.com/resemble-ai/chatterbox) clones your voice from a ~20 s sample, locally.
   Each line's energy drives Chatterbox's `exaggeration`, so big moments are screamed.
4. **Crowd + SFX**: synthesized murmur, cheers, oohs, roars and applause that duck under your voice, plus impacts and the KO boom.
5. **Output**: ffmpeg loudness-normalizes the mix to -14 LUFS (Reels/Shorts level) and adds it as the audio track.

## Setup (once)
```bash
conda activate chatterbox            # already created: Python 3.11 + chatterbox-tts
./commentary/record_voice.sh         # read the hype text aloud; saves commentary/voice/my_voice.wav
python commentary/voice_test.py      # hear a short A/B booth exchange (~3 GB memory, a few minutes)
```
Or drop any clean 10-30 s recording of yourself (wav/m4a/mp3) into `commentary/voice/`.

## Use
```bash
python commentary/commentate.py data/videos/<fight>-reel.mp4      # one video
python commentary/commentate.py data/videos/                      # all of them
```
Output: `data/videos/commentary/<name>-commentary.mp4`

Useful options:
| option | what it does |
|---|---|
| `--style "Hinglish cricket commentator, very dramatic"` | change the persona |
| `--crowd 1.5` / `--sfx 0.5` | crowd / sound-effect volume |
| `--script-only` | preview the script only (fast, no voices) |
| `--commentators 1` | single commentator instead of two |
| `--pitch-a -3 --pitch-b -5.5` | depth of each commentator's voice (defaults shown) |
| `--voice-a a.wav --voice-b b.wav` | clone real voices (or drop `a.wav` / `b.wav` into `commentary/voice/`) |
| `--reuse-script` | re-render after editing `commentary/.work/<name>/script.json` by hand |
| `--model claude-sonnet-5-5` | a different model writes the script |

## Real crowd recordings (optional)
For a more realistic crowd, put CC0 recordings (e.g. from freesound.org) in `commentary/assets/crowd/`,
named `bed*.wav`, `cheer*.wav`, `roar*.wav`, `ooh*.wav`, `gasp*.wav`, `boo*.wav` or `applause*.wav`.
Any that exist replace the synthesized ones.

Note: Chatterbox adds an inaudible watermark to its audio that marks it as AI-generated.
