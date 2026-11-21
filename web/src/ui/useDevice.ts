import { useCallback, useEffect, useState } from "react";
import { deviceModelAvailability, type DeviceAvailability } from "../ai/availability";
import { frameCheckModel, InferenceMode } from "../ai/models";
import { setDeviceModel } from "../ai/situation";

export interface DeviceStatus {
  availability?: DeviceAvailability;
  /** 0..1 while the on-device model downloads. */
  progress?: number;
  /** Must be called from a click (Chrome needs user activation to download). */
  prepare: () => Promise<void>;
  /** Ask Chrome again (after the player changed a flag or the download finished elsewhere). */
  recheck: () => Promise<void>;
}

export const deviceLabel: Record<DeviceAvailability, string> = {
  available: "On-device AI ready",
  downloadable: "On-device AI can be downloaded",
  downloading: "On-device AI downloading…",
  unavailable: "This device can't run on-device AI — cloud mode",
  "no-api": "This browser has no on-device AI — cloud mode",
};

export function useDevice(): DeviceStatus {
  const [availability, setAvailability] = useState<DeviceAvailability>();
  const [progress, setProgress] = useState<number>();

  useEffect(() => {
    void deviceModelAvailability().then(setAvailability);
  }, []);
  useEffect(() => {
    if (availability) setDeviceModel(availability);
  }, [availability]);

  const prepare = useCallback(async () => {
    const a = await deviceModelAvailability();
    if (a !== "downloadable" && a !== "downloading") return;
    setProgress(0);
    try {
      await frameCheckModel(InferenceMode.PREFER_ON_DEVICE).initializeDeviceModel((p) => setProgress(p));
    } catch (e) {
      console.warn("On-device model download failed; staying in cloud mode", e);
    }
    setProgress(undefined);
    setAvailability(await deviceModelAvailability());
  }, []);

  const recheck = useCallback(async () => {
    setAvailability(undefined);
    setAvailability(await deviceModelAvailability());
  }, []);

  return { availability, progress, prepare, recheck };
}
