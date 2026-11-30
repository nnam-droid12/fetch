"""HTML for every segment's graphics layer (3840x2160, transparent where the footage shows through)."""
import html

W, H = 3840, 2160
# Laptop window (the footage area) and phone screen geometry, shared with render.py.
LAP = dict(x=360, y=420, w=3120, h=1657)  # 1920x1020 aspect
PHONE = dict(x=2620, y=250, w=800, h=1791)  # 720x1612 aspect
# Relay: the laptop (web app) and the phone (Android app) side by side, in sync.
RLAP = dict(x=200, y=560, w=2400, h=1275)
RPH = dict(x=2800, y=300, w=760, h=1701)

FONT = '<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&display=swap" rel="stylesheet" />'
BASE_CSS = """
* { box-sizing: border-box; margin: 0; }
body { width: 3840px; height: 2160px; overflow: hidden; font-family: "Nunito", sans-serif; color: #17142b; background: transparent; position: relative; }
.bgpaint { position: absolute; inset: 0; background: #f8f6f1; }
.blob { position: absolute; border-radius: 50%; }
.b1 { width: 2000px; height: 2000px; right: -700px; top: -900px; background: radial-gradient(circle, #ffe2ad 0%, #ffe2ad00 68%); }
.b2 { width: 1800px; height: 1800px; left: -800px; bottom: -1000px; background: radial-gradient(circle, #d9f1c9 0%, #d9f1c900 68%); }
.brand { position: absolute; left: 360px; top: 96px; display: flex; align-items: center; gap: 22px; font-weight: 900; font-size: 64px; color: #a35c00; }
.logo { width: 92px; height: 92px; border-radius: 26px; background: #ffb547; color: #2a1a00; display: grid; place-items: center; font-size: 56px; transform: rotate(-6deg); box-shadow: 0 8px 0 #c98a1e; }
.eyebrow { font-size: 46px; font-weight: 900; letter-spacing: 6px; text-transform: uppercase; color: #2f7d32; }
.title { font-size: 104px; font-weight: 900; letter-spacing: -3px; line-height: 1.02; }
.pill { display: inline-block; padding: 18px 40px; border-radius: 999px; font-size: 52px; font-weight: 900; color: #17142b; box-shadow: 0 10px 30px -10px rgba(0,0,0,0.35); }
.pill.sky { background: #7aa7ff; } .pill.mint { background: #4ade9a; } .pill.coral { background: #ff7a59; } .pill.amber { background: #ffb547; }
"""


def page(body, css=""):
    return f"<!doctype html><html><head><meta charset='utf-8'>{FONT}<style>{BASE_CSS}{css}</style></head><body>{body}</body></html>"


def esc(t):
    return html.escape(t or "")


def rrect(x, y, w, h, r):
    return f"M{x + r},{y} H{x + w - r} A{r},{r} 0 0 1 {x + w},{y + r} V{y + h - r} A{r},{r} 0 0 1 {x + w - r},{y + h} H{x + r} A{r},{r} 0 0 1 {x},{y + h - r} V{y + r} A{r},{r} 0 0 1 {x + r},{y} Z"


def hole_mask(x, y, w, h, r):
    """The painted background with a transparent rounded hole (even-odd SVG), so footage shows through."""
    path = f"M0,0 H{W} V{H} H0 Z " + rrect(x, y, w, h, r)
    return (f"<svg style='position:absolute;inset:0' width='{W}' height='{H}'><defs>"
            "<radialGradient id='g1'><stop offset='0' stop-color='#ffe2ad'/><stop offset='0.68' stop-color='#ffe2ad' stop-opacity='0'/></radialGradient>"
            "<radialGradient id='g2'><stop offset='0' stop-color='#d9f1c9'/><stop offset='0.68' stop-color='#d9f1c9' stop-opacity='0'/></radialGradient>"
            f"<clipPath id='c'><path clip-rule='evenodd' d='{path}'/></clipPath></defs>"
            f"<g clip-path='url(#c)'><rect width='{W}' height='{H}' fill='#f8f6f1'/>"
            f"<circle cx='{W - 300}' cy='100' r='1000' fill='url(#g1)'/><circle cx='100' cy='{H}' r='900' fill='url(#g2)'/></g></svg>")


def laptop(seg):
    x, y, w, h = LAP["x"], LAP["y"], LAP["w"], LAP["h"]
    pill = seg.get("pill")
    stat = seg.get("stat")
    body = hole_mask(x, y, w, h, 34)
    body += f"<div style='position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;border-radius:34px;box-shadow:0 0 0 5px #17142b, 0 60px 120px -40px rgba(23,20,43,0.55);'></div>"
    body += f"<div style='position:absolute;left:{x}px;top:120px;width:{w}px'><p class='eyebrow'>{esc(seg.get('eyebrow'))}</p><p class='title' style='margin-top:14px'>{esc(seg.get('title'))}</p></div>"
    if pill:
        body += f"<div style='position:absolute;right:{W - x - w + 50}px;top:{y + 50}px'><span class='pill {pill[1]}'>{esc(pill[0])}</span></div>"
    if stat:
        body += (f"<div style='position:absolute;right:{W - x - w + 50}px;top:{y + 50}px;background:#fff;border-radius:40px;padding:36px 48px;"
                 f"box-shadow:0 30px 60px -20px rgba(0,0,0,0.4);text-align:right'><b style='display:block;font-size:84px;font-weight:900;color:#a35c00'>{esc(stat[0])}</b>"
                 f"<span style='font-size:44px;font-weight:800;color:#5d5970'>{esc(stat[1])}</span><b style='display:block;margin-top:14px;font-size:64px;font-weight:900;color:#2f7d32'>Private mode: 0</b></div>")
    return page(body)


def phone(seg):
    x, y, w, h = PHONE["x"], PHONE["y"], PHONE["w"], PHONE["h"]
    pill = seg.get("pill")
    body = hole_mask(x, y, w, h, 70)
    body += f"<div style='position:absolute;left:{x - 26}px;top:{y - 26}px;width:{w + 52}px;height:{h + 52}px;border-radius:96px;box-shadow:inset 0 0 0 26px #17142b, 0 60px 120px -40px rgba(23,20,43,0.55);'></div>"
    body += "<div class='brand'><span class='logo'>F</span>fetch</div>"
    body += (f"<div style='position:absolute;left:360px;top:760px;width:1980px'><p class='eyebrow'>{esc(seg.get('eyebrow'))}</p>"
             f"<p class='title' style='font-size:150px;margin-top:24px'>{esc(seg.get('title'))}</p>"
             f"<p style='font-size:62px;font-weight:700;color:#4a4660;margin-top:44px;line-height:1.3'>{esc(seg.get('sub'))}</p>"
             + (f"<p style='margin-top:60px'><span class='pill {pill[1]}'>{esc(pill[0])}</span></p>" if pill else "")
             + "</div>")
    return page(body)


def relay(seg):
    lx, ly, lw, lh = RLAP["x"], RLAP["y"], RLAP["w"], RLAP["h"]
    px, py, pw, ph = RPH["x"], RPH["y"], RPH["w"], RPH["h"]
    pill = seg.get("pill")
    body = hole_mask(lx, ly, lw, lh, 30).replace(rrect(lx, ly, lw, lh, 30), rrect(lx, ly, lw, lh, 30) + " " + rrect(px, py, pw, ph, 66))
    body += f"<div style='position:absolute;left:{lx}px;top:{ly}px;width:{lw}px;height:{lh}px;border-radius:30px;box-shadow:0 0 0 5px #17142b, 0 60px 120px -40px rgba(23,20,43,0.55);'></div>"
    body += f"<div style='position:absolute;left:{px - 24}px;top:{py - 24}px;width:{pw + 48}px;height:{ph + 48}px;border-radius:90px;box-shadow:inset 0 0 0 24px #17142b, 0 60px 120px -40px rgba(23,20,43,0.55);'></div>"
    body += f"<div style='position:absolute;left:{lx}px;top:110px;width:{lw}px'><p class='eyebrow'>{esc(seg.get('eyebrow'))}</p><p class='title' style='margin-top:14px'>{esc(seg.get('title'))}</p>"
    body += f"<p style='font-size:56px;font-weight:700;color:#4a4660;margin-top:22px'>{esc(seg.get('sub'))}</p></div>"
    body += (f"<div style='position:absolute;left:{lx}px;top:{ly + lh + 44}px;font-size:46px;font-weight:900;letter-spacing:4px;text-transform:uppercase;color:#2556a8'>"
             "Laptop · web app in Chrome <span style='color:#a35c00;margin-left:40px'>Phone · Android app →</span></div>")
    if pill:
        body += f"<div style='position:absolute;right:{W - lx - lw + 40}px;top:{ly + 40}px'><span class='pill {pill[1]}'>{esc(pill[0])}</span></div>"
    return page(body)


def card(kind):
    body = "<div class='bgpaint'><div class='blob b1'></div><div class='blob b2'></div></div><div class='brand'><span class='logo'>F</span>fetch</div>"
    if kind == "problem":
        opts = ["A  der Schlüssel", "B  die Tasse", "C  das Heft", "D  die Maus"]
        body += ("<div style='position:absolute;left:360px;top:420px;width:3100px'>"
                 "<p class='eyebrow' style='color:#c2410c'>The problem</p>"
                 "<p class='title' style='font-size:150px;margin-top:24px'>Apps test listening with<br/>multiple choice.</p>"
                 "<div style='display:flex;gap:36px;margin-top:80px'>"
                 + "".join(f"<span style='padding:36px 56px;border-radius:36px;background:#fff;border:6px solid #e4ded1;font-size:64px;font-weight:800;{'border-color:#ffb547;background:#fff4dd' if i == 2 else ''}'>{esc(o)}</span>" for i, o in enumerate(opts))
                 + "</div><p style='font-size:96px;font-weight:900;margin-top:110px'>Real life never gives you <span style='background:#ffb547;padding:0 20px;border-radius:20px'>options</span>.</p>"
                 "<p style='font-size:52px;font-weight:700;color:#5d5970;margin-top:40px'>Neither does the listening part of the German A1 exam, often needed to join family in Germany.</p></div>")
    elif kind == "idea":
        body += ("<div style='position:absolute;left:360px;top:440px;width:3100px'>"
                 "<p class='eyebrow'>The idea · Total Physical Response</p>"
                 "<p class='title' style='font-size:170px;margin-top:24px'>Hear a command.<br/><span style='background:#ffb547;padding:0 24px;border-radius:24px'>Act it out.</span></p>"
                 "<p style='font-size:76px;font-weight:800;margin-top:90px;color:#4a4660'>Fetch gives the command and checks the action.</p>"
                 "<div style='display:flex;gap:30px;margin-top:70px;flex-wrap:wrap'>"
                 "<span class='pill amber'>Firebase AI Logic</span><span class='pill mint'>Gemini Nano · on device</span><span class='pill sky'>Gemini · in the cloud</span></div></div>")
    elif kind == "end":
        body += ("<div style='position:absolute;inset:0;display:grid;place-items:center;text-align:center'><div>"
                 "<div style='display:inline-flex;align-items:center;gap:40px;font-weight:900;font-size:220px;color:#a35c00'><span class='logo' style='width:240px;height:240px;font-size:150px;border-radius:64px;box-shadow:0 18px 0 #c98a1e'>F</span>fetch</div>"
                 "<p class='title' style='font-size:130px;margin-top:70px'>Understand what you hear by <span style='background:#ffb547;padding:0 22px;border-radius:22px'>doing</span> it.</p>"
                 "<p style='font-size:84px;font-weight:900;margin-top:80px;color:#2556a8'>fetch-hybrid-2026.web.app</p>"
                 "<p style='font-size:54px;font-weight:800;margin-top:40px;color:#4a4660'>Built with Firebase AI Logic · Gemini Nano on device + Gemini in the cloud · Web and Android</p>"
                 "<p style='font-size:38px;font-weight:700;margin-top:90px;color:#6b6780'>Real screen recordings of the app (sped-up parts are labelled) · Narration: Gemini TTS · Music: “New Day” by Lee Rosevere, CC BY 4.0</p>"
                 "</div></div>")
    return page(body)
