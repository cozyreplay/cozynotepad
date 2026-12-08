import type { CSSProperties } from "react";

/** Decoration for Super Cozy Mode, styled and animated in cozy.css. None of it takes input. */

/** Where each ember rises, and how long and how late: [left %, seconds, delay, size px]. */
const EMBERS = [
  [6, 17, 0, 4],
  [17, 23, -9, 3],
  [29, 19, -4, 2],
  [41, 26, -17, 3],
  [53, 21, -12, 2],
  [64, 18, -2, 3],
  [73, 24, -20, 4],
  [84, 20, -7, 3],
  [93, 22, -14, 2],
];

/** Firelight over the whole window: a flickering glow, darkened corners and rising embers. */
export function CozyGlow() {
  return (
    <div aria-hidden className="cozy-glow">
      {EMBERS.map(([left, duration, delay, size]) => (
        <span
          key={left}
          className="cozy-ember"
          style={
            {
              left: `${left}%`,
              width: size,
              height: size,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** A windowsill under the paper. It has its own strip, so it never covers the text. */
export function CozyShelf() {
  return (
    <div aria-hidden className="cozy-shelf">
      {/* Potted plant */}
      <svg width="40" height="44" viewBox="0 0 40 44">
        <g className="cozy-leaves" fill="var(--leaf)">
          <ellipse cx="12" cy="18" rx="5" ry="10" transform="rotate(-35 12 18)" />
          <ellipse cx="28" cy="18" rx="5" ry="10" transform="rotate(35 28 18)" />
          <ellipse cx="20" cy="13" rx="5" ry="12" />
        </g>
        <path d="M9 26h22l-4 18H13z" fill="var(--accent)" />
        <rect x="7" y="24" width="26" height="5" rx="2" fill="var(--accent)" />
      </svg>

      <div className="ml-auto flex items-end gap-5">
        {/* Candle */}
        <svg width="20" height="44" viewBox="0 0 20 44" overflow="visible">
          <circle className="cozy-halo" cx="10" cy="12" r="16" fill="#ffb347" />
          <g className="cozy-flame">
            <path d="M10 2c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" fill="#ff9d2e" />
            <path d="M10 9c2 3 3 5 3 6a3 3 0 0 1-6 0c0-1 1-3 3-6z" fill="#ffe9a8" />
          </g>
          <path d="M10 18v5" stroke="var(--ink)" strokeWidth="1.5" />
          <rect x="3" y="22" width="14" height="22" rx="2" fill="#f3e3c0" />
        </svg>

        {/* Mug of something warm */}
        <svg width="34" height="44" viewBox="0 0 34 44">
          <g fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinecap="round">
            <path className="cozy-steam" d="M9 20c-4-4 4-7 0-12" />
            <path className="cozy-steam" d="M16 20c-4-4 4-7 0-12" />
            <path className="cozy-steam" d="M23 20c-4-4 4-7 0-12" />
          </g>
          <path d="M26 28c9-1 9 12-1 11" fill="none" stroke="var(--accent)" strokeWidth="3" />
          <path d="M4 24h24v14a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="var(--accent)" />
          <path
            d="M16 37c-7-4-5-10 0-6 5-4 7 2 0 6z"
            fill="var(--paper)"
          />
        </svg>

        {/* Sleeping cat */}
        <svg width="76" height="44" viewBox="0 0 76 44" overflow="visible">
          <g fill="var(--cat)">
            <ellipse className="cozy-breathe" cx="44" cy="31" rx="27" ry="13" />
            <circle cx="22" cy="31" r="12" />
            <path d="M12 26l1-12 9 8zM23 21l9-7 1 13z" />
          </g>
          <g fill="none" stroke="var(--paper)" strokeWidth="1.5" strokeLinecap="round">
            <path d="M15 31q3 3 6 0M25 31q3 3 5 0" />
          </g>
          <path
            className="cozy-tail"
            d="M68 33c6 10-14 12-34 8"
            fill="none"
            stroke="var(--cat)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <g fill="var(--muted)" fontSize="10" fontFamily="serif" fontStyle="italic">
            <text className="cozy-zzz" x="32" y="16">
              z
            </text>
            <text className="cozy-zzz" x="40" y="12">
              z
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
