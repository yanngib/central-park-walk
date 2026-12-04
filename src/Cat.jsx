// Tiny running cat, the alternative to the dog. Same frame as Dog.jsx (map units, feet at
// (0, 0), facing right) and it reuses the dog's part classes, so it gallops, swishes its tail
// and hops when caught the same way; .cat in styles.css recolours it. `meowing` shows a bubble.
export default function Cat({ x, y, facing = 'right', caught = false, meowing = false }) {
  return (
    <g className={`dog cat ${caught ? 'caught' : ''}`} transform={`translate(${x} ${y})`}>
      <circle className="dog-halo" r={13} cy={-8} />
      <ellipse className="dog-shadow" cx={0} cy={1} rx={9} ry={2} />
      <g className="dog-body" transform={facing === 'left' ? 'scale(-1 1)' : undefined}>
        {/* far legs, behind the body */}
        <line className="dog-leg far back" x1={-5} y1={-8} x2={-5.5} y2={0} />
        <line className="dog-leg far front" x1={5} y1={-8} x2={5.5} y2={0} />
        {/* long tail curling up */}
        <path className="dog-tail" d="M-7,-10 Q-13,-10 -13,-17 Q-13,-21 -10,-20.5" />
        {/* slim body */}
        <ellipse className="dog-fur" cx={0} cy={-9.5} rx={7.5} ry={3.6} />
        <path className="cat-stripe" d="M-3,-13 L-2.4,-10.5 M0,-13.1 L0.4,-10.5 M3,-12.8 L3.2,-10.5" />
        {/* near legs */}
        <line className="dog-leg near back" x1={-5} y1={-8} x2={-5.5} y2={0} />
        <line className="dog-leg near front" x1={5} y1={-8} x2={5.5} y2={0} />
        {/* head: pointy ears, short muzzle, whiskers */}
        <g className="dog-head">
          <path className="cat-ear" d="M5.3,-16 L5.8,-21 L8.6,-17.6 Z" />
          <path className="cat-ear" d="M8.6,-17.8 L11.6,-21 L11.4,-16.2 Z" />
          <path className="cat-ear-inner" d="M6.2,-17 L6.5,-19.5 L7.9,-17.8 Z" />
          <path className="cat-ear-inner" d="M9.5,-17.9 L11.1,-19.6 L10.9,-17.2 Z" />
          <circle className="dog-fur" cx={8.5} cy={-14.5} r={3.8} />
          <circle className="dog-eye" cx={9.8} cy={-15.3} r={0.7} />
          <path className="cat-nose" d="M11.9,-14 L12.9,-14 L12.4,-13.3 Z" />
          <path className="cat-whisker" d="M12.2,-13.4 L15.5,-14.4 M12.2,-13.1 L15.6,-12.6 M12.1,-12.8 L15,-11.2" />
        </g>
      </g>
      {meowing && (
        <g className="dog-woof" transform="translate(0 -26)">
          <rect x={-14} y={-7} width={28} height={11} rx={4} />
          <path d="M-2,4 L1,8 L3,4 Z" />
          <text x={0} y={1.2} textAnchor="middle">
            Meow!
          </text>
        </g>
      )}
    </g>
  );
}
