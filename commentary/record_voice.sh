#!/usr/bin/env bash
# Record a voice sample for cloning. Read the text below out loud, with ENERGY —
# Chatterbox copies your delivery as well as your timbre.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)/voice"
mkdir -p "$DIR"
OUT="$DIR/my_voice.wav"
SECS="${1:-25}"
cat <<'TXT'

  Read this aloud like you're calling a title fight (keep going until it stops):

  "Welcome back to the arena! Tonight two artificial minds step into the ring,
   and only one walks out. Oh, what a kick! He did NOT see that coming.
   Back on his feet... he's hurt, folks, he's really hurt! And that is it,
   it's all over! Who should fight next? Let me know in the comments!"

TXT
read -r -p "Press Enter to start recording ($SECS s)... "
echo "🎙  Recording..."
ffmpeg -v error -y -f avfoundation -i ":${MIC:-0}" -t "$SECS" -ac 1 -ar 44100 "$OUT"
echo "✅ Saved $OUT"
echo "   Listen back:  afplay \"$OUT\""
echo "   (Wrong mic? list them with: ffmpeg -f avfoundation -list_devices true -i \"\"  then MIC=<n> $0)"
