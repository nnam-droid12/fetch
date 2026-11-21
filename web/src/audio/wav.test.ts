import { describe, expect, it } from "vitest";
import { encodeWav, toBase64 } from "./wav";

describe("encodeWav", () => {
  it("writes a valid 16-bit mono PCM header and clamps samples", () => {
    const w = encodeWav(new Float32Array([0, 1, -1, 2]), 16_000);
    const v = new DataView(w.buffer);
    const tag = (o: number) => String.fromCharCode(...w.subarray(o, o + 4));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16_000);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32767, 32767]);
  });
  it("base64-encodes large buffers in chunks", () => {
    const big = new Uint8Array(100_000).fill(65);
    expect(toBase64(big)).toBe(Buffer.from(big).toString("base64"));
  });
});
