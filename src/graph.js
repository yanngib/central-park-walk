import raw from './graph.json' with { type: 'json' };

export const WIDTH = raw.metadata.image_width;
export const HEIGHT = raw.metadata.image_height;
export const vertices = raw.vertices;
export const edges = raw.edges;

// Screen directions (y grows downward).
export const DIRECTIONS = {
  up: { dx: 0, dy: -1, label: '▲', name: 'North' },
  down: { dx: 0, dy: 1, label: '▼', name: 'South' },
  left: { dx: -1, dy: 0, label: '◀', name: 'West' },
  right: { dx: 1, dy: 0, label: '▶', name: 'East' },
};

// Max angle (degrees) between a button direction and a path's heading.
const MAX_ANGLE = 80;

// adjacency: vertexId -> [{ edge, to, points (ordered from this vertex) }]
const adjacency = new Map(vertices.map((v) => [v.id, []]));
for (const e of edges) {
  adjacency.get(e.origin).push({ edge: e.id, to: e.destination, points: e.points });
  if (e.origin !== e.destination) {
    adjacency
      .get(e.destination)
      .push({ edge: e.id, to: e.origin, points: [...e.points].reverse() });
  }
}

// Heading of a path leaving a vertex: blend of the first segment and the overall chord,
// so curvy paths are matched by where they actually start going.
function heading(points) {
  const a = points[0];
  const near = points[Math.min(2, points.length - 1)];
  const far = points[points.length - 1];
  const n1 = norm(near.x - a.x, near.y - a.y);
  const n2 = norm(far.x - a.x, far.y - a.y);
  return norm(n1.x * 0.7 + n2.x * 0.3, n1.y * 0.7 + n2.y * 0.3);
}

function norm(x, y) {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

function angleBetween(h, d) {
  const dot = Math.max(-1, Math.min(1, h.x * d.dx + h.y * d.dy));
  return (Math.acos(dot) * 180) / Math.PI;
}

// For a vertex, map each of the 4 directions to at most one outgoing path.
// Greedy best-match so that two paths going roughly the same way land on
// different buttons whenever possible.
export function movesFrom(vertexId) {
  const options = adjacency.get(vertexId) ?? [];
  const pairs = [];
  options.forEach((opt, i) => {
    const h = heading(opt.points);
    for (const [dir, d] of Object.entries(DIRECTIONS)) {
      pairs.push({ dir, i, ang: angleBetween(h, d) });
    }
  });
  pairs.sort((a, b) => a.ang - b.ang);
  const result = {};
  const used = new Set();
  // First pass: natural matches; second pass: give leftover paths to a free button.
  for (const limit of [MAX_ANGLE, 135]) {
    for (const p of pairs) {
      if (p.ang > limit || result[p.dir] || used.has(p.i)) continue;
      result[p.dir] = options[p.i];
      used.add(p.i);
    }
  }
  return result;
}

// All paths leaving a vertex: [{ edge, to, points (ordered from this vertex) }].
export function neighborsOf(vertexId) {
  return adjacency.get(vertexId) ?? [];
}

// Fewest number of paths between every vertex and `from` (BFS).
export function hopsFrom(from) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const v = queue.shift();
    for (const n of adjacency.get(v)) {
      if (!dist.has(n.to)) {
        dist.set(n.to, dist.get(v) + 1);
        queue.push(n.to);
      }
    }
  }
  return dist;
}

const MIN_HOPS = 4;

// Random start + reachable destination at least MIN_HOPS paths away (when possible).
export function randomChallenge() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  for (let tries = 0; tries < 50; tries++) {
    const start = pick(vertices).id;
    const dist = hopsFrom(start);
    const far = [...dist].filter(([, d]) => d >= MIN_HOPS);
    const candidates = far.length ? far : [...dist].filter(([, d]) => d > 0);
    if (candidates.length) {
      const [target, hops] = pick(candidates);
      return { start, target, hops };
    }
  }
  return { start: vertices[0].id, target: vertices[1].id, hops: hopsFrom(vertices[0].id).get(vertices[1].id) ?? 0 };
}

export function pathLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

// Point at distance `dist` along a polyline.
export function pointAt(points, dist) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist <= seg) {
      const t = seg ? dist / seg : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    dist -= seg;
  }
  return points[points.length - 1];
}

export function polylineStr(points) {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}
