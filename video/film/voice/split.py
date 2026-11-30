# Cuts the narrator take into one clip per line (video/film/public/voice/<id>.wav, 48 kHz mono) using
# faster-whisper word timings, checks each clip says its line (word match score), and writes
# video/film/src/data/voice.json ({id: {seconds, text, score}}) for the edit's timeline.
# Usage (from the repo root): python video/film/voice/split.py [voice=Charon]
import json
import re
import subprocess
import sys
import unicodedata
from difflib import SequenceMatcher

from faster_whisper import WhisperModel

voice = sys.argv[1] if len(sys.argv) > 1 else "Charon"
take = f"video/film/public/voice/take-{voice}.wav"
lines = json.load(open("video/film/voice/lines.json", encoding="utf8"))
FF = sys.argv[2] if len(sys.argv) > 2 else "ffmpeg"


def norm(w):
    w = unicodedata.normalize("NFKD", w.lower())
    return re.sub(r"[^a-z0-9]", "", w)


import os
import wave

import numpy as np

model = WhisperModel("small.en", device="cpu", compute_type="int8")


def heard(path):
    with wave.open(path) as w:
        rate = w.getframerate()
        pcm = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    pcm16 = np.interp(np.arange(0, len(pcm), rate / 16000), np.arange(len(pcm)), pcm).astype(np.float32)
    segs, _ = model.transcribe(pcm16, language="en", word_timestamps=True, beam_size=5)
    ws = [(norm(w.word), w.start, w.end, w.word) for s in segs for w in s.words]
    return [w for w in ws if w[0]]


words = heard(take)

# Align line by line: find the span of heard words that best matches each line's words, in order.
out = {}
i = 0
for lid, text in lines.items():
    target = [norm(w) for w in text.replace("-", " ").split() if norm(w)]
    # A redone line in its own take wins over the main take.
    own = f"video/film/public/voice/take-{voice}-{lid}.wav"
    src, ws, j = (own, heard(own), 0) if os.path.exists(own) else (take, words, i)
    best = (0, j, j)
    for a in range(j, min(len(ws), j + 12)):
        for b in range(a + max(1, len(target) - 12), min(len(ws), a + len(target) + 14) + 1):
            sc = SequenceMatcher(None, target, [w[0] for w in ws[a:b]]).ratio()
            if sc > best[0]:
                best = (sc, a, b)
    sc, a, b = best
    # Pad, but never into the neighbouring words.
    start = max(0, ws[a][1] - 0.12, ws[a - 1][2] + 0.05 if a > 0 else 0)
    end = min(ws[b - 1][2] + 0.25, ws[b][1] - 0.05) if b < len(ws) else ws[b - 1][2] + 0.25
    if src == take:
        i = b
    else:
        # skip this line's words in the main take too
        i = max(i, min(len(words), i + len(target)))
    dst = f"video/film/public/voice/{lid}.wav"
    subprocess.run([FF, "-y", "-loglevel", "error", "-i", src, "-ss", f"{start:.3f}", "-to", f"{end:.3f}",
                    "-af", "afade=t=in:d=0.03,areverse,afade=t=in:d=0.08,areverse", "-ar", "48000", "-ac", "1", dst], check=True)
    out[lid] = {"seconds": round(end - start, 3), "text": text, "score": round(sc, 3)}
    print(f"{lid} {start:7.2f}-{end:7.2f} ({end - start:5.2f}s) score {sc:.2f}  heard: {' '.join(w[3].strip() for w in ws[a:b])}")

json.dump(out, open("video/film/src/data/voice.json", "w", encoding="utf8"), indent=1)
print("total speech", round(sum(v["seconds"] for v in out.values()), 1), "s")
