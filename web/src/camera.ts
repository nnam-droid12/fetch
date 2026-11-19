/** Grab the current video frame as a JPEG (longest side ~512px), base64 without the data: prefix. */
export function captureJpeg(video: HTMLVideoElement, maxSide = 512, quality = 0.8): { base64: string; bytes: number } {
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * scale);
  const h = Math.round(video.videoHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(video, 0, 0, w, h);
  const base64 = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
  return { base64, bytes: Math.floor((base64.length * 3) / 4) };
}
