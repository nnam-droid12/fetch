import { useEffect, useRef, useState } from "react";
import { getGenerativeModel, InferenceMode } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import { checkPrompt, STEP_CHECK_JSON_SCHEMA } from "../ai/frameCheck";
import { captureJpeg, openCamera } from "../camera";
import { deviceModelAvailability, type DeviceAvailability } from "../ai/availability";

/**
 * Speed lab (#/speed): how fast is Gemini Nano on THIS computer, and what makes it faster? One frame, the
 * real frame-check question, several variants run one after another, ONLY_ON_DEVICE.
 */
const QUESTION = "Is the person showing their hand to the camera?";
const MINIMAL_SCHEMA = { type: "object", properties: { done: { type: "boolean" }, confidence: { type: "number" } }, required: ["done", "confidence"] };
const minimalPrompt = (q: string) => `Look at the image and answer the question with JSON only: {"done": boolean, "confidence": number 0-1}.\nQuestion: ${q}`;

interface Variant {
  id: string;
  label: string;
  size?: number;
  minimal?: boolean;
  textOnly?: boolean;
}
const VARIANTS: Variant[] = [
  { id: "full512", label: "Image 512 px, full answer (what the game uses)", size: 512 },
  { id: "full256", label: "Image 256 px, full answer", size: 256 },
  { id: "min512", label: "Image 512 px, short answer", size: 512, minimal: true },
  { id: "min256", label: "Image 256 px, short answer", size: 256, minimal: true },
  { id: "text", label: "Text only, short answer (fixed overhead)", textOnly: true },
];

interface Result {
  id: string;
  ms: number;
  where: string;
  output: string;
}

function model(minimal: boolean, image: boolean) {
  return getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: { expectedInputs: image ? [{ type: "text", languages: ["en"] }, { type: "image" }] : [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] },
      promptOptions: { responseConstraint: minimal ? MINIMAL_SCHEMA : STEP_CHECK_JSON_SCHEMA },
    },
  });
}

export function SpeedLab({ onExit }: { onExit: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [availability, setAvailability] = useState<DeviceAvailability>();
  const [running, setRunning] = useState<string>();
  const [results, setResults] = useState<Result[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void deviceModelAvailability().then(setAvailability);
    let stream: MediaStream | undefined;
    const v = videoRef.current;
    if (v) void openCamera(v).then((s) => (stream = s), () => undefined);
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);

  async function run() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    setResults([]);
    const frames = new Map([512, 256].map((s) => [s, captureJpeg(video, s)]));
    for (const v of VARIANTS) {
      setRunning(v.label);
      const m = model(!!v.minimal, !v.textOnly);
      const frame = v.size ? frames.get(v.size) : undefined;
      const prompt = v.minimal || v.textOnly ? minimalPrompt(v.textOnly ? "Is 2 bigger than 1?" : QUESTION) : checkPrompt(QUESTION);
      const { result, log } = await router.call(
        "speed_lab",
        InferenceMode.ONLY_ON_DEVICE,
        frame?.bytes ?? 0,
        () => m.generateContent(frame ? [prompt, { type: "inlineData", inlineData: { data: frame.base64, mimeType: "image/jpeg" } }] : prompt),
        `speed lab: ${v.label}`,
      );
      const out = result ? result.response.text().slice(0, 120) : `error: ${log.error ?? "?"}`.slice(0, 120);
      setResults((r) => [...r, { id: v.id, ms: log.latencyMs, where: log.ranOn, output: out }]);
    }
    setRunning(undefined);
  }

  const text = [
    `Fetch speed lab · ${new Date().toISOString()} · ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? "?"} · cores ${navigator.hardwareConcurrency} · on-device: ${availability}`,
    ...results.map((r) => `${r.id}: ${r.ms} ms (${r.where}) ${r.output}`),
  ].join("\n");

  return (
    <main className="create speed-lab">
      <header className="create-top">
        <button className="icon" onClick={onExit} aria-label="Leave the speed lab">
          ←
        </button>
        <p className="eyebrow">Speed lab · Gemini Nano on this computer</p>
      </header>
      <section className="create-body">
        <p>On-device AI: {availability ?? "checking…"}. Hold your hand up to the camera, then run. It takes a few minutes on slower computers.</p>
        <video ref={videoRef} className="speed-video" playsInline muted />
        <button className="cta" disabled={!!running || availability !== "available"} onClick={() => void run()}>
          {running ? `Running: ${running}…` : "Run the speed test"}
        </button>
        <ol className="speed-results">
          {VARIANTS.map((v) => {
            const r = results.find((x) => x.id === v.id);
            return (
              <li key={v.id}>
                <b>{v.label}</b>: {r ? `${(r.ms / 1000).toFixed(1)} s (${r.where})` : running === v.label ? "running…" : "—"}
                {r && <span className="small"> {r.output}</span>}
              </li>
            );
          })}
        </ol>
        {results.length === VARIANTS.length && (
          <button
            className="ghost"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied — paste it to the developer" : "Copy results"}
          </button>
        )}
      </section>
    </main>
  );
}
