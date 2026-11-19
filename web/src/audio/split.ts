/**
 * Split one multi-line TTS take (16-bit mono PCM WAV) into per-line clips, in the browser.
 * The free TTS tier allows ~10 requests/day/model, so a mission is voiced in one take per kind and
 * cut here. Code verifies the cut: the right number of gaps must exist, and each clip's length must be
 * plausible for its text — otherwise the take is rejected and the game falls back to device speech.
 */

export interface Pcm {
  rate: number;
  samples: Int16Array;
}

export function parseWav(buf: ArrayBuffer): Pcm {
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
  let rate = 24000;
  let bits = 16;
  let channels = 1;
  for (let o = 12; o + 8 <= buf.byteLength; ) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      channels = v.getUint16(o + 10, true);
      rate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
    } else if (id === "data") {
      if (bits !== 16 || channels !== 1) throw new Error(`Unsupported WAV: ${bits}-bit, ${channels} channels`);
      const len = Math.min(size, buf.byteLength - o - 8) >> 1;
      return { rate, samples: new Int16Array(buf.slice(o + 8, o + 8 + len * 2)) };
    }
    o += 8 + size + (size & 1);
  }
  throw new Error("WAV has no data chunk");
}

/** Raw 16-bit mono PCM (e.g. audio/L16 streams) → Pcm. */
export function fromL16(buf: ArrayBuffer, rate = 24000): Pcm {
  return { rate, samples: new Int16Array(buf.slice(0, buf.byteLength - (buf.byteLength % 2))) };
}

export function encodeWav(samples: Int16Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  new Int16Array(buf, 44).set(samples);
  return buf;
}

export type SplitResult =
  | { ok: true; segments: [number, number][] }
  | { ok: false; reason: string };

/**
 * Cut `pcm` into `weights.length` segments at the longest silences.
 * @param weights expected relative length of each line (e.g. character count)
 */
export function splitOnSilence(pcm: Pcm, weights: number[], opts = { frameMs: 20, minGapMs: 180, padMs: 60 }): SplitResult {
  const n = weights.length;
  const frame = Math.max(1, Math.round((pcm.rate * opts.frameMs) / 1000));
  const frames = Math.floor(pcm.samples.length / frame);
  if (frames === 0 || n === 0) return { ok: false, reason: "empty audio" };

  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) sum += (pcm.samples[i] ?? 0) ** 2;
    rms[f] = Math.sqrt(sum / frame);
  }
  const peak = rms.reduce((m, x) => Math.max(m, x), 0);
  if (peak < 50) return { ok: false, reason: "silent audio" };
  const loud = Array.from(rms, (x) => x > peak * 0.04);
  const first = loud.indexOf(true);
  const last = loud.lastIndexOf(true);

  // Silent runs strictly between the first and last voiced frames.
  const gaps: { start: number; end: number }[] = [];
  for (let f = first; f <= last; f++) {
    if (loud[f]) continue;
    const start = f;
    while (f <= last && !loud[f]) f++;
    if ((f - start) * opts.frameMs >= opts.minGapMs) gaps.push({ start, end: f });
  }
  if (gaps.length < n - 1) return { ok: false, reason: `found ${gaps.length} pauses, need ${n - 1}` };

  const cuts = gaps
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, n - 1)
    .sort((a, b) => a.start - b.start);
  const pad = Math.round(opts.padMs / opts.frameMs);
  const bounds: [number, number][] = [];
  let from = Math.max(0, first - pad);
  for (const g of cuts) {
    bounds.push([from, Math.min(g.start + pad, g.end)]);
    from = Math.max(g.end - pad, g.start);
  }
  bounds.push([from, Math.min(frames, last + 1 + pad)]);

  // Plausibility: each clip's share of the audio should roughly match its share of the text.
  const total = bounds.reduce((s, [a, b]) => s + (b - a), 0);
  const wsum = weights.reduce((s, w) => s + w, 0);
  for (let i = 0; i < n; i++) {
    const [a, b] = bounds[i] ?? [0, 0];
    const ratio = (b - a) / total / ((weights[i] ?? 0) / wsum);
    if (ratio < 0.3 || ratio > 3.5) return { ok: false, reason: `clip ${i + 1} length doesn't match its text (×${ratio.toFixed(2)})` };
  }
  return { ok: true, segments: bounds.map(([a, b]) => [a * frame, Math.min(pcm.samples.length, b * frame)]) };
}
