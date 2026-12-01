// Tiny running dog that marks the destination. Drawn in map units, feet at (0, 0),
// facing right (mirrored when `facing` is 'left'). Legs gallop and the tail wags via CSS (see .dog in styles.css);
// when `caught` is true it stops running and hops for joy. `barking` shows a "Woof!" bubble.
export default function Dog({ x, y, facing = 'right', caught = false, barking = false }) {
  return (
    <g className={`dog ${caught ? 'caught' : ''}`} transform={`translate(${x} ${y})`}>
      <circle className="dog-halo" r={13} cy={-8} />
      <ellipse className="dog-shadow" cx={0} cy={1} rx={10} ry={2} />
      <g className="dog-body" transform={facing === 'left' ? 'scale(-1 1)' : undefined}>
        {/* far legs (darker), drawn behind the body */}
        <line className="dog-leg far back" x1={-5} y1={-8} x2={-6} y2={0} />
        <line className="dog-leg far front" x1={5} y1={-8} x2={6} y2={0} />
        {/* tail */}
        <path className="dog-tail" d="M-7,-10 Q-11,-12 -12,-17" />
        {/* body */}
        <ellipse className="dog-fur" cx={0} cy={-9.5} rx={8} ry={4.2} />
        {/* near legs */}
        <line className="dog-leg near back" x1={-5} y1={-8} x2={-6} y2={0} />
        <line className="dog-leg near front" x1={5} y1={-8} x2={6} y2={0} />
        {/* head */}
        <g className="dog-head">
          <circle className="dog-fur" cx={8} cy={-14} r={4} />
          <ellipse className="dog-fur" cx={11.8} cy={-12.8} rx={2.6} ry={1.9} />
          <circle className="dog-nose" cx={14.2} cy={-13.2} r={0.9} />
          <circle className="dog-eye" cx={9.2} cy={-15} r={0.75} />
          <path className="dog-ear" d="M6,-17 Q4,-15 5,-11.5 Q7,-13 7.5,-16.5 Z" />
        </g>
      </g>
      {barking && (
        <g className="dog-woof" transform="translate(0 -24)">
          <rect x={-13} y={-7} width={26} height={11} rx={4} />
          <path d="M-2,4 L1,8 L3,4 Z" />
          <text x={0} y={1.2} textAnchor="middle">
            Woof!
          </text>
        </g>
      )}
    </g>
  );
}
