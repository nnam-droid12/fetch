/**
 * "Model proposes, code verifies": one lucky frame can't pass a step.
 * A step passes when at least `need` of the last `window` valid checks say done with
 * confidence >= threshold. Invalid model output counts as "not done".
 */
export interface Verdict {
  done: boolean;
  confidence: number;
}

export interface VoteState {
  passed: boolean;
  /** Positive votes in the current window. */
  yes: number;
  /** Recent votes, newest last (true = confident done). */
  recent: boolean[];
  /** How many times the vote flipped between yes and no (flip-flopping → cloud tie-break). */
  flips: number;
}

export class StepVote {
  private history: boolean[] = [];
  private flips = 0;

  constructor(
    private readonly threshold: number,
    private readonly window = 3,
    private readonly need = 2,
  ) {}

  /** Record one check. `null` = the model's output was invalid or the call failed. */
  push(v: Verdict | null): VoteState {
    const yes = v !== null && v.done && v.confidence >= this.threshold;
    const prev = this.history.at(-1);
    if (prev !== undefined && prev !== yes) this.flips++;
    this.history.push(yes);
    return this.state();
  }

  state(): VoteState {
    const recent = this.history.slice(-this.window);
    const yes = recent.filter(Boolean).length;
    return { passed: yes >= this.need, yes, recent, flips: this.flips };
  }

  /** Disputed results go to the cloud once: final step, or 3+ flips. */
  needsTieBreak(isFinalStep: boolean): boolean {
    return isFinalStep || this.flips >= 3;
  }

  reset(): void {
    this.history = [];
    this.flips = 0;
  }
}
