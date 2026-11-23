/** Original flat-illustration portraits for the cast (no real people, no third-party characters). */
interface Look {
  bg: string;
  skin: string;
  hair: string;
  shirt: string;
  hairStyle: "bob" | "curly" | "bun" | "short" | "wavy" | "cap";
  extra?: "shades" | "sweat" | "chefhat" | "flower" | "glasses" | "scarf";
}

const LOOKS: Record<string, Look> = {
  lola: { bg: "#2fb3a0", skin: "#8d5a3b", hair: "#1d1a2f", shirt: "#1d1a2f", hairStyle: "bob", extra: "shades" },
  bruno: { bg: "#ff7a59", skin: "#c98a5e", hair: "#1d1a2f", shirt: "#2b2350", hairStyle: "curly", extra: "sweat" },
  marco: { bg: "#ff7a59", skin: "#e0a77a", hair: "#3b2a20", shirt: "#fff6e8", hairStyle: "short", extra: "chefhat" },
  ana: { bg: "#7aa7ff", skin: "#6b4430", hair: "#141126", shirt: "#2c2552", hairStyle: "bun", extra: "glasses" },
  rosa: { bg: "#ffb547", skin: "#b5775a", hair: "#d9d4cf", shirt: "#c2410c", hairStyle: "wavy", extra: "flower" },
  tito: { bg: "#4ade9a", skin: "#a8673f", hair: "#1d1a2f", shirt: "#2563eb", hairStyle: "cap" },
  amara: { bg: "#7ad3ff", skin: "#5a3726", hair: "#141126", shirt: "#f4f1ea", hairStyle: "curly", extra: "glasses" },
  weber: { bg: "#9be37a", skin: "#e8b48f", hair: "#8a8f99", shirt: "#1e3a5f", hairStyle: "bun", extra: "glasses" },
  jonas: { bg: "#ffd166", skin: "#7a4a2e", hair: "#141126", shirt: "#c2410c", hairStyle: "short" },
  teo: { bg: "#b39dff", skin: "#d9a07a", hair: "#5a3a22", shirt: "#0f766e", hairStyle: "short", extra: "scarf" },
};

function Hair({ l }: { l: Look }) {
  switch (l.hairStyle) {
    case "bob":
      // Back of the bob is drawn behind the face in Portrait; this is the fringe.
      return <path d="M31 44c4-12 12-17 19-17s15 5 19 17c-8-5-24-6-38 0z" fill={l.hair} />;
    case "curly":
      return <path d="M27 42c-2-16 10-24 23-24s26 7 23 24c-3-6-8-9-12-9-3 4-9 5-14 2-6 3-14 2-20 7z" fill={l.hair} />;
    case "bun":
      return (
        <>
          <circle cx="50" cy="20" r="9" fill={l.hair} />
          <path d="M29 46c0-16 9-24 21-24s21 8 21 24c-6-8-14-11-21-11s-15 3-21 11z" fill={l.hair} />
        </>
      );
    case "wavy":
      return <path d="M27 52c-5-20 6-32 23-32s28 12 23 32c-2-10-8-15-12-16-4 4-18 4-22 0-4 1-10 6-12 16z" fill={l.hair} />;
    case "cap":
      return (
        <>
          <path d="M28 40c0-12 10-19 22-19s22 7 22 19z" fill="#2563eb" />
          <path d="M50 40h28c0 3-3 5-6 5H50z" fill="#1e40af" />
        </>
      );
    default:
      return <path d="M29 42c1-13 10-19 21-19s20 6 21 19c-6-5-14-7-21-7s-15 2-21 7z" fill={l.hair} />;
  }
}

function Extra({ l }: { l: Look }) {
  switch (l.extra) {
    case "shades":
      return (
        <>
          <rect x="33" y="44" width="14" height="9" rx="4" fill="#141126" />
          <rect x="53" y="44" width="14" height="9" rx="4" fill="#141126" />
          <path d="M47 48h6" stroke="#141126" strokeWidth="2" />
        </>
      );
    case "sweat":
      return <path d="M74 34c3 4 4 7 1 9s-6-2-1-9z" fill="#7ad3ff" />;
    case "chefhat":
      return (
        <>
          <path d="M30 30c-8-2-8-14 2-14 2-8 14-10 18-3 4-7 16-5 18 3 10 0 10 12 2 14z" fill="#fff" />
          <rect x="31" y="27" width="38" height="8" rx="2" fill="#f1e7d6" />
        </>
      );
    case "glasses":
      return (
        <g fill="none" stroke="#141126" strokeWidth="2">
          <circle cx="41" cy="48" r="6" />
          <circle cx="59" cy="48" r="6" />
          <path d="M47 48h6" />
        </g>
      );
    case "flower":
      return (
        <g transform="translate(70 30)">
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 5} cy={Math.sin((a * Math.PI) / 180) * 5} r="4" fill="#ff7a59" />
          ))}
          <circle r="3" fill="#ffd166" />
        </g>
      );
    default:
      return null;
  }
}

export function Portrait({ id, talking = false, size = 72 }: { id: string; talking?: boolean; size?: number }) {
  const l = LOOKS[id] ?? (LOOKS.lola as Look);
  const eyesHidden = l.extra === "shades";
  return (
    <svg className={`portrait ${talking ? "talking" : ""}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill={l.bg} />
      <path d="M16 100c3-22 17-30 34-30s31 8 34 30z" fill={l.shirt} />
      {l.extra === "scarf" && <path d="M38 72l12 12 12-12" fill="#ffb547" />}
      {l.hairStyle === "bob" && <path d="M26 54c-4-24 8-36 24-36s28 12 24 36l-4 14H30z" fill={l.hair} />}
      <ellipse cx="50" cy="50" rx="19" ry="21" fill={l.skin} />
      <Hair l={l} />
      {!eyesHidden && (
        <>
          <ellipse cx="41" cy="48" rx="3.2" ry="3.8" fill="#fff" />
          <ellipse cx="59" cy="48" rx="3.2" ry="3.8" fill="#fff" />
          <circle cx="41.5" cy="48.5" r="1.8" fill="#141126" />
          <circle cx="59.5" cy="48.5" r="1.8" fill="#141126" />
        </>
      )}
      <Extra l={l} />
      <ellipse className="mouth" cx="50" cy="61" rx="5" ry="2.2" fill="#4a1f1a" />
    </svg>
  );
}
