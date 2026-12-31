import type { DiagramEdge, DiagramNode, UMLRoleVisibility } from '../types/project';

/**
 * Pure edge geometry for the UML class diagram, shared by the screen
 * (ClassDiagramView) and the PNG export (exportService) so both always draw
 * the same lines and labels.
 *
 * - Edges used to be drawn center-to-center, so two or more relationships
 *   between the same pair of classes landed exactly on top of each other.
 *   Edges that share a pair of classes are now spread into parallel lanes. A
 *   pair with a single edge keeps the original geometry, so existing diagrams
 *   render exactly as before.
 * - A self-association (source === target) is drawn as a rectangular loop
 *   around one corner of its class; further loops on the same class take the
 *   other corners, then grow outwards.
 * - Role names and association names are placed greedily so they don't land
 *   on classes, multiplicity badges or other labels.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One end of an edge: where it touches its class and how its labels sit around it. */
export interface EdgeEnd {
  /** Point on the class border (or on the main association, for association-class connectors). */
  point: Point;
  /** Unit vector leaving the class along the end segment. */
  dir: Point;
  /**
   * Unit normal of the multiplicity side; the role name goes on the opposite
   * side. All lanes of a bundle share it, so badges of neighbouring lanes never
   * land on each other; on a self-loop it points inside the loop.
   */
  side: Point;
  /** Distance of the multiplicity badge along the end segment; undefined = the usual one. */
  badgeAlong?: number;
}

export interface LabelPlacement {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  /** Approximate area covered by the text (used to avoid overlaps and to size the export). */
  box: Rect;
}

export interface ClassEdgeGeometry {
  /** Polyline from the source end to the target end (two points for a straight edge). */
  points: Point[];
  /** Where an association-class connector attaches (middle of a line, far corner of a loop). */
  mid: Point;
  source: EdgeEnd;
  target: EdgeEnd;
  /** Present only when the edge has an association name. */
  name?: LabelPlacement;
  /** Present only when the edge has a role name at that end. */
  sourceRole?: LabelPlacement;
  targetRole?: LabelPlacement;
}

export const DEFAULT_NODE_WIDTH = 150;
export const DEFAULT_NODE_HEIGHT = 100;

/** Distance between parallel lanes: clears a multiplicity badge (22x15) drawn 12px off its own lane. */
export const PARALLEL_LANE_SPACING = 32;
/**
 * Lane distance when the bundle shows names or roles: on short lines a lane's
 * badges (up to ~22px off it) and the neighbour's text (gap + ~13px) share the
 * space between two lanes.
 */
export const NAMED_LANE_SPACING = 46;
/** Fraction of the class half-size the outermost lanes may use, keeping them off the class corners. */
const LANE_MARGIN_RATIO = 0.8;

const MULTIPLICITY_ALONG = 22;
const MULTIPLICITY_ACROSS = 12;
const BADGE_HALF_WIDTH = 11;
/** Name gap on the side without badges. */
const NAME_GAP = 8;
/** Name gap on the multiplicity side: clears the badges, centered 12px off the line and up to ~23px out. */
const NAME_GAP_PAST_BADGES = 26;
/**
 * Step along the line between names of neighbouring lanes when the lanes run
 * mostly vertically; its vertical part (>= 18 * cos 45° ≈ 12.7px) clears 11px text.
 */
const NAME_STAGGER = 18;
/** Rough advance of one character of the 11px texts (names are italic, a bit wider). */
const NAME_CHAR_WIDTH = 6.5;
const ROLE_CHAR_WIDTH = 6.2;
const LABEL_HEIGHT = 13;
/** Role text: distance from its class along the end segment, and from the line. */
const ROLE_ALONG = 6;
const ROLE_GAP = 5;
/** Along-the-line start for a role moved to the multiplicity side: past the badge (centered 22px out, 11px half-width). */
const ROLE_PAST_BADGE = 37;
/** Step used when sliding a label away from an overlap. */
const SLIDE_STEP = 7;

/** Self-loop around a class corner: inset of both ends from the corner, and reach outside the class. */
const LOOP_INSET = 36;
const LOOP_REACH = 50;
/** Extra inset/reach of each further ring of loops once all four corners are used. */
const LOOP_RING_STEP = 26;
/** Room around a loop that its labels need, used when checking a corner for obstacles. */
const LOOP_LABEL_MARGIN = 18;
/**
 * Corner preference for self-loops (signs of the corner relative to the class
 * center): bottom-right first, as UML tools draw it, then the opposite corner
 * (it shares no side with the first loop), then the remaining two. The actual
 * corner is the least obstructed one; this order only breaks ties.
 */
const LOOP_CORNERS: Point[] = [
  { x: 1, y: 1 },
  { x: -1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: -1 }
];
/** Edge types that may connect a class to itself (inheritance from itself makes no sense). */
const SELF_LOOP_TYPES = new Set(['association', 'aggregation', 'composition', 'reference']);

interface Box extends Rect {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}

const boxOf = (node: DiagramNode): Box => {
  const w = node.width || DEFAULT_NODE_WIDTH;
  const h = node.height || DEFAULT_NODE_HEIGHT;
  return {
    left: node.x,
    top: node.y,
    right: node.x + w,
    bottom: node.y + h,
    cx: node.x + w / 2,
    cy: node.y + h / 2,
    hw: w / 2,
    hh: h / 2
  };
};

/** Point where the ray leaving `from` (inside the box) along (dx, dy) crosses the box border. */
const rayExit = (box: Box, from: Point, dx: number, dy: number): Point => {
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (box.right - from.x) / dx);
  else if (dx < 0) t = Math.min(t, (box.left - from.x) / dx);
  if (dy > 0) t = Math.min(t, (box.bottom - from.y) / dy);
  else if (dy < 0) t = Math.min(t, (box.top - from.y) / dy);
  return Number.isFinite(t) ? { x: from.x + dx * t, y: from.y + dy * t } : { x: from.x, y: from.y };
};

/** Largest shift of the center along the unit normal (nx, ny) that still stays inside the box. */
const maxLaneOffset = (box: Box, nx: number, ny: number): number =>
  Math.min(nx !== 0 ? box.hw / Math.abs(nx) : Infinity, ny !== 0 ? box.hh / Math.abs(ny) : Infinity);

const rectsOverlap = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const overlapArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const inflate = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });

const boundsOf = (points: Point[]): Rect => ({
  left: Math.min(...points.map(p => p.x)),
  top: Math.min(...points.map(p => p.y)),
  right: Math.max(...points.map(p => p.x)),
  bottom: Math.max(...points.map(p => p.y))
});

type Segment = [Point, Point];

/** Whether segment pq crosses (or lies inside) rect r — Liang–Barsky clipping. */
const segmentHitsRect = ([p, q]: Segment, r: Rect): boolean => {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, p.x - r.left],
    [dx, r.right - p.x],
    [-dy, p.y - r.top],
    [dy, r.bottom - p.y]
  ];
  for (const [pk, qk] of checks) {
    if (pk === 0) {
      if (qk < 0) return false;
    } else {
      const t = qk / pk;
      if (pk < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
};

const segmentsOf = (points: Point[]): Segment[] => points.slice(1).map((q, i) => [points[i], q] as Segment);

/**
 * Occupied areas bucketed in a coarse grid, so checking a label candidate
 * only looks at nearby boxes. Without it, labelling every edge of a large
 * diagram costs tens of milliseconds and makes dragging a class stutter (the
 * layout is recomputed on every mouse move).
 */
class OccupiedAreas {
  private readonly cells = new Map<string, Rect[]>();
  private static readonly CELL = 120;

  private keys(r: Rect): string[] {
    const size = OccupiedAreas.CELL;
    const keys: string[] = [];
    for (let cx = Math.floor(r.left / size); cx <= Math.floor(r.right / size); cx++) {
      for (let cy = Math.floor(r.top / size); cy <= Math.floor(r.bottom / size); cy++) keys.push(`${cx},${cy}`);
    }
    return keys;
  }

  add(r: Rect) {
    for (const key of this.keys(r)) {
      const cell = this.cells.get(key);
      if (cell) cell.push(r);
      else this.cells.set(key, [r]);
    }
  }

  private nearby(r: Rect): Set<Rect> {
    const found = new Set<Rect>();
    for (const key of this.keys(r)) for (const o of this.cells.get(key) ?? []) found.add(o);
    return found;
  }

  hits(r: Rect): boolean {
    for (const o of this.nearby(r)) if (rectsOverlap(r, o)) return true;
    return false;
  }

  overlap(r: Rect): number {
    let sum = 0;
    for (const o of this.nearby(r)) sum += overlapArea(r, o);
    return sum;
  }
}

/** Text the diagram shows for the role at one end (e.g. "- dono"), or null when the end has no role. */
export const getRoleText = (edge: DiagramEdge, end: 'source' | 'target'): string | null => {
  const role = (end === 'source' ? edge.sourceRole : edge.targetRole)?.trim();
  if (!role) return null;
  const visibility: UMLRoleVisibility = (end === 'source' ? edge.sourceRoleVisibility : edge.targetRoleVisibility) ?? '-';
  return visibility ? `${visibility} ${role}` : role;
};

/** Center of the multiplicity badge near one end of the edge. */
export const getMultiplicityPosition = (g: ClassEdgeGeometry, end: 'source' | 'target'): Point => {
  const { point, dir, side, badgeAlong = MULTIPLICITY_ALONG } = g[end];
  return {
    x: point.x + dir.x * badgeAlong + side.x * MULTIPLICITY_ACROSS,
    y: point.y + dir.y * badgeAlong + side.y * MULTIPLICITY_ACROSS
  };
};

const badgeRect = (p: Point): Rect => ({ left: p.x - 11, top: p.y - 10, right: p.x + 11, bottom: p.y + 5 });

/**
 * Conceptual model: its classes are so low that a slanted line leaves through
 * the top or bottom at a shallow angle, where the badge would sit under the
 * class. Slides both badges along the line until they clear their own class,
 * without passing its middle (where the other badge and the name are).
 */
const slideBadgesOffClasses = (g: ClassEdgeGeometry, source: Box, target: Box) => {
  const [p, q] = [g.points[0], g.points[g.points.length - 1]];
  const farthest = Math.hypot(q.x - p.x, q.y - p.y) / 2 - BADGE_HALF_WIDTH;
  for (const [end, box] of [['source', source], ['target', target]] as const) {
    let along = MULTIPLICITY_ALONG;
    while (along < farthest && rectsOverlap(badgeRect(getMultiplicityPosition(g, end)), box)) {
      along += 1;
      g[end].badgeAlong = along;
    }
  }
};

/** Box of an 11px text drawn at baseline (x, y) with the given anchor. */
const textRect = (x: number, y: number, anchor: LabelPlacement['anchor'], width: number): Rect => {
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
  return { left, top: y - 10, right: left + width, bottom: y + 3 };
};

// ---------------------------------------------------------------------------
// Layout of the lines
// ---------------------------------------------------------------------------

/** Position of an edge inside the bundle of edges between its pair of classes. */
interface LaneInfo {
  group: DiagramEdge[];
  index: number;
}

/** Geometry plus the hints used to place the association name. */
interface Layout {
  geometry: ClassEdgeGeometry;
  /** Side (multiplier of `source.side`) where the association name goes. */
  nameSide: 1 | -1;
  /** Shift of the name along the line, so names of neighbouring vertical lanes don't overlap. */
  nameShift: Point;
  /** Self-loops: signs of the corner the loop goes around. */
  loopCorner?: Point;
  lane?: LaneInfo;
}

const straightLayout = (p1: Point, p2: Point, normal?: Point): Layout => {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);
  const u = { x: dist > 0 ? dx / dist : 0, y: dist > 0 ? dy / dist : 0 };
  const n = normal ?? { x: -u.y, y: u.x };
  return {
    geometry: {
      points: [p1, p2],
      mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
      source: { point: p1, dir: u, side: n },
      target: { point: p2, dir: { x: -u.x, y: -u.y }, side: n }
    },
    // Default: opposite the multiplicities, so the name never sits on a badge.
    nameSide: -1,
    nameShift: { x: 0, y: 0 }
  };
};

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Lays out every edge between one pair of classes as parallel lanes centered
 * on the line that joins the two class centers. The frame (direction and
 * normal) comes from the first edge of the pair, so edges drawn A->B and B->A
 * share the same lanes instead of mirroring onto each other.
 */
const layoutPair = (group: DiagramEdge[], nodeById: Map<string, DiagramNode>, layouts: Map<string, Layout>) => {
  const first = group[0];
  const a = boxOf(nodeById.get(first.sourceNodeId)!);
  const b = boxOf(nodeById.get(first.targetNodeId)!);
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return; // classes share the same center: no direction to draw along

  const count = group.length;
  if (count === 1) {
    // A lone edge keeps the original geometry exactly, including the badge side
    // taken from its own p1 -> p2 direction (it flips when the classes overlap).
    const layout = straightLayout(rayExit(a, { x: a.cx, y: a.cy }, dx, dy), rayExit(b, { x: b.cx, y: b.cy }, -dx, -dy));
    layout.lane = { group, index: 0 };
    layouts.set(first.id, layout);
    return;
  }

  const nx = -dy / dist;
  const ny = dx / dist;
  const maxOffset = LANE_MARGIN_RATIO * Math.min(maxLaneOffset(a, nx, ny), maxLaneOffset(b, nx, ny));
  const hasText = group.some(e => e.label || getRoleText(e, 'source') || getRoleText(e, 'target'));
  const spacing = Math.min(hasText ? NAMED_LANE_SPACING : PARALLEL_LANE_SPACING, (2 * maxOffset) / (count - 1));
  // Names are drawn horizontally: beside a mostly vertical lane they spread
  // sideways, so neighbouring lanes need their names at different heights.
  const mostlyVertical = Math.abs(dy) > Math.abs(dx);

  group.forEach((edge, index) => {
    const lane = index - (count - 1) / 2;
    const offset = lane * spacing;
    const exitA = rayExit(a, { x: a.cx + nx * offset, y: a.cy + ny * offset }, dx, dy);
    const exitB = rayExit(b, { x: b.cx + nx * offset, y: b.cy + ny * offset }, -dx, -dy);
    const forward = edge.sourceNodeId === first.sourceNodeId;
    const layout = straightLayout(forward ? exitA : exitB, forward ? exitB : exitA, { x: nx, y: ny });
    // The last lane puts its name on the outside of the bundle; every other lane
    // keeps it on the badge-free side, in the space before the previous lane.
    if (index === count - 1) layout.nameSide = 1;
    // Shift along the bundle's own direction (shared by A->B and B->A lanes) so the staggering stays consistent.
    if (mostlyVertical) {
      layout.nameShift = { x: (dx / dist) * lane * NAME_STAGGER, y: (dy / dist) * lane * NAME_STAGGER };
    }
    layout.lane = { group, index };
    layouts.set(edge.id, layout);
  });
};

/** Loop around corner `c`: leaves through the vertical side, comes back through the horizontal side. */
const loopPoints = (box: Box, c: Point, insetX: number, insetY: number, reach: number): Point[] => {
  const cornerX = c.x > 0 ? box.right : box.left;
  const cornerY = c.y > 0 ? box.bottom : box.top;
  const start = { x: cornerX, y: cornerY - c.y * insetY };
  const out = { x: cornerX + c.x * reach, y: start.y };
  const far = { x: out.x, y: cornerY + c.y * reach };
  const back = { x: cornerX - c.x * insetX, y: far.y };
  return [start, out, far, back, { x: back.x, y: cornerY }];
};

/**
 * Self-associations of one class: each loop turns around a corner outside the
 * class. Multiplicities sit inside the loop, roles outside.
 *
 * - The corner is the least obstructed free one: lines and badges of other
 *   edges near it, and any part of the loop leaving the canvas (x or y < 0,
 *   which the editor cannot show), count against it.
 * - Once all four corners are used, further loops form outer rings. The
 *   insets are spread over the available side length, so rings never collapse
 *   onto each other on short classes; a side shared by two corners gives each
 *   loop half of it, so their labels don't meet.
 */
const layoutSelfLoops = (
  group: DiagramEdge[],
  node: DiagramNode,
  layouts: Map<string, Layout>,
  obstacleSegments: Segment[],
  obstacleRects: Rect[]
) => {
  const box = boxOf(node);
  const cornerCount = LOOP_CORNERS.length;
  const ringCount = Math.ceil(group.length / cornerCount);
  const reachOf = (ring: number) => LOOP_REACH + ring * LOOP_RING_STEP;

  const obstruction = (points: Point[]): number => {
    const region = inflate(boundsOf(points), LOOP_LABEL_MARGIN);
    let score = 0;
    if (region.left < 0 || region.top < 0) score += 1000;
    for (const segment of obstacleSegments) if (segmentHitsRect(segment, region)) score += 10;
    for (const rect of obstacleRects) if (rectsOverlap(rect, region)) score += 5;
    return score;
  };

  // 1. Corners, ring by ring.
  const corners: Point[] = [];
  group.forEach((_, k) => {
    const ring = Math.floor(k / cornerCount);
    const usedInRing = corners.slice(ring * cornerCount);
    let best: Point | undefined;
    let bestScore = Infinity;
    for (const c of LOOP_CORNERS) {
      if (usedInRing.includes(c)) continue;
      const score = obstruction(loopPoints(box, c, Math.min(LOOP_INSET, box.hw * 0.9), Math.min(LOOP_INSET, box.hh * 0.9), reachOf(ring)));
      if (score < bestScore) {
        best = c;
        bestScore = score;
      }
    }
    corners.push(best!);
  });

  // 2. Insets along each side.
  const used = (c: Point) => corners.includes(c);
  const sharesVerticalSide = (c: Point) => used(LOOP_CORNERS.find(o => o.x === c.x && o.y !== c.y)!);
  const sharesHorizontalSide = (c: Point) => used(LOOP_CORNERS.find(o => o.y === c.y && o.x !== c.x)!);
  const insetFor = (half: number, shared: boolean, ring: number) => {
    const available = half * (shared ? 0.45 : 0.9);
    if (ringCount === 1) return Math.min(LOOP_INSET, available);
    const base = Math.min(LOOP_INSET, available / 2);
    const step = Math.min(LOOP_RING_STEP, (available - base) / (ringCount - 1));
    return base + ring * step;
  };

  group.forEach((edge, k) => {
    const c = corners[k];
    const ring = Math.floor(k / cornerCount);
    const points = loopPoints(
      box,
      c,
      insetFor(box.hw, sharesHorizontalSide(c), ring),
      insetFor(box.hh, sharesVerticalSide(c), ring),
      reachOf(ring)
    );
    layouts.set(edge.id, {
      geometry: {
        points,
        mid: points[2],
        source: { point: points[0], dir: { x: c.x, y: 0 }, side: { x: 0, y: c.y } },
        target: { point: points[4], dir: { x: 0, y: c.y }, side: { x: c.x, y: 0 } }
      },
      nameSide: 1,
      nameShift: { x: 0, y: 0 },
      loopCorner: c
    });
  });
};

/**
 * Whether the name of a lane can move to `side` without landing on the name of
 * the neighbouring lane that already uses the space on that side.
 */
const canMoveName = (lane: LaneInfo, side: 1 | -1, layouts: Map<string, Layout>): boolean => {
  const neighbour = lane.group[lane.index + side];
  if (!neighbour || !neighbour.label) return true;
  // The space between the two lanes is free if the neighbour keeps its name on its far side.
  return layouts.get(neighbour.id)?.nameSide === side;
};

/**
 * The association line an association-class connector hangs from (legacy
 * connectors have no `associatedEdgeId`). The object diagram uses it too, so
 * association-class objects link to the same association that is drawn.
 */
export const findMainAssociation =(connector: DiagramEdge, edges: DiagramEdge[]): DiagramEdge | undefined =>
  connector.associatedEdgeId
    ? edges.find(e => e.id === connector.associatedEdgeId)
    : edges.find(
        e => e.type === 'association' && (e.sourceNodeId === connector.sourceNodeId || e.targetNodeId === connector.sourceNodeId)
      );

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** Length of the segment that touches the given end. */
const endSegmentLength = (g: ClassEdgeGeometry, end: 'source' | 'target'): number => {
  const pts = g.points;
  const [p, q] = end === 'source' ? [pts[0], pts[1]] : [pts[pts.length - 1], pts[pts.length - 2]];
  return Math.hypot(q.x - p.x, q.y - p.y);
};

const crossesAny = (box: Rect, lines: Segment[]) => lines.some(line => segmentHitsRect(line, box));

/** First candidate with nothing in the way, or else the least cluttered one. */
const pickLabel = (candidates: LabelPlacement[], occupied: OccupiedAreas, avoidLines: Segment[]): LabelPlacement => {
  // Cheap pass first: the common case is a free spot, found with early exits.
  const free = candidates.find(c => !occupied.hits(c.box) && !crossesAny(c.box, avoidLines));
  if (free) return free;
  let best = candidates[0];
  let bestClutter = Infinity;
  for (const candidate of candidates) {
    const c =
      occupied.overlap(candidate.box) + avoidLines.reduce((sum, line) => sum + (segmentHitsRect(line, candidate.box) ? 50 : 0), 0);
    if (c < bestClutter) {
      best = candidate;
      bestClutter = c;
    }
  }
  return best;
};

/**
 * Role name at one end, as UML tools draw it: beside the end segment, on the
 * side opposite the multiplicity, right after the class. The text box is kept
 * wholly on its side of the line and tried, in order:
 * 1. along its own half of a straight edge (the whole end segment of a loop);
 * 2. on the multiplicity side, past the badge;
 * 3. along the rest of a straight edge (when the line is too short for both roles);
 * then the least cluttered candidate wins.
 */
const placeRole = (
  g: ClassEdgeGeometry,
  end: 'source' | 'target',
  text: string,
  occupied: OccupiedAreas,
  avoidLines: Segment[]
): LabelPlacement => {
  const { point, dir, side } = g[end];
  const isLoop = g.points.length > 2;
  const width = text.length * ROLE_CHAR_WIDTH;
  const halfAlong = (width / 2) * Math.abs(dir.x) + (LABEL_HEIGHT / 2) * Math.abs(dir.y);
  const segment = endSegmentLength(g, end);
  const ownPart = isLoop ? segment : segment / 2;

  const at = (s: Point, along: number): LabelPlacement => {
    const halfSide = (width / 2) * Math.abs(s.x) + (LABEL_HEIGHT / 2) * Math.abs(s.y);
    const cx = point.x + dir.x * (along + halfAlong) + s.x * (ROLE_GAP + halfSide);
    const cy = point.y + dir.y * (along + halfAlong) + s.y * (ROLE_GAP + halfSide);
    const baseline = cy + 4;
    return { x: cx, y: baseline, anchor: 'middle', box: textRect(cx, baseline, 'middle', width) };
  };
  const candidates: LabelPlacement[] = [];
  const sweep = (s: Point, from: number, to: number) => {
    for (let along = from; along <= to; along += SLIDE_STEP) candidates.push(at(s, along));
  };

  const outside = { x: -side.x, y: -side.y };
  sweep(outside, ROLE_ALONG, Math.max(ROLE_ALONG, ownPart - halfAlong));
  // Inside a loop the text must end before the loop turns, or it would cross it.
  sweep(side, ROLE_PAST_BADGE, isLoop ? segment - 2 * halfAlong - 4 : ownPart - halfAlong);
  if (!isLoop) {
    sweep(outside, ownPart - halfAlong + SLIDE_STEP, segment - 2 * halfAlong);
    sweep(side, ownPart - halfAlong + SLIDE_STEP, segment - 2 * halfAlong);
  }
  return pickLabel(candidates, occupied, avoidLines);
};

/** Association name: next to the middle of the line (or outside the far corner of a loop). */
const placeName = (layout: Layout, text: string, occupied: OccupiedAreas, avoidLines: Segment[]): LabelPlacement => {
  const g = layout.geometry;
  const width = text.length * NAME_CHAR_WIDTH;
  let x: number;
  let y: number;
  let anchor: LabelPlacement['anchor'];
  let slideDir: Point;

  if (layout.loopCorner) {
    const c = layout.loopCorner;
    x = g.mid.x + c.x * NAME_GAP;
    y = c.y > 0 ? g.mid.y + NAME_GAP + 10 : g.mid.y - NAME_GAP;
    anchor = c.x > 0 ? 'start' : 'end';
    slideDir = { x: -c.x, y: 0 };
  } else {
    const n = g.source.side;
    const sx = n.x * layout.nameSide;
    const sy = n.y * layout.nameSide;
    // On the multiplicity side the name is pushed past the badges.
    const gap = layout.nameSide === 1 ? NAME_GAP_PAST_BADGES : NAME_GAP;
    x = g.mid.x + sx * gap + layout.nameShift.x;
    y = g.mid.y + sy * gap + layout.nameShift.y;
    if (Math.abs(sy) >= Math.abs(sx)) {
      // Mostly horizontal line: center the text above or below it.
      if (sy >= 0) y += 10;
      anchor = 'middle';
    } else {
      // Mostly vertical line: grow the text away from the line.
      y += 4;
      anchor = sx < 0 ? 'end' : 'start';
    }
    slideDir = g.source.dir;
  }

  const at = (shift: number): LabelPlacement => {
    const px = x + slideDir.x * shift;
    const py = y + slideDir.y * shift;
    return { x: px, y: py, anchor, box: textRect(px, py, anchor, width) };
  };
  const shifts = [0, 2, -2, 4, -4, 6, -6, 8, -8].map(k => k * SLIDE_STEP);
  return pickLabel(shifts.map(at), occupied, avoidLines);
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Computes the drawn geometry (lines and label positions) of every
 * class-diagram edge, keyed by edge id. Edges that cannot be drawn (missing
 * class, classes sharing the same center) are absent from the map.
 * `isConceptual` keeps the multiplicities off the low boxes of a conceptual
 * model; without it every badge stays where it always was.
 */
export const computeClassEdgeGeometries = (
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  isConceptual = false
): Map<string, ClassEdgeGeometry> => {
  const nodeById = new Map(nodes.map(n => [n.id, n] as const));
  const layouts = new Map<string, Layout>();

  // 1. Class-to-class edges grouped by unordered pair, and self-loops grouped
  //    by class, both in creation order.
  const pairs = new Map<string, DiagramEdge[]>();
  const loops = new Map<string, DiagramEdge[]>();
  for (const edge of edges) {
    if (edge.type === 'association_class_connector') continue;
    if (!nodeById.has(edge.sourceNodeId) || !nodeById.has(edge.targetNodeId)) continue;
    const isSelf = edge.sourceNodeId === edge.targetNodeId;
    // An imported inheritance from a class to itself stays hidden, as it always was.
    if (isSelf && !SELF_LOOP_TYPES.has(edge.type)) continue;
    const bucket = isSelf ? loops : pairs;
    const key = isSelf ? edge.sourceNodeId : pairKey(edge.sourceNodeId, edge.targetNodeId);
    const group = bucket.get(key);
    if (group) group.push(edge);
    else bucket.set(key, [edge]);
  }
  pairs.forEach(group => layoutPair(group, nodeById, layouts));

  // Loops pick their corners around the lines and badges already laid out.
  const pairSegments: Segment[] = [];
  const pairBadges: Rect[] = [];
  pairs.forEach(group =>
    group.forEach(edge => {
      const layout = layouts.get(edge.id);
      if (!layout) return;
      if (isConceptual) {
        slideBadgesOffClasses(layout.geometry, boxOf(nodeById.get(edge.sourceNodeId)!), boxOf(nodeById.get(edge.targetNodeId)!));
      }
      pairSegments.push(...segmentsOf(layout.geometry.points));
      if (edge.sourceMultiplicity) pairBadges.push(badgeRect(getMultiplicityPosition(layout.geometry, 'source')));
      if (edge.targetMultiplicity) pairBadges.push(badgeRect(getMultiplicityPosition(layout.geometry, 'target')));
    })
  );
  loops.forEach((group, nodeId) => layoutSelfLoops(group, nodeById.get(nodeId)!, layouts, pairSegments, pairBadges));

  // 2. Association-class connectors: dashed line from the middle of their own
  //    association (its lane, or the far corner of a loop) to the association class.
  for (const edge of edges) {
    if (edge.type !== 'association_class_connector') continue;
    const src = nodeById.get(edge.sourceNodeId);
    const tgt = nodeById.get(edge.targetNodeId);
    if (!src || !tgt) continue;

    const tgtBox = boxOf(tgt);
    const main = findMainAssociation(edge, edges);
    const mainLayout = main ? layouts.get(main.id) : undefined;

    if (mainLayout) {
      const mid = mainLayout.geometry.mid;
      const center = { x: tgtBox.cx, y: tgtBox.cy };
      layouts.set(edge.id, straightLayout(mid, rayExit(tgtBox, center, mid.x - center.x, mid.y - center.y)));
      // The dashed connector leaves the association line towards the association
      // class: move the association name to the other side so the dash doesn't
      // cross it, unless that side is already taken by a neighbouring lane's name.
      const n = mainLayout.geometry.source.side;
      const towardsClass = (center.x - mid.x) * n.x + (center.y - mid.y) * n.y;
      const classSide = towardsClass > 0 ? 1 : -1;
      if (towardsClass !== 0 && mainLayout.nameSide === classSide && mainLayout.lane) {
        const otherSide = classSide === 1 ? -1 : 1;
        if (canMoveName(mainLayout.lane, otherSide, layouts)) mainLayout.nameSide = otherSide;
      }
      continue;
    }

    // Fallback: no main association found, draw it straight between both classes.
    const srcBox = boxOf(src);
    const dx = tgtBox.cx - srcBox.cx;
    const dy = tgtBox.cy - srcBox.cy;
    if (dx === 0 && dy === 0) continue;
    layouts.set(
      edge.id,
      straightLayout(
        rayExit(srcBox, { x: srcBox.cx, y: srcBox.cy }, dx, dy),
        rayExit(tgtBox, { x: tgtBox.cx, y: tgtBox.cy }, -dx, -dy)
      )
    );
  }

  // 3. Labels, placed greedily: classes and multiplicity badges are fixed
  //    obstacles, and dashed association-class connectors must not cross a
  //    label (they start right where names sit). Roles go first (they must
  //    stay at their ends), names last (they can slide along the line).
  const occupied = new OccupiedAreas();
  nodes.forEach(n => occupied.add(boxOf(n)));
  const connectorLines: Segment[] = [];
  for (const edge of edges) {
    const layout = layouts.get(edge.id);
    if (!layout) continue;
    if (edge.type === 'association_class_connector') connectorLines.push(...segmentsOf(layout.geometry.points));
    if (edge.sourceMultiplicity) occupied.add(badgeRect(getMultiplicityPosition(layout.geometry, 'source')));
    if (edge.targetMultiplicity) occupied.add(badgeRect(getMultiplicityPosition(layout.geometry, 'target')));
  }
  for (const edge of edges) {
    const layout = layouts.get(edge.id);
    if (!layout || edge.type === 'association_class_connector') continue;
    for (const end of ['source', 'target'] as const) {
      const text = getRoleText(edge, end);
      if (!text) continue;
      const placement = placeRole(layout.geometry, end, text, occupied, connectorLines);
      layout.geometry[end === 'source' ? 'sourceRole' : 'targetRole'] = placement;
      occupied.add(placement.box);
    }
  }
  for (const edge of edges) {
    const layout = layouts.get(edge.id);
    if (!layout || !edge.label || edge.type === 'association_class_connector') continue;
    layout.geometry.name = placeName(layout, edge.label, occupied, connectorLines);
    occupied.add(layout.geometry.name.box);
  }

  const out = new Map<string, ClassEdgeGeometry>();
  layouts.forEach((layout, id) => out.set(id, layout.geometry));
  return out;
};

/** Everything an edge draws (line, badges, labels), for sizing the exported image. */
export const getEdgeBounds = (g: ClassEdgeGeometry, edge: DiagramEdge): Rect => {
  const rects: Rect[] = g.points.map(p => ({ left: p.x, top: p.y, right: p.x, bottom: p.y }));
  if (edge.sourceMultiplicity) rects.push(badgeRect(getMultiplicityPosition(g, 'source')));
  if (edge.targetMultiplicity) rects.push(badgeRect(getMultiplicityPosition(g, 'target')));
  for (const label of [g.name, g.sourceRole, g.targetRole]) if (label) rects.push(label.box);
  return {
    left: Math.min(...rects.map(r => r.left)),
    top: Math.min(...rects.map(r => r.top)),
    right: Math.max(...rects.map(r => r.right)),
    bottom: Math.max(...rects.map(r => r.bottom))
  };
};

/** SVG `points` attribute of the edge polyline. */
export const toSvgPoints = (g: ClassEdgeGeometry): string => g.points.map(p => `${p.x},${p.y}`).join(' ');
