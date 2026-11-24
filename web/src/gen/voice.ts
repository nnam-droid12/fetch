import { getGenerativeModel, ResponseModality, type TextPart } from "firebase/ai";
import { ai } from "../ai/models";
import { router } from "../ai/router";
import { encodeWav, fromL16, parseWav, splitOnSilence, type Pcm } from "../audio/split";
import { castById, type Mission } from "../mission/types";
import { cfg } from "../config";

/** Tried in order; each has its own free daily quota (~10 requests/day). Remote Config `tts_models`. */
export const ttsModels = () => cfg("tts_models").split(",").map((s) => s.trim()).filter(Boolean);
export const PACK_CACHE = "fetch-packs-v1";
export const packBase = (missionId: string) => `/packs/${missionId}/`;

type Take = { kind: "normal" | "simple"; lines: { clipId: string; speaker: string; text: string }[] };

export function takesFor(m: Mission): Take[] {
  return [
    {
      kind: "normal",
      lines: [
        ...m.steps.map((s) => ({ clipId: s.id, speaker: s.speaker, text: s.line })),
        ...m.praise.map((p) => ({ clipId: p.id, speaker: p.speaker, text: p.line })),
        { clipId: m.finale.id, speaker: m.finale.speaker, text: m.finale.line },
      ],
    },
    { kind: "simple", lines: m.steps.map((s) => ({ clipId: `${s.id}-simple`, speaker: s.speaker, text: s.line_simple })) },
  ];
}

/**
 * Remote Config `voice_direction`: per-character voice and delivery tag, e.g. {"chef": {"voice": "Puck",
 * "tag": "[excitedly]"}}, so a character can be recast or redirected without an app release.
 */
export function voiceDirection(raw = cfg("voice_direction")): Record<string, { voice?: string; tag?: string }> {
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    const out: Record<string, { voice?: string; tag?: string }> = {};
    for (const [id, v] of Object.entries(o as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const { voice, tag } = v as { voice?: unknown; tag?: unknown };
      out[id] = {
        ...(typeof voice === "string" && /^[A-Za-z]{2,20}$/.test(voice) ? { voice } : {}),
        // Only a bracketed tag: free prose would be read aloud.
        ...(typeof tag === "string" && /^\[[a-z ,-]{2,40}\]$/i.test(tag) ? { tag } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Multi-speaker TTS parts: one per line, tagged with its speaker; style only as inline tags. */
export function ttsParts(m: Mission, take: Take, direction = voiceDirection()): TextPart[] {
  return take.lines.map((l) => {
    const c = castById(m, l.speaker);
    const tag = take.kind === "simple" ? "[slowly]" : (direction[c.id]?.tag ?? c.tts_tag);
    return { type: "text", text: `${tag} ${l.text} [pause]`, speechMetadata: { speaker: c.name } };
  });
}

function decodeAudio(base64: string, mimeType: string): Pcm {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (/wav/i.test(mimeType)) return parseWav(bytes.buffer);
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? 24000);
  return fromL16(bytes.buffer, rate);
}

export interface VoiceReport {
  normal: boolean;
  simple: boolean;
  notes: string[];
}

/**
 * Voice a mission: one TTS call per take, split into clips in code, verified, and stored in Cache Storage
 * so the mission plays offline. Anything that fails falls back to device speech at play time.
 */
export async function voiceMission(m: Mission, onTake?: (kind: string) => void): Promise<VoiceReport> {
  const report: VoiceReport = { normal: false, simple: false, notes: [] };
  const cache = await caches.open(PACK_CACHE);
  const direction = voiceDirection();
  const speakerVoiceConfigs = m.cast.map((c) => ({ speaker: c.name, voiceConfig: { prebuiltVoiceConfig: { voiceName: direction[c.id]?.voice ?? c.voice } } }));

  for (const take of takesFor(m)) {
    onTake?.(take.kind);
    for (const modelName of ttsModels()) {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: { responseModalities: [ResponseModality.AUDIO], speechConfig: { multiSpeakerVoiceConfig: { speakerVoiceConfigs } } },
      });
      const { result, log } = await router.call(`voice_${take.kind}`, "tts", 0, () =>
        model.generateContent({ contents: [{ role: "user", parts: ttsParts(m, take) }] }),
        "voices are made once, in the cloud, then kept on this device",
      );
      const audio = result?.response.inlineDataParts()?.[0]?.inlineData;
      if (!audio) {
        report.notes.push(`${take.kind}/${modelName}: ${log.error ?? "no audio"}`);
        continue;
      }
      try {
        const pcm = decodeAudio(audio.data, audio.mimeType);
        const split = splitOnSilence(pcm, take.lines.map((l) => l.text.length));
        if (!split.ok) {
          report.notes.push(`${take.kind}/${modelName}: ${split.reason}`);
          continue;
        }
        await Promise.all(
          split.segments.map(([a, b], i) =>
            cache.put(
              `${packBase(m.id)}${take.lines[i]?.clipId}.wav`,
              new Response(encodeWav(pcm.samples.slice(a, b), pcm.rate), { headers: { "content-type": "audio/wav" } }),
            ),
          ),
        );
        report[take.kind] = true;
        break;
      } catch (e) {
        report.notes.push(`${take.kind}/${modelName}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  return report;
}
