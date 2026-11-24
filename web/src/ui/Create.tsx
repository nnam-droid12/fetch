import { useEffect, useRef, useState } from "react";
import { captureJpeg, openCamera } from "../camera";
import { scanRoom, type Photo } from "../gen/inventory";
import { choose } from "../ai/situation";
import { generateMission, THEMES, type GenerationReport, type Theme } from "../gen/mission";
import { voiceMission, type VoiceReport } from "../gen/voice";
import { savePack } from "../gen/pack";
import { getProgress, rememberInventory, updateSettings } from "../progress/store";
import { CapReachedError, reserveGeneration } from "../progress/sync";
import { cfg } from "../config";
import type { Language, Level } from "../mission/level";
import type { InventoryItem } from "../mission/validate";
import type { Mission } from "../mission/types";
import { Portrait } from "./Portrait";
import { deviceLabel, type DeviceStatus } from "./useDevice";

type Stage = "photos" | "scanning" | "inventory" | "story" | "generating" | "ready" | "error";
const MAX_PHOTOS = 5;
const LANGS: { id: Language; label: string }[] = [
  { id: "es", label: "Spanish" },
  { id: "fr", label: "French" },
  { id: "de", label: "German" },
];
const LEVELS: { id: Level; label: string }[] = [
  { id: "A1", label: "A1 · beginner" },
  { id: "A2", label: "A2 · elementary" },
  { id: "B1", label: "B1 · intermediate" },
];

async function fileToPhoto(file: File): Promise<Photo> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
  const base64 = c.toDataURL("image/jpeg", 0.8).split(",")[1] ?? "";
  return { base64, bytes: Math.floor((base64.length * 3) / 4) };
}

interface GenState {
  writing: string;
  voice: string;
  report?: GenerationReport;
  voiceReport?: VoiceReport;
}

export function Create({
  device,
  practise,
  onPlay,
  onExit,
}: {
  device: DeviceStatus;
  practise?: string[];
  onPlay: (m: Mission) => void;
  onExit: () => void;
}) {
  const settings = getProgress().settings;
  const saved = getProgress();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stage, setStage] = useState<Stage>("photos");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [camError, setCamError] = useState<string>();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [language, setLanguage] = useState<Language>(settings.language);
  const [level, setLevel] = useState<Level>(settings.level);
  const [seated, setSeated] = useState(!!settings.seated);
  const [theme, setTheme] = useState<Theme>(THEMES[0] as Theme);
  const [gen, setGen] = useState<GenState>({ writing: "", voice: "" });
  const [mission, setMission] = useState<Mission>();
  const [error, setError] = useState<string>();
  const [scannedOn, setScannedOn] = useState<"cloud" | "device">();

  useEffect(() => {
    if (stage !== "photos" || !videoRef.current) return;
    let stream: MediaStream | undefined;
    let cancelled = false;
    openCamera(videoRef.current)
      .then((s) => {
        stream = s;
        if (cancelled) s.getTracks().forEach((t) => t.stop());
      })
      .catch((e: unknown) => {
        if (!cancelled) setCamError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stage]);

  const snap = () => {
    if (videoRef.current?.videoWidth && photos.length < MAX_PHOTOS) setPhotos((p) => [...p, captureJpeg(videoRef.current as HTMLVideoElement, 768)]);
  };
  const upload = async (files: FileList | null) => {
    if (!files) return;
    const added = await Promise.all([...files].slice(0, MAX_PHOTOS - photos.length).map(fileToPhoto));
    setPhotos((p) => [...p, ...added].slice(0, MAX_PHOTOS));
  };

  const [scanPlan, setScanPlan] = useState<{ mode: string; reason: string }>({ mode: "", reason: "" });
  const scan = async () => {
    setScanPlan(choose("room_inventory"));
    setStage("scanning");
    try {
      const { items: found, where } = await scanRoom(photos, language);
      setScannedOn(where);
      if (found.length < 3) throw new Error(`I only found ${found.length} usable objects. Try photos with more everyday things in view.`);
      setItems(found);
      setChosen(new Set(found.map((i) => i.id)));
      setStage("inventory");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStage("error");
    }
  };

  // The saved room's object names are in the language it was scanned in.
  const lastRoom = saved.lastInventoryLanguage === language ? (saved.lastInventory ?? []) : [];
  const useLastRoom = () => {
    setItems(lastRoom);
    setChosen(new Set(lastRoom.map((i) => i.id)));
    setStage("inventory");
  };

  const build = async () => {
    setStage("generating");
    const inventory = items.filter((i) => chosen.has(i.id));
    rememberInventory(inventory.map(({ id, name_en, name_target, movable }) => ({ id, name_en, name_target, movable })), language);
    try {
      await reserveGeneration(cfg("daily_mission_cap"));
    } catch (e) {
      setError(e instanceof CapReachedError ? e.message : String(e));
      setStage("error");
      return;
    }
    const { mission: m, report } = await generateMission({
      inventory,
      theme,
      language,
      level,
      missedWords: practise,
      seated,
      onProgress: (p) =>
        setGen((g) => ({
          ...g,
          writing:
            p.stage === "writing"
              ? `${p.attempt === 1 ? "Writing your mission" : `Rewriting (attempt ${p.attempt}) to fix what the checks found`}${p.writer === "on-device" ? " on this device (Gemini Nano)" : ""}…` : p.errors ? `Checks found ${p.errors} problem${p.errors > 1 ? "s" : ""}` : "Passed the safety and level checks",
        })),
    });
    setGen((g) => ({ ...g, report, writing: report.usedFallback
        ? "Using a safe warm-up mission instead"
        : report.writtenBy === "on-device"
          ? "Mission written on this device and checked"
          : "Mission written and checked", voice: "Casting voices…" }));
    let voiceReport: VoiceReport = { normal: false, simple: false, notes: ["Cache Storage unavailable"] };
    try {
      voiceReport = await voiceMission(m, (k) => setGen((g) => ({ ...g, voice: k === "normal" ? "Recording the lines…" : "Recording the slow versions…" })));
    } catch {
      /* falls back to device speech */
    }
    const saved = savePack(m, { voiced: voiceReport.normal, usedFallback: report.usedFallback });
    // Read by eval/gen-run.mjs (real-cloud generation runs); harmless for players.
    (globalThis as { __fetchLastGeneration?: unknown }).__fetchLastGeneration = { inventory, report, voiceReport, mission: saved };
    setGen((g) => ({ ...g, voiceReport, voice: voiceReport.normal ? "Voices recorded and saved for offline play" : "Using your device's voice (cloud voices unavailable right now)" }));
    setMission(saved);
    setStage("ready");
  };

  const objectsNeeded = mission ? [...new Set(mission.steps.flatMap((s) => s.objects))].map((id) => items.find((i) => i.id === id)?.name_en ?? id) : [];

  return (
    <main className="create">
      <header className="create-top">
        <button className="icon" onClick={onExit} aria-label="Back to home">
          ←
        </button>
        <p className="eyebrow">New mission from your room</p>
      </header>

      {stage === "photos" && (
        <section className="create-body">
          <h1>Show me your room.</h1>
          <p className="lede">Take 1–5 photos of everyday things nearby. They're used once to list objects, then discarded.</p>
          <div className="pickers">
            <label>
              Language you're learning
              {/* Chosen before the scan: object names come back in this language. */}
              <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                {LANGS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {practise && practise.length > 0 && <p className="note">This mission will bring back: {practise.join(", ")}.</p>}
          {lastRoom.length >= 3 && (
            <button className="ghost" onClick={useLastRoom}>
              Use my last room ({lastRoom.length} objects)
            </button>
          )}
          <div className="snap">
            <video ref={videoRef} playsInline muted />
            {camError && <p className="small">Camera unavailable ({camError}). You can upload photos instead.</p>}
          </div>
          <div className="row-buttons">
            <button className="cta" onClick={snap} disabled={!!camError || photos.length >= MAX_PHOTOS}>
              Take photo ({photos.length}/{MAX_PHOTOS})
            </button>
            <label className="ghost file">
              Upload photos
              <input type="file" accept="image/*" multiple onChange={(e) => void upload(e.target.files)} />
            </label>
          </div>
          {photos.length > 0 && (
            <ul className="thumbs">
              {photos.map((p, i) => (
                <li key={i}>
                  <img src={`data:image/jpeg;base64,${p.base64}`} alt={`Room photo ${i + 1}`} />
                  <button className="icon small-x" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button className="cta next" onClick={() => void scan()} disabled={photos.length === 0}>
            Find objects
          </button>
        </section>
      )}

      {stage === "scanning" && (
        <section className="create-body center">
          <div className="spinner" aria-hidden="true" />
          <h2>Looking around your room…</h2>
          <p className="small">
            {scanPlan.mode === "only_on_device"
              ? "Gemini Nano reads your photos on this device, one at a time. It can take a minute."
              : "Gemini in the cloud reads the photos once and lists safe, everyday objects. If the network drops, Gemini Nano reads them on this device."}
          </p>
        </section>
      )}

      {stage === "inventory" && (
        <section className="create-body">
          <h1>Here's what I found.</h1>
          {scannedOn && <p className={`badge inline ${scannedOn === "device" ? "device" : "cloud"}`}>{scannedOn === "device" ? "READ ON THIS DEVICE · GEMINI NANO" : "READ IN THE CLOUD · GEMINI"}</p>}
          <p className="lede">Untick anything you don't want in the game. Unsafe things (knives, cables, the stove…) are already left out.</p>
          <ul className="inventory">
            {items.map((i) => (
              <li key={i.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={chosen.has(i.id)}
                    onChange={() =>
                      setChosen((c) => {
                        const n = new Set(c);
                        if (n.has(i.id)) n.delete(i.id);
                        else n.add(i.id);
                        return n;
                      })
                    }
                  />
                  <span className="obj">{i.name_en}</span>
                  <span className="obj-t">{i.name_target}</span>
                  {i.location && <span className="obj-loc">{i.location}</span>}
                </label>
              </li>
            ))}
          </ul>
          <button className="cta next" onClick={() => setStage("story")} disabled={chosen.size < 3}>
            {chosen.size < 3 ? "Keep at least 3 objects" : `Use ${chosen.size} objects`}
          </button>
        </section>
      )}

      {stage === "story" && (
        <section className="create-body">
          <h1>Pick a story.</h1>
          <div className="themes">
            {THEMES.map((t) => (
              <button key={t.id} className={`theme ${theme.id === t.id ? "on" : ""}`} style={{ ["--theme" as string]: t.color }} onClick={() => setTheme(t)} aria-pressed={theme.id === t.id}>
                <span className="cast">
                  {t.cast.map((c) => (
                    <Portrait key={c.id} id={c.id} size={44} />
                  ))}
                </span>
                <b>{t.title}</b>
                <span className="small">{t.tagline}</span>
              </button>
            ))}
          </div>
          <div className="pickers">
            <label>
              Level
              <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>
                {LEVELS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={seated}
                onChange={(e) => {
                  setSeated(e.target.checked);
                  updateSettings({ seated: e.target.checked });
                }}
              />
              Seated: everything within arm&apos;s reach
            </label>
          </div>
          <button className="cta next" onClick={() => void build()}>
            Create my mission
          </button>
        </section>
      )}

      {(stage === "generating" || stage === "ready") && (
        <section className="create-body">
          <h1>{stage === "ready" ? (mission?.title ?? "Ready") : "Building your mission…"}</h1>
          <ol className="gen-steps">
            <li className={gen.report ? "done" : "now"}>{gen.writing || "Writing your mission…"}</li>
            <li className={gen.voiceReport ? "done" : gen.report ? "now" : ""}>{gen.voice || "Casting voices"}</li>
            <li className={stage === "ready" ? "done" : ""}>{stage === "ready" ? "Saved on this device — it plays offline" : "Preparing offline pack"}</li>
          </ol>
          {gen.report?.usedFallback && (
            <p className="note">The written mission didn't pass the safety and level checks, so you'll play a safe warm-up drill. ({gen.report.reason})</p>
          )}
          <p className={`device-chip ${device.availability === "available" ? "ok" : "cloud"}`}>
            <span className="chip-dot" />
            {device.progress !== undefined ? `On-device AI downloading ${Math.round(device.progress * 100)}%` : device.availability ? deviceLabel[device.availability] : "Checking this device…"}
          </p>
          {stage === "ready" && mission && (
            <>
              {objectsNeeded.length > 0 && <p className="lede">Get these within reach: {objectsNeeded.join(", ")}.</p>}
              <button className="cta next" onClick={() => onPlay(mission)}>
                Start mission
              </button>
            </>
          )}
        </section>
      )}

      {stage === "error" && (
        <section className="create-body center" role="alert">
          <h2>That didn't work.</h2>
          <p className="lede">{error}</p>
          <div className="row-buttons">
            <button className="cta" onClick={() => setStage("photos")}>
              Try other photos
            </button>
            {lastRoom.length > 0 && (
              <button className="ghost" onClick={useLastRoom}>
                Use my last room
              </button>
            )}
            <button className="ghost" onClick={onExit}>
              Play the demo mission
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
