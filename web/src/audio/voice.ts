/** Voice playback through Web Audio so the UI can draw the real waveform level. */
let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();

function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Call from a click handler once, so later playback isn't blocked by autoplay rules. */
export function unlockAudio(): void {
  audio();
}

function load(url: string): Promise<AudioBuffer> {
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Audio ${url}: HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => audio().decodeAudioData(b));
    buffers.set(url, p);
    p.catch(() => buffers.delete(url));
  }
  return p;
}

export function preload(urls: string[]): Promise<unknown> {
  return Promise.allSettled(urls.map(load));
}

export interface Playing {
  done: Promise<void>;
  stop: () => void;
  /** 0..1 loudness right now, for the waveform. */
  level: () => number;
}

export async function playClip(url: string, rate = 1): Promise<Playing> {
  const ac = audio();
  const buffer = await load(url);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const analyser = ac.createAnalyser();
  analyser.fftSize = 256;
  src.connect(analyser).connect(ac.destination);
  const data = new Uint8Array(analyser.fftSize);
  const done = new Promise<void>((resolve) => {
    src.onended = () => resolve();
  });
  src.start();
  return {
    done,
    stop: () => {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    },
    level: () => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      return Math.min(1, peak / 64);
    },
  };
}

/** A short rising chime for a verified step (synthesized: no asset, works offline). */
export function chime(): void {
  const ac = audio();
  const t0 = ac.currentTime;
  [659.25, 783.99, 1046.5].forEach((freq, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    const t = t0 + i * 0.09;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  });
}
