"""Cut multi-speaker TTS takes into per-line clips and verify every clip with Whisper.

Model proposes, code verifies: the TTS take is aligned word-by-word against the script; a clip is
only written if its re-transcription matches the expected line closely enough.

Usage: python web/scripts/split_takes.py <mission-id> [normal|simple|all]
Reads web/scripts/.takes/<id>/<kind>.wav + .json, writes web/public/missions/<id>/<clip>.mp3 and
manifest.json (with the verification score per clip). Needs ffmpeg and faster-whisper (dev only).
"""
import difflib
import json
import re
import subprocess
import sys
import unicodedata
import wave
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

MIN_SCORE = 0.75  # word-level similarity a clip needs to be accepted


def norm(word: str) -> str:
    w = unicodedata.normalize("NFKD", word.lower())
    w = "".join(c for c in w if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", w)


def words(text: str) -> list[str]:
    return [w for w in (norm(t) for t in text.split()) if w]


def sounds(word: str) -> str:
    """Spanish sound-alikes Whisper can't tell apart (seseo, b/v, ll/y, silent h): taza == tasa."""
    w = re.sub(r"^h", "", word)
    for a, b in (("ce", "se"), ("ci", "si"), ("z", "s"), ("v", "b"), ("ll", "y"), ("qu", "k"), ("c", "k")):
        w = w.replace(a, b)
    return w


def similarity(a: list[str], b: list[str]) -> float:
    return difflib.SequenceMatcher(a=[sounds(x) for x in a], b=[sounds(x) for x in b]).ratio()


def load_wav(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path)) as w:
        rate = w.getframerate()
        pcm = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return pcm, rate


def resample_16k(pcm: np.ndarray, rate: int) -> np.ndarray:
    idx = np.arange(0, len(pcm), rate / 16000)
    return np.interp(idx, np.arange(len(pcm)), pcm).astype(np.float32)


def main() -> None:
    mission_id = sys.argv[1]
    which = sys.argv[2] if len(sys.argv) > 2 else "all"
    takes = Path("web/scripts/.takes") / mission_id
    out = Path("web/public/missions") / mission_id
    out.mkdir(parents=True, exist_ok=True)
    manifest_path = out / "manifest.json"
    manifest = json.loads(manifest_path.read_text("utf8")) if manifest_path.exists() else {"mission": mission_id, "clips": {}}
    model = WhisperModel("small", device="cpu", compute_type="int8")
    language = json.loads(Path(f"shared/missions/{mission_id}.json").read_text("utf8"))["language"]

    for kind in (["normal", "simple"] if which == "all" else [which]):
        meta = json.loads((takes / f"{kind}.json").read_text("utf8"))
        pcm, rate = load_wav(takes / f"{kind}.wav")
        segs, _ = model.transcribe(resample_16k(pcm, rate), language=language, word_timestamps=True)
        heard = [(norm(w.word), w.start, w.end) for s in segs for w in s.words if norm(w.word)]

        # Map every expected word to a heard word, then take each line's first/last matched word.
        expected = [(li, w) for li, (_, _, text) in enumerate(meta["lines"]) for w in words(text)]
        sm = difflib.SequenceMatcher(a=[sounds(w) for _, w in expected], b=[sounds(w) for w, _, _ in heard], autojunk=False)
        line_span: dict[int, list[int]] = {}
        for block in sm.get_matching_blocks():
            for k in range(block.size):
                li = expected[block.a + k][0]
                line_span.setdefault(li, []).append(block.b + k)

        n = len(meta["lines"])
        missing = [meta["lines"][i][0] for i in range(n) if i not in line_span]
        if missing:
            print(f"! {kind}: no audio found for {missing}; regenerate this take")
            continue
        first = [min(line_span[i]) for i in range(n)]
        last = [max(line_span[i]) for i in range(n)]
        # Each clip runs from its first to its last matched word, padded into the surrounding silence,
        # but never into a word that isn't part of the line (TTS sometimes adds an extra "va" or "perfecto").
        bounds = []
        for i in range(n):
            a = heard[first[i]][1] - 0.15
            b = heard[last[i]][2] + 0.35
            if first[i] > 0:
                a = max(a, (heard[first[i] - 1][2] + heard[first[i]][1]) / 2)
            if last[i] + 1 < len(heard):
                b = min(b, (heard[last[i]][2] + heard[last[i] + 1][1]) / 2)
            bounds.append((max(0.0, a), b))

        for i, (clip_id, speaker, text) in enumerate(meta["lines"]):
            a, b = bounds[i]
            got = [w for w, s, e in heard if s >= a - 0.05 and e <= b + 0.05]
            score = round(similarity(words(text), got), 2)
            status = "ok" if score >= MIN_SCORE else "REJECTED"
            print(f"{status:8} {clip_id:10} {a:6.2f}-{b:6.2f}s score={score:.2f} | {text} | heard: {' '.join(got)}")
            if score < MIN_SCORE:
                continue
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", str(takes / f"{kind}.wav"),
                 "-ac", "1", "-b:a", "64k", "-af", "afade=t=in:d=0.02,areverse,afade=t=in:d=0.05,areverse",
                 str(out / f"{clip_id}.mp3")],
                check=True,
            )
            manifest["clips"][clip_id] = {
                "speaker": speaker, "text": text, "kind": kind, "voice": meta["voices"][speaker],
                "model": meta["model"], "verified_score": score, "duration_s": round(b - a, 2),
            }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf8")


if __name__ == "__main__":
    main()
