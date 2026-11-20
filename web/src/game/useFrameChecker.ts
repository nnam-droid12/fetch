import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { InferenceSource } from "firebase/ai";
import { choose, setDeviceDistrusted } from "../ai/situation";
import { checkFrame } from "../ai/checkFrame";
import type { CallLog } from "../ai/router";
import type { StepCheck } from "../ai/frameCheck";
import { captureJpeg, grayThumb } from "../camera";
import { DEFAULT_CADENCE, frameDiff, shouldCheck } from "./cadence";
import { cfg } from "../config";
import { StepVote, type VoteState } from "./vote";

export interface CheckerState {
  inFlight: boolean;
  lastLog?: CallLog;
  lastCheck?: StepCheck;
  vote: VoteState;
  /** A cloud tie-break is running for this step. */
  confirming: boolean;
  /** On-device output was unusable repeatedly, so checks now run in the cloud. */
  deviceDistrusted: boolean;
  /** Set when the hybrid policy can't check right now (e.g. offline with no on-device model), with why. */
  paused?: string;
}

interface Options {
  videoRef: RefObject<HTMLVideoElement | null>;
  question: string;
  stepKey: string;
  active: boolean;
  isFinalStep: boolean;
  threshold: number;
  /** Called once per step when the vote (and any tie-break) passes, with the proof frame. */
  onPass: (proofJpegBase64: string) => void;
  /** Optional: every decision as it happens (used to record sessions for Replay mode). */
  onCheck?: (d: { stage: string; log: CallLog; check: StepCheck | null }) => void;
}

const EMPTY_VOTE: VoteState = { passed: false, yes: 0, recent: [], flips: 0 };

/** After this many unusable on-device answers in a row, frame checks move to the cloud for the session. */
export const MAX_BAD_ON_DEVICE = 3;
let badOnDevice = 0;
let deviceDistrusted = false;

/** True once the on-device model has given repeated unusable output (e.g. a stub model that echoes). */
export const isDeviceDistrusted = () => deviceDistrusted;

/**
 * Runs frame checks while `active`: cheap pixel diff first, one check in flight at most,
 * on-device cadence ~1.5 s (cloud ≥3 s), 2-of-3 vote, then a single cloud tie-break when needed.
 */
export function useFrameChecker(o: Options): CheckerState {
  const [state, setState] = useState<CheckerState>({ inFlight: false, vote: EMPTY_VOTE, confirming: false, deviceDistrusted });
  const opts = useRef(o);
  useLayoutEffect(() => {
    opts.current = o;
  });

  useEffect(() => {
    if (!o.active) return;
    const vote = new StepVote(o.threshold);
    let inFlight = false;
    let lastStart = 0;
    let lastThumb: Uint8Array = new Uint8Array();
    let lastDiff = 255;
    let cloud = false;
    let done = false;
    let fresh = true;

    const tick = async () => {
      const video = opts.current.videoRef.current;
      if (fresh) {
        fresh = false;
        setState({ inFlight: false, vote: EMPTY_VOTE, confirming: false, deviceDistrusted });
      }
      if (done || !video || !video.videoWidth) return;
      const thumb = grayThumb(video);
      lastDiff = Math.max(lastDiff, frameDiff(thumb, lastThumb));
      const decision = shouldCheck(performance.now(), { inFlight, lastStart, lastDiff, cloud }, {
        ...DEFAULT_CADENCE,
        onDeviceIntervalMs: cfg("check_interval_ms_device"),
        cloudIntervalMs: cfg("check_interval_ms_cloud"),
      });
      if (!decision.run) return;

      // Hybrid policy: which mode to ask Firebase AI Logic for, given connectivity and the on-device model.
      const policy = choose("frame_check");
      if (policy.mode === "skip" || policy.mode === "template") {
        const reason = policy.reason;
        setState((st) => (st.paused === reason ? st : { ...st, paused: reason }));
        lastStart = performance.now();
        return;
      }
      inFlight = true;
      lastStart = performance.now();
      lastThumb = thumb;
      lastDiff = 0;
      setState((s) => ({ ...s, inFlight: true, paused: undefined }));
      const frame = captureJpeg(video);
      const { log, parsed } = await checkFrame("frame_check", policy.mode, opts.current.question, frame, policy.reason);
      if (done) return;
      cloud = log.ranOn === InferenceSource.IN_CLOUD;
      const check = parsed?.ok ? parsed.value : undefined;
      opts.current.onCheck?.({ stage: "frame_check", log, check: check ?? null });
      if (log.ranOn === InferenceSource.ON_DEVICE) {
        badOnDevice = check ? 0 : badOnDevice + 1;
        if (badOnDevice >= MAX_BAD_ON_DEVICE && !deviceDistrusted) {
          deviceDistrusted = true;
          setDeviceDistrusted(true);
          console.warn(`On-device model gave ${badOnDevice} unusable answers in a row; frame checks move to the cloud.`);
        }
      }
      let v = vote.push(check ?? null);
      setState((s) => ({ ...s, inFlight: false, lastLog: log, lastCheck: check ?? s.lastCheck, vote: v, deviceDistrusted }));

      if (v.passed) {
        // Tie-break: final step or flip-flopping on-device votes get one cloud confirmation.
        const tieBreak = choose("tie_break");
        if (cfg("cloud_tiebreak_enabled") && vote.needsTieBreak(opts.current.isFinalStep) && !cloud && tieBreak.mode !== "skip" && tieBreak.mode !== "template") {
          setState((s) => ({ ...s, confirming: true }));
          const tb = await checkFrame("tie_break", tieBreak.mode, opts.current.question, frame, opts.current.isFinalStep ? "final step: one frame double-checked in the cloud" : "on-device votes flip-flopped: one frame double-checked in the cloud");
          if (done) return;
          const ok = tb.parsed?.ok && tb.parsed.value.done && tb.parsed.value.confidence >= opts.current.threshold;
          opts.current.onCheck?.({ stage: "tie_break", log: tb.log, check: tb.parsed?.ok ? tb.parsed.value : null });
          // If the cloud is unreachable (offline / quota), trust the on-device majority.
          if (!ok && tb.log.ok) {
            vote.reset();
            v = vote.state();
            setState((s) => ({ ...s, confirming: false, vote: v, lastLog: tb.log }));
            inFlight = false;
            return;
          }
        }
        done = true;
        setState((s) => ({ ...s, confirming: false }));
        opts.current.onPass(frame.base64);
      }
      inFlight = false;
    };

    const id = window.setInterval(() => void tick(), 250);
    return () => {
      done = true;
      window.clearInterval(id);
    };
  }, [o.active, o.stepKey, o.threshold]);

  return state;
}
