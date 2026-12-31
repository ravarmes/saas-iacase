import { linesOfLabel, statementsOf } from './mermaidText.ts';

/**
 * Reads a Mermaid flowchart. The context map is written as one, and it is also how most assistants draw use cases.
 * Only what those two need: boxes with their shape, groups, and lines with their label.
 */

export type FlowShape = 'box' | 'round' | 'oval' | 'circle' | 'other';

export interface FlowNode {
  key: string;
  /** Empty while the text only mentions the key. */
  lines: string[];
  shape?: FlowShape;
  group?: string;
  className?: string;
}

export interface FlowLine {
  from: string;
  to: string;
  lines: string[];
  isDashed: boolean;
}

export interface Flowchart {
  nodes: FlowNode[];
  links: FlowLine[];
  /** Key -> title of each subgraph. */
  groups: Map<string, string>;
  ignored: string[];
}

export const isFlowchart = (text: string): boolean => /^(?:graph|flowchart)\b/.test(statementsOf(text)[0] || '');

/** The longest opening comes first: '([' is not a round box with a bracket inside. */
const SHAPES: [open: string, close: string, shape: FlowShape][] = [
  ['(((', ')))', 'circle'],
  ['((', '))', 'circle'],
  ['([', '])', 'oval'],
  ['[(', ')]', 'other'],
  ['[[', ']]', 'box'],
  ['[/', '/]', 'other'],
  ['[\\', '\\]', 'other'],
  ['{{', '}}', 'other'],
  ['(', ')', 'round'],
  ['[', ']', 'box'],
  ['{', '}', 'other'],
  ['>', ']', 'other']
];

const KEY = /^[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/u;
/** A whole line, with the label between bars or none. */
const LINE = /^(?:[\w-]+@)?[<xo]?(-{2,}[>xo]|-{3,}|={2,}[>xo]|={3,}|-\.+->|-\.+-)(?:\s*\|\s*(?:"([^"]*)"|([^|]*))\s*\|)?/;
/** A line with the label in the middle: A -- faz --> B */
const LINE_AROUND_TEXT = /^[<xo]?(--|==|-\.)\s*(?:"([^"]*)"|([^"|]+?))\s*(-{2,}>|-{3,}|={2,}>|={3,}|\.+->|\.+-)/;

export const readFlowchart = (text: string): Flowchart => {
  const nodes = new Map<string, FlowNode>();
  const links: FlowLine[] = [];
  const groups = new Map<string, string>();
  const ignored: string[] = [];
  const open: string[] = [];

  /** Reads one box at the start of the text, and gives back what comes after it. */
  const readNode = (source: string): { key: string; rest: string } | null => {
    const key = KEY.exec(source)?.[0];
    if (!key) return null;
    let rest = source.slice(key.length);
    const node: FlowNode = nodes.get(key) ?? { key, lines: [] };
    if (!nodes.has(key)) nodes.set(key, node);
    if (open.length > 0) node.group ??= open[open.length - 1];

    const metadata = /^@\{([^}]*)\}/.exec(rest);
    const shape = SHAPES.find(([opening]) => rest.startsWith(opening));
    if (metadata) {
      const label = /label:\s*"([^"]*)"/.exec(metadata[1]);
      if (label) node.lines = linesOfLabel(label[1]);
      node.shape = /shape:\s*"?(?:stadium|pill|terminal)/.test(metadata[1]) ? 'oval' : /shape:\s*"?circ/.test(metadata[1]) ? 'circle' : 'box';
      rest = rest.slice(metadata[0].length);
    } else if (shape) {
      const [opening, closing, name] = shape;
      const inside = rest.slice(opening.length);
      const quoted = /^\s*"([^"]*)"\s*/.exec(inside);
      const end = quoted ? quoted[0].length : inside.indexOf(closing);
      if (end < 0 || !inside.startsWith(closing, end)) return null;
      node.lines = linesOfLabel(quoted ? quoted[1] : inside.slice(0, end));
      node.shape = name;
      rest = inside.slice(end + closing.length);
    }
    const className = /^:::([\w-]+)/.exec(rest);
    if (className) {
      node.className = className[1];
      rest = rest.slice(className[0].length);
    }
    return { key, rest: rest.trimStart() };
  };

  /** "A & B" */
  const readNodes = (source: string): { keys: string[]; rest: string } | null => {
    const keys: string[] = [];
    let rest = source;
    do {
      const node = readNode(rest.replace(/^&\s*/, ''));
      if (!node) return null;
      keys.push(node.key);
      rest = node.rest;
    } while (rest.startsWith('&'));
    return { keys, rest };
  };

  const readStatement = (statement: string): boolean => {
    let from = readNodes(statement);
    if (!from) return false;
    while (from.rest) {
      const whole = LINE.exec(from.rest);
      const around = whole ? null : LINE_AROUND_TEXT.exec(from.rest);
      const match = whole ?? around;
      if (!match) return false;
      const to = readNodes(from.rest.slice(match[0].length).trimStart());
      if (!to) return false;
      const lines = linesOfLabel(match[2] ?? match[3] ?? '');
      const isDashed = match[1].startsWith('-.');
      from.keys.forEach(source => to.keys.forEach(target => links.push({ from: source, to: target, lines, isDashed })));
      from = to;
    }
    return true;
  };

  statementsOf(text).forEach(line => {
    if (/^(?:graph|flowchart)\b/.test(line) || /^class\s/.test(line)) return;
    const group = /^subgraph\s+(.*)$/.exec(line);
    if (group) {
      const titled = /^([\p{L}\p{N}_-]+)\s*\[\s*"?(.*?)"?\s*\]$/u.exec(group[1]);
      const key = titled ? titled[1] : group[1].replace(/^"|"$/g, '');
      groups.set(key, linesOfLabel(titled ? titled[2] : key).join(' '));
      open.push(key);
      return;
    }
    if (line === 'end') {
      open.pop();
      return;
    }
    if (!readStatement(line)) ignored.push(line);
  });
  // A line may go to a whole group: the group is not a box
  return { nodes: [...nodes.values()].filter(({ key }) => !groups.has(key)), links, groups, ignored };
};
