/** Original flat-illustration portraits for the demo cast (no real people, no third-party characters). */
export function Portrait({ id, talking = false, size = 72 }: { id: string; talking?: boolean; size?: number }) {
  const mouth = talking ? "talking" : "";
  if (id === "bruno") {
    return (
      <svg className={`portrait ${mouth}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="50" fill="#ff7a59" />
        <path d="M18 100c2-20 16-30 32-30s30 10 32 30z" fill="#2b2350" />
        <path d="M30 100l6-26M70 100l-6-26" stroke="#fff6e8" strokeWidth="3" />
        <circle cx="50" cy="46" r="22" fill="#c98a5e" />
        <path d="M27 42c-2-16 10-24 23-24s26 7 23 24c-3-6-8-9-12-9-3 4-9 5-14 2-6 3-14 2-20 7z" fill="#1d1a2f" />
        <ellipse cx="41" cy="47" rx="5" ry="6" fill="#fff" />
        <ellipse cx="59" cy="47" rx="5" ry="6" fill="#fff" />
        <circle cx="42" cy="48" r="2.4" fill="#1d1a2f" />
        <circle cx="60" cy="48" r="2.4" fill="#1d1a2f" />
        <path d="M35 38l10 2M65 38l-10 2" stroke="#1d1a2f" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse className="mouth" cx="50" cy="59" rx="5" ry="3" fill="#5a2a1e" />
        <path d="M74 34c3 4 4 7 1 9s-6-2-1-9z" fill="#7ad3ff" />
      </svg>
    );
  }
  // Lola (default)
  return (
    <svg className={`portrait ${mouth}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill="#2fb3a0" />
      <path d="M16 100c3-22 17-30 34-30s31 8 34 30z" fill="#1d1a2f" />
      <path d="M38 72l12 12 12-12" fill="#ffb547" />
      <path d="M26 54c-4-24 8-36 24-36s28 12 24 36l-4 14H30z" fill="#1d1a2f" />
      <ellipse cx="50" cy="50" rx="19" ry="21" fill="#8d5a3b" />
      <path d="M31 44c4-12 12-17 19-17s15 5 19 17c-8-5-24-6-38 0z" fill="#1d1a2f" />
      <rect x="33" y="44" width="14" height="9" rx="4" fill="#141126" />
      <rect x="53" y="44" width="14" height="9" rx="4" fill="#141126" />
      <path d="M47 48h6" stroke="#141126" strokeWidth="2" />
      <path d="M36 46l5-1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".6" />
      <ellipse className="mouth" cx="50" cy="61" rx="5" ry="2" fill="#4a1f1a" />
    </svg>
  );
}
