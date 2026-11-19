import { toGray } from "./game/cadence";

/** Grab the current video frame as a JPEG (longest side ~512px), base64 without the data: prefix. */
export function captureJpeg(video: HTMLVideoElement, maxSide = 512, quality = 0.8): { base64: string; bytes: number } {
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const base64 = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
  return { base64, bytes: Math.floor((base64.length * 3) / 4) };
}

const thumbCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;

/** Tiny grayscale thumbnail (32×24) for the cheap "did anything move?" check. */
export function grayThumb(video: HTMLVideoElement): Uint8Array {
  if (!thumbCanvas) return new Uint8Array();
  thumbCanvas.width = 32;
  thumbCanvas.height = 24;
  const ctx = thumbCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !video.videoWidth) return new Uint8Array();
  ctx.drawImage(video, 0, 0, 32, 24);
  return toGray(ctx.getImageData(0, 0, 32, 24).data);
}

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, facingMode: "environment" },
    audio: false,
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch (e) {
    // "The play() request was interrupted by a new load request": a newer stream replaced this one.
    if (!(e instanceof DOMException && e.name === "AbortError")) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }
  return stream;
}
