"""
Fetch demo video: the edit decision list. Each segment is a layout (graphics rendered from HTML) plus
footage cuts from William's real screen recordings, a narration line, and an app-audio level.
Footage paths are relative to the footage folder; times are in seconds of the source file.
"""

# Layout "laptop": the browser recording in a framed window. "phone": the phone recording in a phone frame.
# "card": graphics only. zoom crops the source (x, y, w, h in 1920x1020 source pixels) before scaling.
LAPTOP_ZOOM_BAR = (300, 100, 1320, 701)  # engine bar + the camera below it, 1.45x

SEGMENTS = [
    # 1. Cold open: Frau Weber's real voice, the hand, "Sehr gut!" (Android app on the budget phone).
    dict(id="s01a", layout="phone", src="11-android-exam.mp4", cuts=[(1.4, 9.6, 1.0)], app=1.0,
         eyebrow="Fetch · German A1", title="Hear it.", sub="Frau Weber: „Guten Tag! Zeig mir bitte deine Hand.“"),
    dict(id="s01b", layout="phone", src="11-android-exam.mp4", cuts=[(41.0, 52.2, 1.0)], app=0.9,
         eyebrow="Fetch · German A1", title="Do it. Prove it.", sub="The camera checks it. „Sehr gut!“",
         say=[("V01", 0.2)], duck=True),
    # 2. The problem.
    dict(id="s02", layout="card", card="problem", dur=13.0, say=[("V02", 0.5)]),
    # 3. The idea.
    dict(id="s03", layout="card", card="idea", dur=10.6, say=[("V03", 0.4)]),
    # 4. A course: home, then point and learn (die Maus, Perfekt!).
    dict(id="s04a", layout="laptop", src="02-home.mp4", cuts=[(2.0, 5.5, 1.0)], app=0.0, src_w=1280, src_h=720,
         eyebrow="A real course", title="Listening, speaking, words to review.", say=[("V04", 0.3)]),
    dict(id="s04b", layout="laptop", src="08-point-learn.mp4", cuts=[(32.0, 39.5, 1.0), (45.5, 49.5, 1.0)], app=0.8,
         eyebrow="Point and learn", title="Hold it up. Hear its name. Use it.", duck=True),
    # 5. The hybrid handoff (the organizers' ask): cloud → Wi-Fi off → on-device → back to cloud.
    dict(id="s05a", layout="laptop", src="09b-handoff.mp4", cuts=[(25.0, 37.5, 1.0)], app=0.0, zoom=LAPTOP_ZOOM_BAR,
         eyebrow="Hybrid, live · Firebase AI Logic", title="Gemini Nano measured slow here → cloud.",
         pill=("CLOUD · Gemini", "sky"), say=[("V05", 0.3)]),
    dict(id="s05b", layout="laptop", src="09b-handoff.mp4", cuts=[(40.0, 46.5, 1.0)], app=0.0, zoom=LAPTOP_ZOOM_BAR,
         eyebrow="Hybrid, live · Firebase AI Logic", title="Wi-Fi off → hand over to the device.",
         pill=("Wi-Fi OFF", "coral"), say=[("V06", 0.2)]),
    dict(id="s05c", layout="laptop", src="09b-handoff.mp4", cuts=[(46.5, 110.5, 8.0)], app=0.0, zoom=LAPTOP_ZOOM_BAR,
         eyebrow="Hybrid, live · Firebase AI Logic", title="Gemini Nano checks on the laptop. 0 KB sent.",
         pill=("8× speed", "amber")),
    dict(id="s05d", layout="laptop", src="09b-handoff.mp4", cuts=[(132.0, 141.5, 1.5)], app=0.7, zoom=LAPTOP_ZOOM_BAR,
         eyebrow="Hybrid, live · Firebase AI Logic", title="Wi-Fi back → hand back to the cloud.",
         pill=("Wi-Fi ON · 1.5× speed", "mint")),
    # 6. Private camera mode.
    dict(id="s06", layout="laptop", src="05-private-on-device.mp4", cuts=[(62.0, 71.5, 1.0)], app=0.0,
         eyebrow="Private camera mode", title="Frames never leave the device.", say=[("V07", 0.3)],
         stat=("~600 frames · ~21 MB", "a cloud-only design, per 15 minutes")),
    # 7. How it works panel.
    dict(id="s07", layout="laptop", src="04-how-it-works.mp4", cuts=[(7.0, 15.0, 1.0)], app=0.0,
         eyebrow="How it works", title="Every call: mode, where it ran, time, bytes.", say=[("V08", 0.3)]),
    # 8. Speaking practice with Frau Weber (web).
    dict(id="s08", layout="laptop", src="06-speaking-web.mp4", cuts=[(56.0, 62.0, 1.0), (98.0, 104.0, 1.0)], app=0.45,
         eyebrow="Speaking practice · A1", title="Introduce yourself to Frau Weber.", say=[("V09", 0.3)], duck=True),
    # 9. Relay: laptop + phone.
    dict(id="s09a", layout="laptop", src="relay-play-togther-on-laptop.mp4", cuts=[(21.0, 26.0, 1.0)], app=0.0,
         eyebrow="Relay · laptop + phone", title="One room code.", say=[("V10", 0.3)]),
    dict(id="s09b", layout="phone", src="relap-play-together-android-phone.mp4", cuts=[(36.5, 41.5, 1.0)], app=0.0,
         eyebrow="Relay · Android app", title="The phone joins.", sub="Two devices, two platforms, one game."),
    dict(id="s09c", layout="laptop", src="relay-play-togther-on-laptop.mp4", cuts=[(172.0, 179.0, 1.0)], app=0.6,
         eyebrow="Relay · laptop gives the order", title="„Winke mit der Hand.“", duck=True),
    dict(id="s09d", layout="phone", src="relap-play-together-android-phone.mp4", cuts=[(186.0, 206.0, 2.0)], app=0.0,
         eyebrow="Relay · the phone acts", title="Wave → checked → next round.", sub="Cloud check on the phone, then the roles swap.",
         pill=("2× speed", "amber")),
    # 10. Android: same course, same policy.
    dict(id="s10", layout="phone", src="11-android-exam.mp4", cuts=[(55.0, 67.6, 1.0)], app=0.9,
         eyebrow="Android app", title="Same course. Same hybrid policy.", sub="„Zeig mir die Maus.“ → „Super, genau richtig!“",
         say=[("V11", 0.2)], duck=True),
    # 11. Close.
    dict(id="s11", layout="card", card="end", dur=14.5, say=[("V12", 0.6)]),
]
