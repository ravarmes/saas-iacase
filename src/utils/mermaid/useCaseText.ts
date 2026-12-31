import type { DiagramData, DiagramEdge, DiagramEdgeType, DiagramNode } from '../../types/project';
import { newId } from '../domainModel.ts';
import { isFlowchart, readFlowchart } from './flowchart.ts';
import {
  escapeText,
  keysFor,
  lineCounter,
  matchBy,
  nameKey,
  statementsOf,
  unescapeText,
  type ApplyMode,
  type MermaidDrawing,
  type TextReading
} from './mermaidText.ts';

/** The use case diagram as Mermaid text, and back. Mermaid has a diagram of its own for it since version 12. */

export const boundariesOf = (diagram: DiagramData | undefined): DiagramNode[] => (diagram?.nodes || []).filter(node => node.type === 'system_boundary');

/** Diagrams from before `boundaryId` say it by the position: the use case is drawn over the frame. */
export const boundaryIdOf = (node: DiagramNode, boundaries: DiagramNode[]): string | undefined => {
  if (node.type !== 'usecase') return undefined;
  if (node.boundaryId !== undefined) return boundaries.some(({ id }) => id === node.boundaryId) ? node.boundaryId : undefined;
  const [x, y] = [node.x + node.width / 2, node.y + node.height / 2];
  return boundaries.find(frame => x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height)?.id;
};

/** Writes down who is in which frame. Without it, a new frame would take the use cases it is drawn over. */
export const pinBoundaries = (diagram: DiagramData): DiagramData => {
  const boundaries = boundariesOf(diagram);
  return { ...diagram, nodes: diagram.nodes.map(node => (node.type === 'usecase' && node.boundaryId === undefined ? { ...node, boundaryId: boundaryIdOf(node, boundaries) ?? '' } : node)) };
};

export const titleOfBoundary = (node: DiagramNode): string => node.systemTitle || node.label;

export const LABEL_OF_TYPE: Partial<Record<DiagramEdgeType, string>> = { include: '<<include>>', extend: '<<extend>>' };

export const drawingOfUseCases = (diagram: DiagramData | undefined): MermaidDrawing => {
  const boundaries = boundariesOf(diagram);
  const elements = (diagram?.nodes || []).filter(node => node.type === 'actor' || node.type === 'usecase');
  const keys = keysFor([...boundaries, ...elements].map(node => ({ id: node.id, name: node.type === 'system_boundary' ? titleOfBoundary(node) : node.label })));
  const element = (node: DiagramNode): string => `${keys.get(node.id)}("${escapeText(node.label) || '?'}")`;
  const lines = ['usecase', '  direction LR'];
  elements.filter(({ type }) => type === 'actor').forEach(node => lines.push(`  actor ${element(node)}`));
  const useCases = elements.filter(({ type }) => type === 'usecase');
  boundaries.forEach(boundary => {
    const inside = useCases.filter(node => boundaryIdOf(node, boundaries) === boundary.id);
    lines.push(`  systemBoundary ${keys.get(boundary.id)}["${escapeText(titleOfBoundary(boundary)) || '?'}"]`, ...inside.map(node => `    ${element(node)}`), '  end');
  });
  useCases.filter(node => !boundaryIdOf(node, boundaries)).forEach(node => lines.push(`  ${element(node)}`));

  const nextKey = lineCounter();
  const linkIds: Record<string, string> = {};
  (diagram?.edges || []).forEach(({ id, sourceNodeId, targetNodeId, type }) => {
    const [source, target] = [keys.get(sourceNodeId), keys.get(targetNodeId)];
    if (!source || !target) return;
    linkIds[nextKey(source, target)] = id;
    if (type === 'include' || type === 'extend') lines.push(`  ${source} ..> : ${type} ${target}`);
    else lines.push(`  ${source} ${type === 'generalization' ? '--|>' : '--'} ${target}`);
  });
  return { text: lines.join('\n'), style: [], nodeIds: Object.fromEntries([...keys].map(([id, key]) => [key, id])), linkIds };
};

/* ------------------------------------------------------------------ *
 * Reading
 * ------------------------------------------------------------------ */

export interface TextElement {
  key: string;
  label: string;
  type: 'actor' | 'usecase';
  /** The text mentions it and does not name it. */
  isKeyOnly?: boolean;
  /** Title of the frame around it. */
  boundary?: string;
}

export interface UseCaseText {
  boundaries: string[];
  elements: TextElement[];
  relations: { source: string; target: string; type: DiagramEdgeType }[];
}

const EMPTY: UseCaseText = { boundaries: [], elements: [], relations: [] };
const KEY = String.raw`[\p{L}\p{N}_-]*[\p{L}\p{N}_]`;
const ELEMENT = new RegExp(String.raw`^(actor\s+|usecase\s+)?(?:(${KEY})\s*(?:\(\s*"?([^"]*?)"?\s*\)|\["?([^"]*?)"?\])?|"([^"]+)"(?:\s+as\s+(${KEY}))?)$`, 'u');
const RELATION = new RegExp(String.raw`^(${KEY})\s*(--\|>|<\|--|\.+>|-\.+->|-->|<--|---?)\s*(?::?\s*(?:<<|«)?(include|extend)s?(?:>>|»)?\s+)?(${KEY})\s*(?::\s*(?:<<|«)?(\w+)?(?:>>|»)?)?$`, 'iu');

const typeOf = (label: string | undefined): DiagramEdgeType => {
  const name = nameKey(label || '');
  if (/^(?:include|includes|inclui)$/.test(name)) return 'include';
  return /^(?:extend|extends|estende)$/.test(name) ? 'extend' : 'association';
};

/** Assistants draw it as a flowchart: the frame is a subgraph, what is inside is a use case and who is outside is an actor. */
const fromFlowchart = (text: string): TextReading<UseCaseText> => {
  const { nodes, links, groups, ignored } = readFlowchart(text);
  const isFramed = nodes.some(({ group }) => group !== undefined);
  const isUseCase = ({ shape, group, key }: (typeof nodes)[number]): boolean => {
    if (isFramed) return group !== undefined && !/^ator|^actor/i.test(groups.get(group) || '');
    return shape === 'oval' || (shape !== 'circle' && /^(?:uc|cdu|caso)/i.test(key)) || (shape === 'round' && links.some(({ to }) => to === key));
  };
  const elements = nodes.map((node): TextElement => {
    const isInside = isUseCase(node);
    return { key: node.key, label: node.lines.join(' ') || node.key, type: isInside ? 'usecase' : 'actor', ...(isInside && node.group && { boundary: groups.get(node.group) }) };
  });
  const kinds = new Map(elements.map(({ key, type }) => [key, type]));
  return {
    parsed: {
      boundaries: [...new Set(elements.flatMap(({ boundary }) => boundary ?? []))],
      elements,
      relations: links
        .filter(({ from, to }) => kinds.has(from) && kinds.has(to))
        .map(({ from, to, lines }) => {
          const type = typeOf(lines.join(' '));
          return { source: from, target: to, type: type === 'association' && kinds.get(from) === 'actor' && kinds.get(to) === 'actor' ? 'generalization' : type };
        })
    },
    ignored
  };
};

export const readUseCaseText = (text: string): TextReading<UseCaseText> => {
  if (isFlowchart(text)) return fromFlowchart(text);
  const statements = statementsOf(text);
  if (!/^usecase(?:Diagram)?(?:-beta)?$/i.test(statements[0] || '')) {
    return { parsed: EMPTY, ignored: [], problem: 'O texto de um diagrama de casos de uso começa com usecase. Também serve um flowchart, com a fronteira num subgraph.' };
  }
  const elements = new Map<string, TextElement>();
  const boundaries: string[] = [];
  const relations: UseCaseText['relations'] = [];
  const ignored: string[] = [];
  let open: string | undefined;
  statements.slice(1).forEach(line => {
    const frame = /^systemBoundary\s+(?:([\p{L}\p{N}_-]+)\s*)?(?:\[?"([^"]*)"\]?)?$/iu.exec(line);
    if (frame) {
      open = unescapeText(frame[2] ?? frame[1] ?? '') || 'Sistema';
      if (!boundaries.includes(open)) boundaries.push(open);
      return;
    }
    if (line === 'end' || line === '}') {
      open = undefined;
      return;
    }
    const element = ELEMENT.exec(line);
    if (element) {
      const [, kind, id, round, square, quoted, alias] = element;
      const key = id ?? alias ?? nameKey(quoted);
      const label = unescapeText(round ?? square ?? quoted ?? '') || key;
      const type = kind?.trim().toLowerCase() === 'actor' ? 'actor' : 'usecase';
      elements.set(key, { key, label, type, ...(type === 'usecase' && open !== undefined && { boundary: open }) });
      return;
    }
    const relation = RELATION.exec(line);
    if (relation) {
      const [, left, arrow, before, right, after] = relation;
      const isTurned = arrow.startsWith('<');
      const [source, target] = isTurned ? [right, left] : [left, right];
      const type = arrow.includes('|') ? 'generalization' : typeOf(before ?? after);
      relations.push({ source, target, type });
      return;
    }
    ignored.push(line);
  });
  // A key used only in a line is a use case nobody declared
  relations.flatMap(({ source, target }) => [source, target]).forEach(key => {
    if (!elements.has(key)) elements.set(key, { key, label: key, type: 'usecase', isKeyOnly: true });
  });
  return { parsed: { boundaries, elements: [...elements.values()], relations }, ignored };
};

/** The diagram with what the text says. An element is recognised by its name, and keeps the use case it is linked to. */
export const applyUseCaseText = (original: DiagramData, text: UseCaseText, mode: ApplyMode): DiagramData => {
  const diagram = pinBoundaries(original);
  const current = diagram.nodes.filter(node => node.type === 'actor' || node.type === 'usecase');
  const keys = keysFor(diagram.nodes.map(node => ({ id: node.id, name: node.type === 'system_boundary' ? titleOfBoundary(node) : node.label })));
  const frames = boundariesOf(diagram);
  const size = { x: 0, y: 0, width: 140, height: 50 };

  const frameMatches = matchBy(text.boundaries, frames, (title, frame) => nameKey(title) === nameKey(titleOfBoundary(frame)));
  // One frame in the text and one in the diagram are the same one, renamed
  if (mode === 'replace' && text.boundaries.length === 1 && frames.length === 1) frameMatches.set(text.boundaries[0], frames[0]);
  const frameOf = new Map(
    text.boundaries.map((title): [string, DiagramNode] => [title, { ...(frameMatches.get(title) ?? { ...size, id: newId('node-sb'), type: 'system_boundary' }), label: title, systemTitle: title }])
  );

  const matches = matchBy(
    text.elements,
    current,
    (element, node) => element.type === node.type && element.label === node.label,
    (element, node) => element.type === node.type && (element.key === keys.get(node.id) || nameKey(element.label) === nameKey(node.label)),
    (element, node) => element.isKeyOnly === true && element.key === keys.get(node.id)
  );
  const idOf = new Map<string, string>();
  const elements = text.elements.map(element => {
    const known = matches.get(element);
    // A text that only adds, or only mentions the use case, does not take it out of its frame
    const isSilent = known && (element.isKeyOnly || (mode === 'add' && !element.boundary));
    const node: DiagramNode = {
      ...(known ?? { ...size, id: newId(element.type === 'actor' ? 'node-act' : 'node-uc'), type: element.type }),
      label: known && element.isKeyOnly ? known.label : element.label,
      ...(element.type === 'usecase' && !isSilent && { boundaryId: element.boundary ? frameOf.get(element.boundary)!.id : '' })
    };
    idOf.set(element.key, node.id);
    return node;
  });

  const wanted = text.relations.map(relation => ({ ...relation, source: idOf.get(relation.source)!, target: idOf.get(relation.target)! }));
  const isPair = (a: (typeof wanted)[number], b: DiagramEdge): boolean => a.source === b.sourceNodeId && a.target === b.targetNodeId;
  const lines = matchBy(wanted, diagram.edges, (a, b) => isPair(a, b) && a.type === b.type, isPair);
  const edges = wanted.map((relation): DiagramEdge => ({
    ...(lines.get(relation) ?? { id: newId('edge') }),
    sourceNodeId: relation.source,
    targetNodeId: relation.target,
    type: relation.type,
    label: LABEL_OF_TYPE[relation.type]
  }));

  const said = [...frameOf.values(), ...elements];
  const saidIds = new Set([...said, ...edges].map(({ id }) => id));
  if (mode === 'replace') return { ...diagram, nodes: said, edges };
  return { ...diagram, nodes: [...diagram.nodes.filter(({ id }) => !saidIds.has(id)), ...said], edges: [...diagram.edges.filter(({ id }) => !saidIds.has(id)), ...edges] };
};

export const itemsOfUseCases = (diagram: DiagramData) => ({
  nodes: diagram.nodes.map(node => ({ id: node.id, name: node.type === 'system_boundary' ? titleOfBoundary(node) : node.label })),
  lines: diagram.edges
});
