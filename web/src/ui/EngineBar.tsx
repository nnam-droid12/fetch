import { useEffect, useRef, useState } from "react";
import { engineOf, handoffMessage, lastCallLine, MODE_NAME } from "../ai/handoff";
import type { Decision, Stage } from "../ai/policy";
import { router, type CallLog } from "../ai/router";
import { latestDecisions, onDecisions } from "../ai/situation";

/**
 * Always-visible engine bar on camera screens: which engine the hybrid policy has chosen for this stage and
 * why, where the last call really ran (the Firebase AI Logic SDK's inferenceSource), and a banner on every
 * device ⇄ cloud handoff.
 */
export function EngineBar({ stages }: { stages: Stage[] }) {
  const key = stages.join(",");
  const initial = () => latestDecisions().find(([s]) => key.split(",").includes(s))?.[1];
  const [plan, setPlan] = useState<Decision | undefined>(initial);
  const [last, setLast] = useState<CallLog>();
  const [banner, setBanner] = useState<{ text: string; to: string; key: number }>();
  const prevPlan = useRef<Decision | undefined>(plan);

  useEffect(() => {
    const read = () => {
      const d = latestDecisions().find(([s]) => key.split(",").includes(s))?.[1];
      if (!d) return;
      const msg = handoffMessage(prevPlan.current, d);
      prevPlan.current = d;
      setPlan(d);
      if (msg) setBanner({ text: msg, to: engineOf(d.mode), key: Date.now() });
    };
    return onDecisions(read);
  }, [key]);

  useEffect(
    () =>
      router.subscribe((logs) => {
        const l = logs.find((x) => key.split(",").includes(x.stage));
        if (l) setLast(l);
      }),
    [key],
  );

  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(undefined), 6000);
    return () => window.clearTimeout(id);
  }, [banner]);

  const engine = engineOf(plan?.mode);
  const ran = last?.ok ? (last.ranOn === "on_device" ? "device" : last.ranOn === "in_cloud" ? "cloud" : "none") : "none";
  return (
    <section className="engine-bar" aria-label="Where the AI runs" aria-live="polite">
      <div className="engine-lights">
        <span className={`light device ${engine === "device" ? "on" : ""} ${ran === "device" ? "ran" : ""}`}>
          <i /> ON DEVICE · Gemini Nano
        </span>
        <span className={`light cloud ${engine === "cloud" ? "on" : ""} ${ran === "cloud" ? "ran" : ""}`}>
          <i /> CLOUD · Gemini
        </span>
        <span className="via">via Firebase AI Logic</span>
      </div>
      <p className="engine-line">
        {plan ? (
          <>
            <b>{MODE_NAME[plan.mode] ?? plan.mode}</b> · {plan.reason}
          </>
        ) : (
          "Deciding at the first check…"
        )}
      </p>
      {last && <p className="engine-last">Last check: {lastCallLine(last)}</p>}
      {banner && (
        <p key={banner.key} className={`handoff to-${banner.to}`} role="status">
          ⇄ {banner.text}
        </p>
      )}
    </section>
  );
}
