import { useEffect, useRef, useState } from "react";
import { onDeviceCommandListener, speechWhere } from "../coop/speech";
import { parseVoiceCommand, type VoiceCommand } from "./voiceCommands";

export type HandsFreeState = "off" | "listening" | "needs-pack" | "unavailable";

/**
 * Hands-free play: while `active`, listen on the device for short spoken commands and pass them on.
 * Paused whenever `active` is false (a character is talking, a dialog is open), so the game's own voice
 * isn't mistaken for a command.
 */
export function useVoiceCommands(o: { enabled: boolean; active: boolean; lang: string; onCommand: (c: VoiceCommand) => void }): HandsFreeState {
  const [state, setState] = useState<HandsFreeState>("off");
  const onCommand = useRef(o.onCommand);
  useEffect(() => {
    onCommand.current = o.onCommand;
  });

  useEffect(() => {
    if (!o.enabled || !o.active) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const where = await speechWhere(o.lang);
      if (cancelled) return;
      if (where !== "on-device") {
        setState(where === "downloadable" ? "needs-pack" : "unavailable");
        return;
      }
      stop = await onDeviceCommandListener(o.lang, (text) => {
        const c = parseVoiceCommand(text);
        if (c) onCommand.current(c);
      });
      if (cancelled) stop?.();
      else setState(stop ? "listening" : "unavailable");
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [o.enabled, o.active, o.lang]);

  return o.enabled ? state : "off";
}
