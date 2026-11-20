import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { StepVote, type VoteState } from "../game/vote";
import type { CheckerState } from "../game/useFrameChecker";
import type { CallLog } from "../ai/router";
import { captureJpeg } from "../camera";
import { dueEvents, type ReplayEvent } from "./replay";

interface Options {
  videoRef: RefObject<HTMLVideoElement | null>;
  events: ReplayEvent[];
  step: number;
  active: boolean;
  threshold: number;
  onPass: (proofJpegBase64: string) => void;
}

const EMPTY_VOTE: VoteState = { passed: false, yes: 0, recent: [], flips: 0 };

/**
 * Replay counterpart of useFrameChecker: same output shape, same StepVote, but decisions come from the
 * recording at the moments they were made (synced to the video's playback time). No model is called.
 */
export function useReplayChecker(o: Options): CheckerState {
  const [state, setState] = useState<CheckerState>({ inFlight: false, vote: EMPTY_VOTE, confirming: false, deviceDistrusted: false });
  const delivered = useRef(new Set<number>());
  const opts = useRef(o);
  useLayoutEffect(() => {
    opts.current = o;
  });

  useEffect(() => {
    if (!o.active) return;
    const vote = new StepVote(o.threshold);
    let done = false;
    let fresh = true;
    const id = window.setInterval(() => {
      if (fresh) {
        fresh = false;
        setState({ inFlight: false, vote: EMPTY_VOTE, confirming: false, deviceDistrusted: false });
      }
      const video = opts.current.videoRef.current;
      if (done || !video) return;
      for (const i of dueEvents(opts.current.events, opts.current.step, video.currentTime * 1000, delivered.current)) {
        delivered.current.add(i);
        const e = opts.current.events[i];
        if (!e) continue;
        const log: CallLog = {
          id: i + 1,
          stage: `replay_${e.stage}`,
          mode: "only_in_cloud",
          ranOn: e.ranOn,
          ranOnFrom: "sdk",
          latencyMs: e.latencyMs,
          ok: e.check !== null,
          imageBytes: 0,
          at: Date.now(),
        };
        if (e.stage === "tie_break") continue; // the recorded vote outcome below already reflects it
        const v = vote.push(e.check);
        setState((s) => ({ ...s, lastLog: log, lastCheck: e.check ?? s.lastCheck, vote: v }));
        if (v.passed) {
          done = true;
          opts.current.onPass(video.videoWidth ? captureJpeg(video).base64 : "");
          break;
        }
      }
    }, 200);
    return () => {
      done = true;
      window.clearInterval(id);
    };
  }, [o.active, o.step, o.threshold]);

  return state;
}
