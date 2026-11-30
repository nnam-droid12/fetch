"""
Render the Fetch demo video in 4K from the edit decision list (plan.py), graphics (graphics.py), William's
screen recordings, the narrator clips and the music bed.
Usage: python video/film/edit/render.py [only-segment-id]   (from the repo root)
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))
from plan import SEGMENTS  # noqa: E402
import graphics  # noqa: E402

FF = r"C:\Users\hp\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-8.1.2-full_build\bin"
FFMPEG, FFPROBE = os.path.join(FF, "ffmpeg.exe"), os.path.join(FF, "ffprobe.exe")
FOOT = os.path.expanduser(r"~\Desktop\fetch-footage")
WORK = os.environ.get("EDIT_WORK", os.path.join(os.environ["TEMP"], "fetch-edit"))
VOICE = os.path.abspath("video/film/public/voice")
MUSIC = os.environ.get("EDIT_MUSIC", "")
OUT = os.path.expanduser(r"~\Desktop\fetch-devpost\fetch-demo-4k.mp4")
BG = "0xF8F6F1"
os.makedirs(WORK, exist_ok=True)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-3000:])
        raise SystemExit(f"ffmpeg failed: {' '.join(cmd[:6])}")


def voice_len(vid):
    out = subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", os.path.join(VOICE, f"{vid}.wav")], capture_output=True, text=True).stdout
    return float(out.strip())


def render_graphics(segs):
    pages = []
    for s in segs:
        html = {"card": lambda: graphics.card(s["card"]), "laptop": lambda: graphics.laptop(s), "relay": lambda: graphics.relay(s)}.get(s["layout"], lambda: graphics.phone(s))()
        path = os.path.join(WORK, f"{s['id']}.html")
        open(path, "w", encoding="utf8").write(html)
        pages.append({"html": path, "png": os.path.join(WORK, f"{s['id']}.png")})
    job = os.path.join(WORK, "pages.json")
    json.dump(pages, open(job, "w"))
    script = os.path.join(WORK, "shot.cjs")
    open(script, "w").write(
        "const { chromium } = require(process.argv[2]);\n"
        "(async () => { const pages = require(process.argv[3]); const b = await chromium.launch();\n"
        "const p = await (await b.newContext({ viewport: { width: 3840, height: 2160 } })).newPage();\n"
        "for (const x of pages) { await p.goto(require('node:url').pathToFileURL(x.html).href); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);\n"
        "  await p.screenshot({ path: x.png, omitBackground: true }); }\n"
        "await b.close(); })();\n")
    pw = os.path.abspath("node_modules/@playwright/test")
    subprocess.run(["node", script, pw, job], check=True)


def atempo(speed):
    parts, s = [], speed
    while s > 2.0:
        parts.append("atempo=2.0")
        s /= 2.0
    parts.append(f"atempo={s:.4f}")
    return ",".join(parts)


def render_relay(seg, i, cut, first, last):
    """Laptop and phone recordings side by side; the phone source runs ph_off seconds later than the laptop's."""
    tin, tout, speed = cut
    dur = (tout - tin) / speed
    out = os.path.join(WORK, f"{seg['id']}_{i}.mp4")
    png = os.path.join(WORK, f"{seg['id']}.png")
    L, P = graphics.RLAP, graphics.RPH
    pre = ""
    if seg.get("zoom"):
        zx, zy, zw, zh = seg["zoom"]
        pre = f"crop={zw}:{zh}:{zx}:{zy},"
    fade = (f",fade=t=in:st=0:d=0.25:color={BG}" if first else "") + (f",fade=t=out:st={max(0, dur - 0.25):.3f}:d=0.25:color={BG}" if last else "")
    app = seg.get("app", 0.0)
    audio = (f"[0:a]asetpts=PTS-STARTPTS,{atempo(speed)},volume={app},apad,atrim=0:{dur:.3f},aresample=48000[a]"
             if app > 0 and speed <= 1.6 else f"anullsrc=r=48000:cl=stereo,atrim=0:{dur:.3f}[a]")
    fc = (f"[0:v]{pre}setpts=(PTS-STARTPTS)/{speed},fps=30,scale={L['w']}:{L['h']}:flags=lanczos:force_original_aspect_ratio=increase,crop={L['w']}:{L['h']},format=yuv420p[l];"
          f"[1:v]setpts=(PTS-STARTPTS)/{speed},fps=30,scale={P['w']}:{P['h']}:flags=lanczos:force_original_aspect_ratio=increase,crop={P['w']}:{P['h']},format=yuv420p[p];"
          f"color=c={BG}:s=3840x2160:r=30:d={dur:.3f}[bg];[bg][l]overlay={L['x']}:{L['y']}:shortest=1[b1];[b1][p]overlay={P['x']}:{P['y']}:shortest=1[b];"
          f"[2:v]format=rgba[gfx];[b][gfx]overlay=0:0:shortest=1,format=yuv420p{fade}[v];{audio}")
    off = seg["ph_off"]
    run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y",
         "-ss", f"{tin}", "-t", f"{tout - tin}", "-i", os.path.join(FOOT, seg["src"]),
         "-ss", f"{tin + off}", "-t", f"{tout - tin}", "-i", os.path.join(FOOT, seg["src2"]),
         "-loop", "1", "-t", f"{dur:.3f}", "-i", png, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", f"{dur:.3f}",
         "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-r", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", out])
    return out, dur


def render_cut(seg, i, cut, first, last):
    if seg["layout"] == "relay":
        return render_relay(seg, i, cut, first, last)
    tin, tout, speed = cut
    dur = (tout - tin) / speed
    out = os.path.join(WORK, f"{seg['id']}_{i}.mp4")
    png = os.path.join(WORK, f"{seg['id']}.png")
    if seg["layout"] == "laptop":
        g = graphics.LAP
    else:
        g = graphics.PHONE
    w, h = g["w"], g["h"]
    pre = ""
    if seg.get("zoom"):
        zx, zy, zw, zh = seg["zoom"]
        pre = f"crop={zw}:{zh}:{zx}:{zy},"
    fade = ""
    if first:
        fade += f",fade=t=in:st=0:d=0.25:color={BG}"
    if last:
        fade += f",fade=t=out:st={max(0, dur - 0.25):.3f}:d=0.25:color={BG}"
    app = seg.get("app", 0.0)
    audio = (f"[0:a]asetpts=PTS-STARTPTS,{atempo(speed)},volume={app},apad,atrim=0:{dur:.3f},aresample=48000[a]"
             if app > 0 and speed <= 1.6 else f"anullsrc=r=48000:cl=stereo,atrim=0:{dur:.3f}[a]")
    fc = (f"[0:v]{pre}setpts=(PTS-STARTPTS)/{speed},fps=30,scale={w}:{h}:flags=lanczos:force_original_aspect_ratio=increase,crop={w}:{h},format=yuv420p[f];"
          f"color=c={BG}:s=3840x2160:r=30:d={dur:.3f}[bg];[bg][f]overlay={g['x']}:{g['y']}:shortest=1[b];"
          f"[1:v]format=rgba[gfx];[b][gfx]overlay=0:0:shortest=1,format=yuv420p{fade}[v];{audio}")
    run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{tin}", "-t", f"{tout - tin}", "-i", os.path.join(FOOT, seg["src"]),
         "-loop", "1", "-t", f"{dur:.3f}", "-i", png, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", f"{dur:.3f}",
         "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-r", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", out])
    return out, dur


def render_card(seg):
    dur = seg["dur"]
    out = os.path.join(WORK, f"{seg['id']}_0.mp4")
    png = os.path.join(WORK, f"{seg['id']}.png")
    frames = int(dur * 30)
    fc = (f"[0:v]format=rgba,scale=3840:2160[c];color=c={BG}:s=3840x2160:r=30:d={dur:.3f}[bg];[bg][c]overlay=0:0:shortest=1,"
          f"zoompan=z='1+0.025*on/{frames}':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=3840x2160:fps=30,"
          f"format=yuv420p,fade=t=in:st=0:d=0.3:color={BG},fade=t=out:st={dur - 0.3:.3f}:d=0.3:color={BG}[v];anullsrc=r=48000:cl=stereo,atrim=0:{dur:.3f}[a]")
    run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-t", f"{dur:.3f}", "-i", png, "-filter_complex", fc,
         "-map", "[v]", "-map", "[a]", "-t", f"{dur:.3f}", "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-r", "30", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", out])
    return out, dur


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    segs = [s for s in SEGMENTS if not only or s["id"] == only]
    render_graphics(segs)
    files, t, voices = [], 0.0, []
    for s in SEGMENTS:
        if only and s["id"] != only:
            continue
        start = t
        if s["layout"] == "card":
            f, d = render_card(s)
            files.append(f)
            t += d
        else:
            for i, c in enumerate(s["cuts"]):
                f, d = render_cut(s, i, c, i == 0, i == len(s["cuts"]) - 1)
                files.append(f)
                t += d
        for vid, off in s.get("say", []):
            voices.append((vid, start + off))
        print(f"{s['id']:5s} {start:6.2f}-{t:6.2f}", flush=True)
    total = t
    lst = os.path.join(WORK, "list.txt")
    open(lst, "w").write("\n".join(f"file '{f}'" for f in files))
    raw = os.path.join(WORK, "raw.mp4")
    run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", raw])
    # Mix: narration on top; app audio and music ducked under it; loudness to -14 LUFS.
    ins = ["-i", raw]
    for vid, _ in voices:
        ins += ["-i", os.path.join(VOICE, f"{vid}.wav")]
    music_idx = None
    if MUSIC:
        ins += ["-i", MUSIC]
        music_idx = len(voices) + 1
    parts = []
    for k, (vid, at) in enumerate(voices, start=1):
        ms = int(at * 1000)
        parts.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms},volume=1.0[n{k}]")
    nar = "".join(f"[n{k}]" for k in range(1, len(voices) + 1))
    fc = ";".join(parts)
    if voices:
        fc += f";{nar}amix=inputs={len(voices)}:normalize=0:duration=longest,apad,atrim=0:{total:.3f},asplit=3[nar][sc1][sc2]"
    else:
        fc += f";anullsrc=r=48000:cl=stereo,atrim=0:{total:.3f},asplit=3[nar][sc1][sc2]"
    fc += ";[0:a]aresample=48000[app];[app][sc1]sidechaincompress=threshold=0.015:ratio=10:attack=15:release=350:makeup=1[appd]"
    if music_idx:
        fc += (f";[{music_idx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total:.3f},volume=0.16,"
               f"afade=t=in:st=0:d=2,afade=t=out:st={total - 4:.3f}:d=4[mus];[mus][sc2]sidechaincompress=threshold=0.015:ratio=6:attack=30:release=600:makeup=1[musd]"
               ";[nar][appd][musd]amix=inputs=3:normalize=0[mix]")
    else:
        fc += ";[sc2]anullsink;[nar][appd]amix=inputs=2:normalize=0[mix]"
    fc = fc.lstrip(";")
    fc += ";[mix]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[out]"
    final = OUT if not only else os.path.join(WORK, f"preview-{only}.mp4")
    run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *ins, "-filter_complex", fc, "-map", "0:v", "-map", "[out]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-movflags", "+faststart", "-t", f"{total:.3f}", final])
    print(f"wrote {final}  ({total:.1f} s)")


if __name__ == "__main__":
    main()
