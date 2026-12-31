import type {
  DiagramData,
  DiagramEdge,
  DiagramNode,
  ObjectDiagramData,
  ObjectLink,
  UMLAttribute,
  UMLObject
} from '../types/project';
import {
  computeClassEdgeGeometries,
  findMainAssociation,
  getEdgeBounds,
  type ClassEdgeGeometry,
  type LabelPlacement,
  type Rect
} from './classDiagramGeometry.ts';
import { normalizeClassFill } from './classColors.ts';

/**
 * Rules of the UML object diagram, shared by ObjectDiagramView and the PNG
 * export. The object diagram is a secondary artefact derived from the class
 * diagram: its objects point at classes and its links at associations, so
 * slots, class names and link options always follow the current class diagram.
 *
 * - Generation creates OBJECTS_PER_CLASS objects of every class and links them
 *   so that the multiplicities of each association hold (see `pairObjects`).
 * - An association that has an association class is not drawn object-to-object:
 *   each of its links becomes an object of the association class linked to both
 *   ends, as UML tools draw it.
 * - Inheritance has no links; an object of a subclass shows the inherited
 *   attributes as slots too.
 */

export const OBJECTS_PER_CLASS = 2;

/** Relationship types whose instances are links between objects (inheritance has none). */
const LINKABLE_TYPES = new Set<DiagramEdge['type']>(['association', 'aggregation', 'composition', 'reference']);

export const OBJECT_HEADER_HEIGHT = 26;
export const OBJECT_SLOT_HEIGHT = 16;
/** Rough advance of one character: 12px semi-bold title and 11px slots. */
const TITLE_CHAR_WIDTH = 7.2;
const SLOT_CHAR_WIDTH = 6.3;
const OBJECT_TEXT_PADDING = 12;
const MIN_OBJECT_WIDTH = 110;
const MAX_OBJECT_WIDTH = 380;
/** Free space kept between objects by the automatic layout. */
const OBJECT_GAP = 30;
/** Space between the copies of the class layout (one copy per object index). */
const COPY_GAP = 90;
const LAYOUT_MARGIN = 40;

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// ---------------------------------------------------------------------------
// Class model
// ---------------------------------------------------------------------------

export interface ClassModel {
  classes: DiagramNode[];
  classById: Map<string, DiagramNode>;
  edges: DiagramEdge[];
  edgeById: Map<string, DiagramEdge>;
  /** Direct superclasses of each class. */
  parents: Map<string, string[]>;
  /** Association-class connector id -> the association it hangs from (the one drawn). */
  connectorMain: Map<string, DiagramEdge>;
  /** Association id -> its association-class connector. */
  associationClassOf: Map<string, DiagramEdge>;
  /** Number of associations per unordered pair of classes (a self-association counts for its class). */
  associationsPerPair: Map<string, number>;
}

export const buildClassModel = (diagram: DiagramData | undefined): ClassModel => {
  const nodes = diagram?.nodes || [];
  const edges = diagram?.edges || [];
  const classes = nodes.filter(n => n.type === 'uml_class');
  const classById = new Map(classes.map(c => [c.id, c] as const));
  const parents = new Map<string, string[]>();
  const connectorMain = new Map<string, DiagramEdge>();
  const associationClassOf = new Map<string, DiagramEdge>();
  const associationsPerPair = new Map<string, number>();

  for (const edge of edges) {
    if (!classById.has(edge.sourceNodeId) || !classById.has(edge.targetNodeId)) continue;
    if (edge.type === 'generalization' && edge.sourceNodeId !== edge.targetNodeId) {
      parents.set(edge.sourceNodeId, [...(parents.get(edge.sourceNodeId) || []), edge.targetNodeId]);
    } else if (LINKABLE_TYPES.has(edge.type)) {
      const key = pairKey(edge.sourceNodeId, edge.targetNodeId);
      associationsPerPair.set(key, (associationsPerPair.get(key) || 0) + 1);
    }
  }
  for (const edge of edges) {
    // The association class is the connector's target (see ClassDiagramView).
    if (edge.type !== 'association_class_connector' || !classById.has(edge.targetNodeId)) continue;
    const main = findMainAssociation(edge, edges);
    if (!main || !LINKABLE_TYPES.has(main.type)) continue;
    if (!classById.has(main.sourceNodeId) || !classById.has(main.targetNodeId)) continue;
    connectorMain.set(edge.id, main);
    if (!associationClassOf.has(main.id)) associationClassOf.set(main.id, edge);
  }

  return {
    classes,
    classById,
    edges,
    edgeById: new Map(edges.map(e => [e.id, e] as const)),
    parents,
    connectorMain,
    associationClassOf,
    associationsPerPair
  };
};

/** The class followed by all its superclasses (cycles in imported data are ignored). */
export const getLineage = (model: ClassModel, classId: string): string[] => {
  const out: string[] = [];
  const queue = [classId];
  while (queue.length) {
    const id = queue.shift()!;
    if (out.includes(id)) continue;
    out.push(id);
    queue.push(...(model.parents.get(id) || []));
  }
  return out;
};

const className = (model: ClassModel, classId: string) => model.classById.get(classId)?.label ?? '?';

// ---------------------------------------------------------------------------
// Slots and object boxes
// ---------------------------------------------------------------------------

export interface ObjectSlot {
  /** Key of the value in `UMLObject.slotValues`. */
  key: string;
  /** Attribute name without stereotypes ('<<oid>> id' -> 'id'). */
  name: string;
  type: string;
  ownerClassId: string;
  inherited: boolean;
}

export const getSlotKey = (ownerClassId: string, attribute: UMLAttribute, index: number): string =>
  attribute.id || `${ownerClassId}#${index}`;

/**
 * Writes each attribute's current slot key into its id. Run it before
 * reordering: an attribute without id (imported data) is keyed by its
 * position, so moving it would hand its object values to another attribute.
 */
export const pinSlotKeys = (ownerClassId: string, attributes: UMLAttribute[]): UMLAttribute[] =>
  attributes.map((attribute, index) => (attribute.id ? attribute : { ...attribute, id: getSlotKey(ownerClassId, attribute, index) }));

const slotName = (attributeName: string) => attributeName.replace(/<<[^>]*>>|«[^»]*»/g, '').trim() || attributeName.trim();

/** Slots of an object of the class: inherited attributes first, as UML tools list them. */
export const getClassSlots = (model: ClassModel, classId: string): ObjectSlot[] => {
  const slots: ObjectSlot[] = [];
  const seen = new Set<string>();
  for (const ownerId of getLineage(model, classId).reverse()) {
    (model.classById.get(ownerId)?.attributes || []).forEach((attribute, index) => {
      const key = getSlotKey(ownerId, attribute, index);
      if (seen.has(key)) return;
      seen.add(key);
      slots.push({ key, name: slotName(attribute.name), type: attribute.type, ownerClassId: ownerId, inherited: ownerId !== classId });
    });
  }
  return slots;
};

export interface DescribedSlot extends ObjectSlot {
  value: string;
  /** 'name = value', or just 'name' while the value is empty (as in Astah). */
  text: string;
}

export interface ObjectBox {
  object: UMLObject;
  /** False when the class was deleted from the class diagram. */
  hasClass: boolean;
  /** 'c1 : Cliente' (':Cliente' for an anonymous object). */
  title: string;
  slots: DescribedSlot[];
  /**
   * Fill inherited from the class (already validated '#rrggbb'); undefined = theme
   * default. Never stored on the object: repainting the class repaints its objects.
   */
  fillColor?: string;
  width: number;
  height: number;
}

export const getObjectTitle = (name: string, classLabel: string) => (name.trim() ? `${name.trim()} : ${classLabel}` : `:${classLabel}`);

export const getObjectSize = (title: string, lines: string[]) => {
  const textWidth = Math.max(title.length * TITLE_CHAR_WIDTH, ...lines.map(line => line.length * SLOT_CHAR_WIDTH));
  return {
    width: Math.ceil(Math.min(MAX_OBJECT_WIDTH, Math.max(MIN_OBJECT_WIDTH, textWidth + 2 * OBJECT_TEXT_PADDING))),
    height: OBJECT_HEADER_HEIGHT + (lines.length ? lines.length * OBJECT_SLOT_HEIGHT + 8 : 6)
  };
};

/** Cuts a slot line that would overflow the widest box. */
export const fitSlotText = (text: string, boxWidth: number): string => {
  // The epsilon absorbs float error: a line that sized the box always fits it.
  const maxChars = Math.floor((boxWidth - 2 * OBJECT_TEXT_PADDING) / SLOT_CHAR_WIDTH + 1e-6);
  return text.length > maxChars ? `${text.slice(0, Math.max(1, maxChars - 1))}…` : text;
};

export const describeObject = (model: ClassModel, object: UMLObject): ObjectBox => {
  const cls = model.classById.get(object.classId);
  const title = getObjectTitle(object.name, cls ? cls.label : '?');
  const slots: DescribedSlot[] = cls
    ? getClassSlots(model, cls.id).map(slot => {
        const value = object.slotValues?.[slot.key] ?? '';
        return { ...slot, value, text: value.trim() ? `${slot.name} = ${value.trim()}` : slot.name };
      })
    : [];
  return {
    object,
    hasClass: !!cls,
    title,
    slots,
    fillColor: normalizeClassFill(cls?.fillColor),
    ...getObjectSize(title, slots.map(s => s.text))
  };
};

// ---------------------------------------------------------------------------
// Object names
// ---------------------------------------------------------------------------

/** Connector words skipped by the initials ('ItemDeLocacao' -> 'il'). */
const NAME_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'of', 'the', 'and']);

const splitWords = (name: string): string[] =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .flatMap(part => part.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) || []);

/** Name prefixes to try for a class, most compact first: 'JogoPlataforma' -> jp, jop, jogp, ... */
const prefixCandidates = (label: string): string[] => {
  const words = splitWords(label);
  const meaningful = words.filter(w => !NAME_STOPWORDS.has(w.toLowerCase()));
  const parts = meaningful.length ? meaningful : words;
  if (!parts.length) return ['obj'];
  // Short acronyms stay whole ('UF' -> 'uf').
  const initialOf = (w: string) => (/^[A-Z]{2,3}$/.test(w) ? w : w[0]).toLowerCase();
  const rest = parts.slice(1).map(initialOf).join('');
  const first = parts[0].toLowerCase();
  const candidates = [parts.map(initialOf).join('')];
  for (let k = 2; k <= first.length; k++) candidates.push(first.slice(0, k) + rest);
  return candidates;
};

/** One distinct prefix per class, in class order ('Cliente' -> c, then 'Console' -> co). */
export const computeObjectPrefixes = (classes: DiagramNode[]): Map<string, string> => {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const cls of classes) {
    const candidates = prefixCandidates(cls.label);
    let prefix = candidates.find(c => !used.has(c));
    for (let n = 2; !prefix; n++) if (!used.has(`${candidates[0]}${'x'.repeat(n - 1)}`)) prefix = `${candidates[0]}${'x'.repeat(n - 1)}`;
    used.add(prefix);
    out.set(cls.id, prefix);
  }
  return out;
};

/** Next free name for a new object of the class, following the names already in use ('c1', 'c2' -> 'c3'). */
export const nextObjectName = (model: ClassModel, objects: UMLObject[], classId: string): string => {
  const counts = new Map<string, number>();
  for (const o of objects) {
    const match = o.classId === classId ? /^([A-Za-z_]+)\d+$/.exec(o.name) : null;
    if (match) counts.set(match[1], (counts.get(match[1]) || 0) + 1);
  }
  const prefix =
    [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? computeObjectPrefixes(model.classes).get(classId) ?? 'obj';
  const taken = new Set(objects.map(o => o.name));
  let n = 1;
  for (const o of objects) {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(o.name);
    if (match) n = Math.max(n, Number(match[1]) + 1);
  }
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
};

/** Generated objects come numbered: an 'id' attribute starts with that number (id = 1, id = 2). */
const initialSlotValues = (model: ClassModel, classId: string, number: number): Record<string, string> | undefined => {
  const values: Record<string, string> = {};
  for (const slot of getClassSlots(model, classId)) if (slot.name.toLowerCase() === 'id') values[slot.key] = String(number);
  return Object.keys(values).length ? values : undefined;
};

// ---------------------------------------------------------------------------
// Multiplicities and link generation
// ---------------------------------------------------------------------------

export interface Multiplicity {
  lower: number;
  upper: number;
}

/**
 * '1' -> 1..1, '*' -> 0..∞, '0..1', '1..*' (also '1…*', as autocorrect writes
 * it). Empty or unreadable text ('0.*', '1-*', 'muitos') constrains nothing: a
 * typo must never make an association vanish from the generated diagram.
 */
export const parseMultiplicity = (text?: string): Multiplicity => {
  const free = { lower: 0, upper: Infinity };
  const bound = (s: string) => (/^\d+$/.test(s) ? Number(s) : /^(\*|n)$/i.test(s) ? Infinity : NaN);
  const parts = (text || '').trim().replace(/…/g, '..').split('..').map(part => part.trim());
  if (parts.length === 1) {
    const v = bound(parts[0]);
    return Number.isNaN(v) || v === Infinity ? free : { lower: v, upper: v };
  }
  if (parts.length !== 2) return free;
  const lower = bound(parts[0]);
  const upper = bound(parts[1]);
  if (Number.isNaN(lower) || Number.isNaN(upper) || lower === Infinity || upper < lower) return free;
  return { lower, upper };
};

/**
 * Which source objects link to which target objects for one association, as
 * index pairs [sourceIndex, targetIndex]:
 * - object k of one class with object k of the other, so the generated diagram
 *   reads as copies of the class diagram;
 * - `shift` rotates the pairing (k with k+1): the caller uses it for a further
 *   association with the same multiplicities between the same classes, so they
 *   never link the same two objects (a match's home team is not also its away
 *   team);
 * - a self-association links two different objects of the class;
 * - links are then added only where a lower bound demands it (e.g. '2..*'),
 *   never past an upper bound.
 * `sourceMultiplicity` is written at the source end: it bounds how many source
 * objects each target object links to (and vice versa).
 */
export const pairObjects = (
  sourceCount: number,
  targetCount: number,
  sourceMultiplicity: string | undefined,
  targetMultiplicity: string | undefined,
  options: { self: boolean; shift: number }
): Array<[number, number]> => {
  const { self, shift } = options;
  const perSource = parseMultiplicity(targetMultiplicity);
  const perTarget = parseMultiplicity(sourceMultiplicity);
  const outgoing = new Array<number>(sourceCount).fill(0);
  const incoming = new Array<number>(targetCount).fill(0);
  const linked = new Set<string>();
  const pairs: Array<[number, number]> = [];
  const canLink = (i: number, j: number) =>
    !(self && i === j) && !linked.has(`${i}:${j}`) && outgoing[i] < perSource.upper && incoming[j] < perTarget.upper;
  const add = (i: number, j: number) => {
    pairs.push([i, j]);
    linked.add(`${i}:${j}`);
    outgoing[i]++;
    incoming[j]++;
  };
  if (sourceCount === 0 || targetCount === 0) return pairs;

  if (self) {
    const i = shift % sourceCount;
    const j = (i + 1) % sourceCount;
    if (canLink(i, j)) add(i, j);
  } else {
    for (let i = 0; i < Math.min(sourceCount, targetCount); i++) {
      const j = (i + shift) % targetCount;
      if (canLink(i, j)) add(i, j);
    }
  }
  for (let i = 0; i < sourceCount; i++) {
    for (let k = 0; k < targetCount && outgoing[i] < perSource.lower; k++) {
      const j = (i + shift + k) % targetCount;
      if (canLink(i, j)) add(i, j);
    }
  }
  for (let j = 0; j < targetCount; j++) {
    for (let k = 0; k < sourceCount && incoming[j] < perTarget.lower; k++) {
      const i = (j + k) % sourceCount;
      if (canLink(i, j)) add(i, j);
    }
  }
  return pairs;
};

/**
 * Multiplicities of an association, read in a fixed class order. Parallel
 * associations with the same multiplicities (mandante / visitante: both * to 1)
 * are the same role played twice, and rotate onto different objects; with
 * different multiplicities (joga 1 to *, capitao 0..1 to 1) the second one
 * usually refines the first, and keeps the same pair (the captain plays for
 * the team), as in the user's Astah examples.
 */
const multiplicitySignature = (edge: DiagramEdge): string => {
  const norm = (text?: string) => {
    const m = parseMultiplicity(text);
    return `${m.lower}..${m.upper}`;
  };
  const forward = edge.sourceNodeId <= edge.targetNodeId;
  const [first, second] = forward
    ? [edge.sourceMultiplicity, edge.targetMultiplicity]
    : [edge.targetMultiplicity, edge.sourceMultiplicity];
  return `${norm(first)}|${norm(second)}`;
};

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

interface Placed {
  object: UMLObject;
  width: number;
  height: number;
}

const overlapsWithGap = (a: Placed, b: Placed, gap: number) =>
  a.object.x < b.object.x + b.width + gap &&
  b.object.x < a.object.x + a.width + gap &&
  a.object.y < b.object.y + b.height + gap &&
  b.object.y < a.object.y + a.height + gap;

/** Pushes `item` down until it no longer touches any of `placed`. */
const pushDownClear = (item: Placed, placed: Placed[]) => {
  for (let guard = 0; guard < 1000; guard++) {
    const hit = placed.find(p => p !== item && overlapsWithGap(p, item, OBJECT_GAP));
    if (!hit) return;
    item.object.y = hit.object.y + hit.height + OBJECT_GAP;
  }
};

/** Top to bottom, every box moves down past the boxes it touches. */
const resolveOverlaps = (items: Placed[]) => {
  const placed: Placed[] = [];
  for (const item of [...items].sort((a, b) => a.object.y - b.object.y || a.object.x - b.object.x)) {
    pushDownClear(item, placed);
    placed.push(item);
  }
};

/**
 * Object k of every class goes into copy k of the class layout (each class's
 * objects where the class is). With links pairing object k with object k, a
 * copy's links are a translated copy of the class diagram's lines, so they
 * cross no more than the class diagram does. Copies are stacked along the
 * shorter side of the layout to keep the canvas roughly square.
 */
const layoutGeneratedObjects = (model: ClassModel, byClass: Map<string, UMLObject[]>) => {
  const boxes = new Map<string, Placed>();
  byClass.forEach(list => list.forEach(object => boxes.set(object.id, describeObject(model, object))));

  const firstCopy: Placed[] = [];
  for (const cls of model.classes) {
    const first = byClass.get(cls.id)?.[0];
    if (!first) continue;
    first.x = cls.x;
    first.y = cls.y;
    firstCopy.push(boxes.get(first.id)!);
  }
  resolveOverlaps(firstCopy);
  if (!firstCopy.length) return;

  const left = Math.min(...firstCopy.map(p => p.object.x));
  const top = Math.min(...firstCopy.map(p => p.object.y));
  const width = Math.max(...firstCopy.map(p => p.object.x + p.width)) - left;
  const height = Math.max(...firstCopy.map(p => p.object.y + p.height)) - top;
  const step = width >= height ? { x: 0, y: height + COPY_GAP } : { x: width + COPY_GAP, y: 0 };

  byClass.forEach(list => {
    const anchor = list[0];
    list.forEach((object, k) => {
      if (k === 0) return;
      object.x = anchor.x + step.x * k;
      object.y = anchor.y + step.y * k;
    });
  });
  // Boxes of a later copy may be a bit larger (longer numbers): settle any contact.
  resolveOverlaps([...boxes.values()]);

  const all = [...boxes.values()];
  const dx = LAYOUT_MARGIN - Math.min(...all.map(p => p.object.x));
  const dy = LAYOUT_MARGIN - Math.min(...all.map(p => p.object.y));
  all.forEach(p => {
    p.object.x = Math.round(p.object.x + dx);
    p.object.y = Math.round(p.object.y + dy);
  });
};

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

/**
 * Object diagram with `perClass` objects of every class, linked according to
 * the associations:
 * - an association end reaches the objects of its class and of its subclasses
 *   (a Cliente is also a Pessoa), the class's own objects first;
 * - an association class gets one object per link of its association (none
 *   left over without ends), linked to both ends.
 * When 2 objects per class cannot satisfy a multiplicity (e.g. '3..*'), the
 * result shows it through `findMultiplicityIssues`.
 */
export const generateObjectDiagram = (diagram: DiagramData | undefined, perClass = OBJECTS_PER_CLASS): ObjectDiagramData => {
  const model = buildClassModel(diagram);
  const prefixes = computeObjectPrefixes(model.classes);
  const linkable = model.edges.filter(
    e => LINKABLE_TYPES.has(e.type) && model.classById.has(e.sourceNodeId) && model.classById.has(e.targetNodeId)
  );
  const lineages = new Map(model.classes.map(c => [c.id, getLineage(model, c.id)] as const));
  const membersOf = (classId: string) => [
    classId,
    ...model.classes.filter(c => c.id !== classId && lineages.get(c.id)!.includes(classId)).map(c => c.id)
  ];

  // Rotation of each association, fixed up front so counting and linking pair alike.
  const shifts = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const edge of linkable) {
    const key = `${pairKey(edge.sourceNodeId, edge.targetNodeId)}|${multiplicitySignature(edge)}`;
    const shift = seen.get(key) || 0;
    seen.set(key, shift + 1);
    shifts.set(edge.id, shift);
  }
  const pairsFor = (edge: DiagramEdge, sourceCount: number, targetCount: number) =>
    pairObjects(sourceCount, targetCount, edge.sourceMultiplicity, edge.targetMultiplicity, {
      self: edge.sourceNodeId === edge.targetNodeId,
      shift: shifts.get(edge.id) || 0
    });

  // How many objects each class gets. An association class has one per link of
  // its association, and that association may itself end at another association
  // class (ItemDeLocacao hangs from JogoPlataforma — Locacao), so settle the counts.
  const associationClassIds = new Set([...model.associationClassOf.values()].map(k => k.targetNodeId));
  const counts = new Map(model.classes.map(c => [c.id, associationClassIds.has(c.id) ? 0 : perClass] as const));
  const reachable = (classId: string) => membersOf(classId).reduce((sum, id) => sum + (counts.get(id) || 0), 0);
  for (let round = 0; round < 10; round++) {
    const next = new Map<string, number>();
    for (const edge of linkable) {
      const connector = model.associationClassOf.get(edge.id);
      if (!connector) continue;
      const n = pairsFor(edge, reachable(edge.sourceNodeId), reachable(edge.targetNodeId)).length;
      next.set(connector.targetNodeId, (next.get(connector.targetNodeId) || 0) + n);
    }
    let changed = false;
    associationClassIds.forEach(id => {
      if ((next.get(id) || 0) !== counts.get(id)) {
        counts.set(id, next.get(id) || 0);
        changed = true;
      }
    });
    if (!changed) break;
  }

  const objects: UMLObject[] = [];
  const byClass = new Map<string, UMLObject[]>();
  const newObject = (cls: DiagramNode): UMLObject => {
    const list = byClass.get(cls.id) || [];
    const number = list.length + 1;
    const object: UMLObject = {
      id: `obj-${cls.id}-${number}`,
      classId: cls.id,
      name: `${prefixes.get(cls.id)}${number}`,
      x: 0,
      y: 0
    };
    const slotValues = initialSlotValues(model, cls.id, number);
    if (slotValues) object.slotValues = slotValues;
    list.push(object);
    byClass.set(cls.id, list);
    objects.push(object);
    return object;
  };
  model.classes.forEach(cls => {
    for (let k = 0; k < (counts.get(cls.id) || 0); k++) newObject(cls);
  });
  const reachableObjects = (classId: string) => membersOf(classId).flatMap(id => byClass.get(id) || []);

  const links: ObjectLink[] = [];
  const addLink = (source: UMLObject, target: UMLObject, classEdgeId: string) =>
    links.push({ id: `olink-${links.length + 1}`, sourceObjectId: source.id, targetObjectId: target.id, classEdgeId });
  // Objects of each association class already standing for a link.
  const reifiedSoFar = new Map<string, number>();

  for (const edge of linkable) {
    const sources = reachableObjects(edge.sourceNodeId);
    const targets = reachableObjects(edge.targetNodeId);
    const pairs = pairsFor(edge, sources.length, targets.length);
    const connector = model.associationClassOf.get(edge.id);
    const associationClass = connector ? model.classById.get(connector.targetNodeId) : undefined;
    for (const [i, j] of pairs) {
      if (connector && associationClass) {
        const used = reifiedSoFar.get(associationClass.id) || 0;
        reifiedSoFar.set(associationClass.id, used + 1);
        // Counted above; the fallback only covers counts that did not settle.
        const reified = byClass.get(associationClass.id)?.[used] ?? newObject(associationClass);
        addLink(sources[i], reified, connector.id);
        addLink(targets[j], reified, connector.id);
      } else {
        addLink(sources[i], targets[j], edge.id);
      }
    }
  }

  layoutGeneratedObjects(model, byClass);
  return { objects, links };
};

/** Adds an object of the class next to the others of the same class, on a free spot. */
export const addObjectToDiagram = (
  model: ClassModel,
  data: ObjectDiagramData,
  classId: string,
  id: string
): ObjectDiagramData => {
  const placed: Placed[] = data.objects.map(object => ({ ...describeObject(model, object), object: { ...object } }));
  const sameClass = placed.filter(p => p.object.classId === classId);
  const last = sameClass[sameClass.length - 1];
  const cls = model.classById.get(classId);
  const object: UMLObject = {
    id,
    classId,
    name: nextObjectName(model, data.objects, classId),
    x: last ? last.object.x + last.width + 50 : Math.max(LAYOUT_MARGIN, cls?.x ?? LAYOUT_MARGIN),
    y: last ? last.object.y : Math.max(LAYOUT_MARGIN, cls?.y ?? LAYOUT_MARGIN)
  };
  const number = Number(/(\d+)$/.exec(object.name)?.[1] ?? 0);
  const slotValues = number ? initialSlotValues(model, classId, number) : undefined;
  if (slotValues) object.slotValues = slotValues;
  // The box keeps a reference to `object`, so pushing the box moves the object.
  pushDownClear(describeObject(model, object), placed);
  return { ...data, objects: [...data.objects, object] };
};

// ---------------------------------------------------------------------------
// Links between existing objects
// ---------------------------------------------------------------------------

export interface LinkOption {
  classEdgeId: string;
  /** True when the link must run from the second object to the first, matching the relationship's direction. */
  reversed: boolean;
  description: string;
}

/** What the relationship is, for the properties panel: 'Partida [*] — [1] Time: partidasComoMandante / mandante'. */
export const describeClassEdge = (model: ClassModel, classEdgeId: string | undefined): string => {
  const edge = classEdgeId ? model.edgeById.get(classEdgeId) : undefined;
  if (!edge) return 'Associação inexistente no diagrama de classes';
  if (edge.type === 'association_class_connector') {
    const main = model.connectorMain.get(edge.id);
    const ends = main ? ` (${className(model, main.sourceNodeId)} — ${className(model, main.targetNodeId)})` : '';
    return `Classe associativa ${className(model, edge.targetNodeId)}${ends}`;
  }
  const srcMult = edge.sourceMultiplicity?.trim() ? ` [${edge.sourceMultiplicity.trim()}]` : '';
  const tgtMult = edge.targetMultiplicity?.trim() ? `[${edge.targetMultiplicity.trim()}] ` : '';
  const roles = [edge.sourceRole?.trim(), edge.targetRole?.trim()];
  const name = edge.label?.trim();
  const detail = name ? name : roles.some(Boolean) ? roles.map(r => r || '—').join(' / ') : '';
  return `${className(model, edge.sourceNodeId)}${srcMult} — ${tgtMult}${className(model, edge.targetNodeId)}${detail ? `: ${detail}` : ''}`;
};

/**
 * Class-diagram relationships a link between an object of class A and one of
 * class B may instantiate: associations between A and B (or their
 * superclasses), and, when one of them is an association class, its connector
 * to the other end. Links are stored in the relationship's direction; for an
 * association class, from the end object to the association-class object.
 */
export const getLinkOptions = (model: ClassModel, classIdA: string, classIdB: string): LinkOption[] => {
  const lineageA = getLineage(model, classIdA);
  const lineageB = getLineage(model, classIdB);
  const options: LinkOption[] = [];
  for (const edge of model.edges) {
    if (LINKABLE_TYPES.has(edge.type)) {
      if (lineageA.includes(edge.sourceNodeId) && lineageB.includes(edge.targetNodeId)) {
        options.push({ classEdgeId: edge.id, reversed: false, description: describeClassEdge(model, edge.id) });
      } else if (lineageA.includes(edge.targetNodeId) && lineageB.includes(edge.sourceNodeId)) {
        options.push({ classEdgeId: edge.id, reversed: true, description: describeClassEdge(model, edge.id) });
      }
      continue;
    }
    const main = model.connectorMain.get(edge.id);
    if (!main) continue;
    const ends = [main.sourceNodeId, main.targetNodeId];
    const touches = (lineage: string[]) => ends.some(end => lineage.includes(end));
    if (lineageB.includes(edge.targetNodeId) && touches(lineageA)) {
      options.push({ classEdgeId: edge.id, reversed: false, description: describeClassEdge(model, edge.id) });
    } else if (lineageA.includes(edge.targetNodeId) && touches(lineageB)) {
      options.push({ classEdgeId: edge.id, reversed: true, description: describeClassEdge(model, edge.id) });
    }
  }
  return options;
};

/** The links of a relationship whose direction was reversed in the class diagram: they are stored in its direction. */
export const reverseLinksOf = (data: ObjectDiagramData, classEdgeId: string): ObjectDiagramData =>
  data.links.some(link => link.classEdgeId === classEdgeId)
    ? {
        ...data,
        links: data.links.map(link =>
          link.classEdgeId === classEdgeId ? { ...link, sourceObjectId: link.targetObjectId, targetObjectId: link.sourceObjectId } : link
        )
      }
    : data;

export interface LinkLabel {
  text: string;
  /** A link name sits in the middle; a role sits next to the object that plays it (as in Astah). */
  at: 'middle' | 'source' | 'target';
}

/**
 * Label a link shows when the user hasn't named it: the association name, or,
 * when the same classes have several associations (or it is a
 * self-association), the role that tells them apart: the role at the
 * single-valued end ('mandante' rather than 'partidasComoMandante'), else the
 * target's role. Links are stored in the association's direction, so the
 * role's end of the association is the same end of the link.
 */
const autoLinkLabel = (model: ClassModel, link: ObjectLink): LinkLabel | null => {
  const edge = link.classEdgeId ? model.edgeById.get(link.classEdgeId) : undefined;
  if (!edge || !LINKABLE_TYPES.has(edge.type)) return null;
  const name = edge.label?.trim();
  if (name) return { text: name, at: 'middle' };
  const self = edge.sourceNodeId === edge.targetNodeId;
  if (!self && (model.associationsPerPair.get(pairKey(edge.sourceNodeId, edge.targetNodeId)) || 0) < 2) return null;
  const sourceRole = edge.sourceRole?.trim() || '';
  const targetRole = edge.targetRole?.trim() || '';
  const sourceSingle = parseMultiplicity(edge.sourceMultiplicity).upper === 1;
  const targetSingle = parseMultiplicity(edge.targetMultiplicity).upper === 1;
  const useSource = !targetRole || (!self && !!sourceRole && sourceSingle && !targetSingle);
  if (useSource) return sourceRole ? { text: sourceRole, at: 'source' } : null;
  return { text: targetRole, at: 'target' };
};

/** Text of the automatic label ('' when there is none). */
export const getAutoLinkLabel = (model: ClassModel, link: ObjectLink): string => autoLinkLabel(model, link)?.text ?? '';

/** What a link shows: the name the user typed (in the middle; '' hides it), else the automatic label. */
export const getLinkLabel = (model: ClassModel, link: ObjectLink): LinkLabel | null => {
  if (link.label === undefined) return autoLinkLabel(model, link);
  const text = link.label.trim();
  return text ? { text, at: 'middle' } : null;
};

/** True when the link still matches a relationship between its objects' classes. */
export const isLinkValid = (model: ClassModel, link: ObjectLink, objectById: Map<string, UMLObject>): boolean => {
  const source = objectById.get(link.sourceObjectId);
  const target = objectById.get(link.targetObjectId);
  if (!source || !target || !link.classEdgeId) return false;
  return getLinkOptions(model, source.classId, target.classId).some(o => o.classEdgeId === link.classEdgeId);
};

export interface MultiplicityIssue {
  objectId: string;
  message: string;
}

/**
 * Objects whose links break a multiplicity of the class diagram, and
 * association-class objects not linked to one object at each end of their
 * association. Subclass objects count for their superclasses' associations.
 */
export const findMultiplicityIssues = (model: ClassModel, data: ObjectDiagramData): MultiplicityIssue[] => {
  const issues: MultiplicityIssue[] = [];
  const objectById = new Map(data.objects.map(o => [o.id, o] as const));
  const lineages = new Map<string, string[]>();
  const isA = (object: UMLObject, classId: string) => {
    if (!lineages.has(object.classId)) lineages.set(object.classId, getLineage(model, object.classId));
    return lineages.get(object.classId)!.includes(classId);
  };
  const title = (o: UMLObject) => getObjectTitle(o.name, className(model, o.classId));
  const reifiedWithEnds = new Set<string>();

  for (const edge of model.edges) {
    if (!LINKABLE_TYPES.has(edge.type) || !model.classById.has(edge.sourceNodeId) || !model.classById.has(edge.targetNodeId)) continue;
    // Instances of the association, as [source object id, target object id].
    const instances: Array<[string, string]> = data.links
      .filter(l => l.classEdgeId === edge.id)
      .map(l => [l.sourceObjectId, l.targetObjectId]);

    const connector = model.associationClassOf.get(edge.id);
    if (connector) {
      const endsOf = new Map<string, string[]>();
      data.links
        .filter(l => l.classEdgeId === connector.id)
        .forEach(l => endsOf.set(l.targetObjectId, [...(endsOf.get(l.targetObjectId) || []), l.sourceObjectId]));
      endsOf.forEach((endIds, reifiedId) => {
        const reified = objectById.get(reifiedId);
        if (!reified) return;
        reifiedWithEnds.add(reifiedId);
        const ends = endIds.map(id => objectById.get(id)).filter((o): o is UMLObject => !!o);
        const source = ends.find(o => isA(o, edge.sourceNodeId));
        const target = ends.find(o => o !== source && isA(o, edge.targetNodeId));
        if (ends.length === 2 && source && target) instances.push([source.id, target.id]);
        else
          issues.push({
            objectId: reifiedId,
            message: `${title(reified)}: deve estar ligado a um ${className(model, edge.sourceNodeId)} e a um ${className(model, edge.targetNodeId)}`
          });
      });
    }

    const check = (endClassId: string, otherClassId: string, multiplicity: string | undefined, role: string | undefined, side: 0 | 1) => {
      const bounds = parseMultiplicity(multiplicity);
      if (bounds.lower === 0 && bounds.upper === Infinity) return;
      for (const o of data.objects) {
        if (!isA(o, endClassId)) continue;
        const n = instances.filter(instance => instance[side] === o.id).length;
        if (n >= bounds.lower && n <= bounds.upper) continue;
        issues.push({
          objectId: o.id,
          message: `${title(o)}: ${n} ${n === 1 ? 'ligação' : 'ligações'} com ${className(model, otherClassId)}${role ? ` (${role})` : ''}; esperado ${(multiplicity || '').trim()}`
        });
      }
    };
    check(edge.sourceNodeId, edge.targetNodeId, edge.targetMultiplicity, edge.targetRole?.trim(), 0);
    check(edge.targetNodeId, edge.sourceNodeId, edge.sourceMultiplicity, edge.sourceRole?.trim(), 1);
  }

  const associationClassIds = new Set([...model.associationClassOf.values()].map(k => k.targetNodeId));
  for (const o of data.objects) {
    if (associationClassIds.has(o.classId) && !reifiedWithEnds.has(o.id)) {
      issues.push({ objectId: o.id, message: `${title(o)}: objeto de classe associativa sem ligação com as pontas da associação` });
    }
  }
  return issues;
};

// ---------------------------------------------------------------------------
// Drawing (screen and PNG export)
// ---------------------------------------------------------------------------

export interface ObjectDiagramLayout {
  boxes: Map<string, ObjectBox>;
  /** Keyed by link id; links whose objects are missing are absent. */
  geometries: Map<string, ClassEdgeGeometry>;
  /** Placed label of each link that shows one. */
  labels: Map<string, { text: string; placement: LabelPlacement }>;
  validLinks: Set<string>;
  /** Everything drawn (empty diagram: null). */
  bounds: Rect | null;
}

/**
 * Boxes and link geometry. Links reuse the class-diagram geometry: several
 * links between the same two objects get parallel lanes, and link names are
 * placed clear of the boxes.
 */
export const computeObjectDiagramLayout = (model: ClassModel, data: ObjectDiagramData): ObjectDiagramLayout => {
  const boxes = new Map(data.objects.map(object => [object.id, describeObject(model, object)] as const));
  const objectById = new Map(data.objects.map(o => [o.id, o] as const));
  const linkLabels = new Map(data.links.map(link => [link.id, getLinkLabel(model, link)] as const));
  const validLinks = new Set(data.links.filter(link => isLinkValid(model, link, objectById)).map(link => link.id));

  const nodes: DiagramNode[] = data.objects.map(o => {
    const box = boxes.get(o.id)!;
    return { id: o.id, type: 'uml_class', x: o.x, y: o.y, width: box.width, height: box.height, label: box.title };
  });
  // Roles go through the role placement of the class diagram (next to their end, clear of boxes).
  const edges: DiagramEdge[] = data.links.map(link => {
    const label = linkLabels.get(link.id);
    return {
      id: link.id,
      sourceNodeId: link.sourceObjectId,
      targetNodeId: link.targetObjectId,
      type: 'association',
      label: label?.at === 'middle' ? label.text : undefined,
      sourceRole: label?.at === 'source' ? label.text : undefined,
      targetRole: label?.at === 'target' ? label.text : undefined,
      sourceRoleVisibility: '',
      targetRoleVisibility: ''
    };
  });
  const geometries = computeClassEdgeGeometries(nodes, edges);
  const labels = new Map<string, { text: string; placement: LabelPlacement }>();
  data.links.forEach(link => {
    const label = linkLabels.get(link.id);
    const geometry = geometries.get(link.id);
    if (!label || !geometry) return;
    const placement = label.at === 'middle' ? geometry.name : label.at === 'source' ? geometry.sourceRole : geometry.targetRole;
    if (placement) labels.set(link.id, { text: label.text, placement });
  });

  const rects: Rect[] = nodes.map(n => ({ left: n.x, top: n.y, right: n.x + n.width, bottom: n.y + n.height }));
  edges.forEach(edge => {
    const geometry = geometries.get(edge.id);
    if (geometry) rects.push(getEdgeBounds(geometry, edge));
  });
  const bounds = rects.length
    ? {
        left: Math.min(...rects.map(r => r.left)),
        top: Math.min(...rects.map(r => r.top)),
        right: Math.max(...rects.map(r => r.right)),
        bottom: Math.max(...rects.map(r => r.bottom))
      }
    : null;
  return { boxes, geometries, labels, validLinks, bounds };
};
