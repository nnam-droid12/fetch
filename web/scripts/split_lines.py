# Cuts a one-take recording of a line list (shared/interview/*.json) into one mp3 per line using
# faster-whisper word timings, scores each clip against its text (word match), and writes
# web/public/interview/<id>/<line>.mp3 plus manifest.json. Clips scoring below 0.75 are left out (the app
# then uses the device voice for that line). Dev tool only; nothing here runs in the app.
# Usage: python web/scripts/split_lines.py shared/interview/a1-de.json [ffmpeg]
import json
import os
import re
import subprocess
import sys
import unicodedata
import wave
from difflib import SequenceMatcher

import numpy as np
from faster_whisper import WhisperModel

script = json.load(open(sys.argv[1], encoding="utf8"))
FF = sys.argv[2] if len(sys.argv) > 2 else "ffmpeg"
take = f"web/scripts/.takes/{script['id']}/take.wav"
out_dir = f"web/public/interview/{script['id']}"
os.makedirs(out_dir, exist_ok=True)


def norm(w):
    w = unicodedata.normalize("NFKD", w.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in w if not unicodedata.combining(c)))


with wave.open(take) as w:
    rate = w.getframerate()
    pcm = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
pcm16 = np.interp(np.arange(0, len(pcm), rate / 16000), np.arange(len(pcm)), pcm).astype(np.float32)
model = WhisperModel("small", device="cpu", compute_type="int8")
segs, _ = model.transcribe(pcm16, language=script["language"], word_timestamps=True, beam_size=5)
words = [(norm(x.word), x.start, x.end, x.word.strip()) for s in segs for x in s.words]
words = [x for x in words if x[0]]

manifest = {"id": script["id"], "clips": {}}
i = 0
for line in script["lines"]:
    target = [norm(t) for t in line["text"].split() if norm(t)]
    best = (0, i, i)
    for a in range(i, min(len(words), i + 8)):
        for b in range(a + 1, min(len(words), a + len(target) + 6) + 1):
            sc = SequenceMatcher(None, target, [x[0] for x in words[a:b]]).ratio()
            if sc > best[0]:
                best = (sc, a, b)
    sc, a, b = best
    if b <= a:
        print(f"{line['id']}: not found")
        continue
    start = max(0, words[a][1] - 0.12, words[a - 1][2] + 0.05 if a > 0 else 0)
    end = min(words[b - 1][2] + 0.3, words[b][1] - 0.05) if b < len(words) else words[b - 1][2] + 0.3
    i = b
    heard = " ".join(x[3] for x in words[a:b])
    print(f"{line['id']:10s} {start:6.2f}-{end:6.2f} score {sc:.2f}  heard: {heard}")
    if sc < 0.75:
        continue
    subprocess.run([FF, "-y", "-loglevel", "error", "-i", take, "-ss", f"{start:.3f}", "-to", f"{end:.3f}",
                    "-af", "afade=t=in:d=0.02,areverse,afade=t=in:d=0.06,areverse", "-ac", "1", "-b:a", "64k",
                    f"{out_dir}/{line['id']}.mp3"], check=True)
    manifest["clips"][line["id"]] = {"verified_score": round(sc, 3), "heard": heard}

json.dump(manifest, open(f"{out_dir}/manifest.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(len(manifest["clips"]), "of", len(script["lines"]), "clips kept")
