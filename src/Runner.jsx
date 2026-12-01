// Little running person: the player's walker. Drawn in map units with feet at (0, 0),
// facing right (mirrored when `facing` is 'left'). Arms and legs swing only while
// `running`; otherwise it stands still.
const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const STRIDE = '0.42s';
const SIZE = 1.25; // drawing scale on the map

// Rotation that swings a limb back and forth around its joint (0, 0).
// Back limbs use mirrored values, which puts them half a stride out of phase.
function Swing({ from, to, running }) {
  if (!running || reduceMotion) return null;
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      values={`${from};${to};${from}`}
      dur={STRIDE}
      repeatCount="indefinite"
      calcMode="spline"
      keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
    />
  );
}

export default function Runner({ x, y, facing = 'right', running = false }) {
  const flip = facing === 'left' ? -1 : 1;
  return (
    <g className="runner" transform={`translate(${x} ${y})`}>
      <circle className="runner-halo" r={14} cy={-12} />
      <ellipse className="runner-shadow" cx={0} cy={0.8} rx={6} ry={1.6} />
      <g transform={`scale(${flip * SIZE} ${SIZE})`}>
        {/* lean forward while running */}
        <g transform={running ? 'rotate(10)' : undefined}>
          <g>
            {/* body bob */}
            {running && !reduceMotion && (
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0 0;0 -1.1;0 0"
                dur={`${parseFloat(STRIDE) / 2}s`}
                repeatCount="indefinite"
              />
            )}
            {/* back arm and back leg (darker, behind the body) */}
            <g transform="translate(0.4 -14.2)">
              <g>
                <polyline className="runner-arm back" points="0,0 -0.4,3.4 2.2,5" />
                <Swing from={-55} to={50} running={running} />
              </g>
            </g>
            <g transform="translate(-0.4 -8)">
              <g>
                <polyline className="runner-leg back" points="0,0 1.8,4.2 0.4,8" />
                <Swing from={40} to={-40} running={running} />
              </g>
            </g>
            {/* torso + head */}
            <line className="runner-torso" x1={0.5} y1={-15} x2={-0.4} y2={-8.2} />
            <circle className="runner-head" cx={1.2} cy={-18.6} r={2.8} />
            {/* front leg and front arm */}
            <g transform="translate(-0.4 -8)">
              <g>
                <polyline className="runner-leg" points="0,0 1.8,4.2 0.4,8" />
                <Swing from={-40} to={40} running={running} />
              </g>
            </g>
            <g transform="translate(0.4 -14.2)">
              <g>
                <polyline className="runner-arm" points="0,0 -0.4,3.4 2.2,5" />
                <Swing from={50} to={-55} running={running} />
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}
