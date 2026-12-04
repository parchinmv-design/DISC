/** A small optical study: the same world seen from several directions. */
export function PerspectiveArt() {
  return (
    <div className="perspective-art" aria-hidden="true">
      <span className="perspective-coordinate coordinate-top">CSID / ПОЛЕ ЗРЕНИЯ</span>
      <div className="perspective-orbits">
        <svg viewBox="0 0 340 280" fill="none" focusable="false" aria-hidden="true">
          <path className="art-guide" d="M170 12v256M25 140h290" />
          <circle className="art-outer" cx="170" cy="140" r="113" />
          <circle className="art-inner" cx="170" cy="140" r="89" />
          <g className="art-meridians" stroke="currentColor" strokeWidth="1.2">
            <ellipse cx="170" cy="140" rx="44" ry="113" transform="rotate(-38 170 140)" />
            <ellipse cx="170" cy="140" rx="44" ry="113" transform="rotate(38 170 140)" />
            <ellipse cx="170" cy="140" rx="113" ry="44" />
          </g>
          <path className="art-horizon" d="M57 140c43-39 183-39 226 0-43 39-183 39-226 0Z" />
          <circle className="art-center" cx="170" cy="140" r="7" />
          <circle className="art-point" cx="240" cy="51" r="6" />
          <circle className="art-point-secondary" cx="73" cy="198" r="4" />
          <path className="art-tick" d="M166 12h8M166 268h8M24 136v8M316 136v8" />
        </svg>
      </div>
      <div className="perspective-caption">
        <span>
          Один мир.
          <br />
          <strong>Разные взгляды.</strong>
        </span>
        <span className="perspective-index">01 — ∞</span>
      </div>
    </div>
  );
}
