/**
 * What the four Mermaid diagrams share: names that Mermaid accepts, texts it does not misread, and the link between what
 * is drawn and what is in the project. The drawing marks every box with its key and every line with 'A>B' (the second
 * line between the same two boxes is 'A>B#2'), and that is how a click finds the element.
 */

export interface MermaidDrawing {
  /** What the student copies, and what the text panel opens with. */
  text: string;
  /** Lines only the drawing takes: the colours. */
  style: string[];
  /** Key in the text -> id in the project. */
  nodeIds: Record<string, string>;
  /** 'A>B#2' -> id in the project. */
  linkIds: Record<string, string>;
}

/** 'replace': the diagram becomes the text. 'add': nothing leaves the diagram. */
export type ApplyMode = 'replace' | 'add';

export interface TextReading<T> {
  parsed: T;
  /** Lines nobody understood, as typed. */
  ignored: string[];
  /** Why the text cannot be used at all. */
  problem?: string;
}

const CODES: Record<string, string> = { '#': '35', ';': '59', '"': 'quot', '<': 'lt', '>': 'gt', '&': 'amp', '`': '96', '\\': '92' };
const CHARACTERS: Record<string, string> = { quot: '"', lt: '<', gt: '>', amp: '&', nbsp: ' ' };

/** For a text between quotes. */
export const escapeText = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[#;"<>&`\\]/g, character => `#${CODES[character]};`)
    .replace(/%(?=%)|(?<=%)%/g, '#37;');

/** For a text without quotes, after the colon of a line. */
export const escapeLabel = (text: string): string => escapeText(text).replace(/[:{}]/g, character => `#${character.charCodeAt(0)};`);

export const unescapeText = (text: string): string =>
  text
    .replace(/[#&]#?(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/[#&](quot|lt|gt|amp|nbsp);/g, (_, name: string) => CHARACTERS[name])
    .replace(/\*\*|<\/?[bi]>|<\/?(?:strong|em)>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The lines of a label, that Mermaid breaks at <br/>. */
export const linesOfLabel = (label: string): string[] =>
  label
    .split(/<br\s*\/?>|\\n|\n/i)
    .map(unescapeText)
    .filter(Boolean);

const withoutAccents = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '');

/** Empréstimo, emprestimo and EMPRÉSTIMO are the same name: the ones who write the text are not always the same. */
export const nameKey = (name: string): string => withoutAccents(name).toLowerCase().replace(/[^a-z0-9]+/g, '');

const RESERVED = new Set(
  'accdescr acctitle actor as call class classdef classdiagram click cssclass default direction end external extend flowchart fork graph href include interface join linkstyle namespace note state statediagram style subgraph systemboundary title usecase'.split(' ')
);

/** Mermaid takes letters and digits in a key. "Pessoa física" becomes PessoaFisica, and the name goes in the label. */
export const toKey = (name: string): string => {
  const words = withoutAccents(name).split(/[^A-Za-z0-9_]+/).filter(Boolean);
  const key = words.length > 1 ? words.map(word => word[0].toUpperCase() + word.slice(1)).join('') : words[0] || 'Item';
  if (RESERVED.has(key.toLowerCase())) return `${key}_`;
  return /^\d/.test(key) ? `N${key}` : key;
};

/** One key for each item, and no two alike. */
export const keysFor = (items: { id: string; name: string }[]): Map<string, string> => {
  const taken = new Set<string>();
  return new Map(
    items.map(({ id, name }) => {
      const base = toKey(name);
      let key = base;
      for (let n = 2; taken.has(key.toLowerCase()); n++) key = `${base}_${n}`;
      taken.add(key.toLowerCase());
      return [id, key];
    })
  );
};

/** Names the lines as the drawing does. */
export const lineCounter = (): ((from: string, to: string) => string) => {
  const times = new Map<string, number>();
  return (from, to) => {
    const pair = `${from}>${to}`;
    const time = (times.get(pair) || 0) + 1;
    times.set(pair, time);
    return time === 1 ? pair : `${pair}#${time}`;
  };
};

/** 'e:A>B#2' and 'rel:A->B', as the drawing writes them, become 'A>B#2' and 'A>B'. */
export const lineKeyOf = (mark: string): string => mark.replace(/^\w+:/, '').replace('->', '>');

/** Colours, clicks and titles: they say nothing about the diagram. Inside the braces of a class, they are names of members. */
export const isDirective = (line: string): boolean => /^(?:style|classDef|cssClass|linkStyle|click|link|callback|direction|title|accTitle|accDescr)\b/.test(line);

/** The lines of a text: no fence of a chat answer, no configuration, no comments. */
export const linesOf = (text: string): string[] => {
  const fenced = /```(?:mermaid)?[^\n]*\n([\s\S]*?)```/.exec(text);
  return (fenced ? fenced[1] : text)
    .replace(/^\s*---\s*\n[\s\S]*?\n\s*---\s*(?=\n)/, '')
    .split(/\r?\n/)
    // The semicolon ends the line, unless it ends a character written as a code
    .map(line => line.replace(/%%.*$/, '').trim().replace(/(?<![#&]\w+);$/, '').trim())
    .filter(line => line && !line.startsWith('```'));
};

export const statementsOf = (text: string): string[] => linesOf(text).filter(line => !isDirective(line));

export interface NamedItem {
  id: string;
  name: string;
}

export interface TextChanges {
  added: string[];
  removed: string[];
  addedLines: number;
  removedLines: number;
  /** Lines that stay, and say something else. */
  changedLines: number;
  /** What else the student has to know, already in a sentence. */
  note?: string;
}

const isSameLine = (one: object, other: object): boolean => {
  const [a, b] = [one, other] as Record<string, unknown>[];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]));
};

/** What the text would do to the diagram, in the words the student reads before applying it. */
export const changesBetween = (before: { nodes: NamedItem[]; lines: { id: string }[] }, after: { nodes: NamedItem[]; lines: { id: string }[] }): TextChanges => {
  const missingIn = <T extends { id: string }>(items: T[], others: { id: string }[]): T[] => {
    const known = new Set(others.map(({ id }) => id));
    return items.filter(({ id }) => !known.has(id));
  };
  const linesBefore = new Map(before.lines.map(line => [line.id, line]));
  return {
    added: missingIn(after.nodes, before.nodes).map(({ name }) => name),
    removed: missingIn(before.nodes, after.nodes).map(({ name }) => name),
    addedLines: missingIn(after.lines, before.lines).length,
    removedLines: missingIn(before.lines, after.lines).length,
    changedLines: after.lines.filter(line => linesBefore.has(line.id) && !isSameLine(linesBefore.get(line.id)!, line)).length
  };
};

/**
 * Pairs what the text brings with what the diagram has, so that a class pasted again keeps its context, its links and its
 * place. Each element of the diagram is used once.
 */
export const matchBy = <A, B>(incoming: A[], current: B[], ...tests: ((a: A, b: B) => boolean)[]): Map<A, B> => {
  const matches = new Map<A, B>();
  const free = new Set(current);
  tests.forEach(test =>
    incoming.forEach(item => {
      if (matches.has(item)) return;
      for (const candidate of free) {
        if (!test(item, candidate)) continue;
        matches.set(item, candidate);
        free.delete(candidate);
        return;
      }
    })
  );
  return matches;
};
