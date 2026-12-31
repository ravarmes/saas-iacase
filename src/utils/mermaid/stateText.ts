import type { EntityState, StateMachine, StateTransition } from '../../types/project';
import { citedRules } from '../businessRules.ts';
import { isFinalState, newId } from '../domainModel.ts';
import {
  escapeLabel,
  escapeText,
  keysFor,
  lineCounter,
  linesOfLabel,
  matchBy,
  nameKey,
  statementsOf,
  unescapeText,
  type ApplyMode,
  type MermaidDrawing,
  type TextReading
} from './mermaidText.ts';

/** The states of an entity as Mermaid text, and back: "evento", then "[condição]", then "(RN-01)". */

/** The dot the entity is born from. It is drawn, and is not one of the states. */
export const START_ID = 'start';

export const stateDrawing = (machine: StateMachine): MermaidDrawing => {
  const keys = keysFor(machine.states);
  const lines = ['stateDiagram-v2', '  direction LR'];
  machine.states.forEach(({ id, name }) => {
    const key = keys.get(id)!;
    lines.push(key === name ? `  ${key}` : `  state "${escapeText(name) || '?'}" as ${key}`);
  });
  const nextKey = lineCounter();
  const linkIds: Record<string, string> = {};
  machine.transitions.forEach(({ id, from, to, event, condition, rules }) => {
    const [source, target] = [from === undefined ? '[*]' : keys.get(from), keys.get(to)];
    if (!source || !target) return;
    linkIds[nextKey(from === undefined ? '[*]start' : source, target)] = id;
    const cited = citedRules(rules);
    const label = [escapeLabel(event || ''), condition?.trim() && `[${escapeLabel(condition)}]`, cited.length > 0 && `(${cited.join(', ')})`].filter(Boolean).join('<br/>');
    lines.push(`  ${source} --> ${target}${label ? ` : ${label}` : ''}`);
  });
  machine.states.filter(({ id }) => isFinalState(machine, id)).forEach(({ id }) => lines.push(`  ${keys.get(id)} --> [*]`));
  return {
    text: lines.join('\n'),
    style: [],
    nodeIds: { ...Object.fromEntries([...keys].map(([id, key]) => [key, id])), ...(machine.transitions.some(({ from }) => from === undefined) && { root_start: START_ID }) },
    linkIds
  };
};

export interface StateText {
  states: { key: string; name: string }[];
  /** Without `from`, the entity is born with the transition. */
  transitions: ({ from?: string; to: string } & Pick<StateTransition, 'event' | 'condition' | 'rules'>)[];
}

const readTransitionLabel = (label: string | undefined): Pick<StateTransition, 'event' | 'condition' | 'rules'> => {
  let text = linesOfLabel(label || '').join(' ');
  const take = (pattern: RegExp): string | undefined => {
    const match = pattern.exec(text);
    if (match) text = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
    return match?.[1].trim();
  };
  const rules = take(/\(?\s*(RN-?\d+(?:\s*(?:,|e)\s*RN-?\d+)*)\s*\)?/);
  const condition = take(/\[([^\]]*)\]/);
  return { event: text.replace(/\s+/g, ' ').trim(), ...(condition && { condition }), ...(rules && { rules: citedRules(rules).join(', ') || rules }) };
};

export const readStateText = (text: string): TextReading<StateText> => {
  const statements = statementsOf(text);
  if (!/^stateDiagram/.test(statements[0] || '')) return { parsed: { states: [], transitions: [] }, ignored: [], problem: 'O texto de um diagrama de estados começa com stateDiagram-v2.' };
  const names = new Map<string, string>();
  const transitions: StateText['transitions'] = [];
  const ignored: string[] = [];
  let isInNote = false;
  const mention = (key: string, name?: string) => {
    if (name !== undefined || !names.has(key)) names.set(key, name ?? key);
  };
  const STATE = String.raw`(\[\*\]|[\p{L}\p{N}_-]*[\p{L}\p{N}_])`;
  statements.slice(1).forEach(line => {
    if (isInNote) {
      isInNote = !/^end note$/.test(line);
      return;
    }
    if (/^note\b/.test(line)) {
      isInNote = !line.includes(':');
      return;
    }
    if (line === '}' || line === '--') return;
    const transition = new RegExp(`^${STATE}\\s*-->\\s*${STATE}\\s*(?::\\s*(.*))?$`, 'u').exec(line);
    if (transition) {
      const [, from, to, label] = transition;
      if (from !== '[*]') mention(from);
      if (to === '[*]') return;
      mention(to);
      transitions.push({ ...(from !== '[*]' && { from }), to, ...readTransitionLabel(label) });
      return;
    }
    const named = /^state\s+"([^"]*)"\s+as\s+([\p{L}\p{N}_-]+)\s*\{?$/u.exec(line);
    if (named) {
      mention(named[2], unescapeText(named[1]));
      return;
    }
    const described = new RegExp(`^${STATE}\\s*:\\s*(.+)$`, 'u').exec(line);
    if (described && described[1] !== '[*]') {
      mention(described[1], unescapeText(described[2]));
      return;
    }
    const alone = /^(?:state\s+)?([\p{L}\p{N}_-]+)$/u.exec(line);
    if (alone) mention(alone[1]);
    else ignored.push(line);
  });
  return { parsed: { states: [...names].map(([key, name]) => ({ key, name })), transitions }, ignored };
};

/** The machine with what the text says. A state is recognised by its name. */
export const applyStateText = (machine: StateMachine, text: StateText, mode: ApplyMode): StateMachine => {
  const keys = keysFor(machine.states);
  const today = readStateText(stateDrawing(machine).text).parsed;
  const matches = matchBy(
    text.states,
    machine.states,
    (incoming, state) => incoming.name === state.name,
    (incoming, state) => incoming.key === keys.get(state.id),
    (incoming, state) => nameKey(incoming.name) === nameKey(state.name)
  );
  const idOf = new Map<string, string>();
  const said = text.states.map((incoming): EntityState => {
    const known = matches.get(incoming);
    // The key alone does not rename: "EmAnalise" is how the text writes "em análise"
    const isSaidToday = known && today.states.some(({ key, name }) => key === keys.get(known.id) && name === incoming.name);
    const isNamed = !known || (incoming.name !== incoming.key && !isSaidToday);
    const state = { ...(known ?? { id: newId('st') }), name: isNamed ? incoming.name : known.name };
    idOf.set(incoming.key, state.id);
    return state;
  });
  const wanted = text.transitions.map(transition => ({ ...transition, from: transition.from === undefined ? undefined : idOf.get(transition.from), to: idOf.get(transition.to)! }));
  const isPair = (a: (typeof wanted)[number], b: StateTransition): boolean => a.from === b.from && a.to === b.to;
  const lines = matchBy(wanted, machine.transitions, (a, b) => isPair(a, b) && nameKey(a.event) === nameKey(b.event), isPair);
  const drawn = machine.transitions.filter(({ from, to }) => (from === undefined || keys.has(from)) && keys.has(to));
  const transitions = wanted.map((transition): StateTransition => {
    const { from, to, event, condition, rules } = transition;
    // The text takes only the codes of the rules: "RN-01 (só para professor)" stays while nobody touches the line
    const before = lines.get(transition);
    const old = before && today.transitions[drawn.indexOf(before)];
    if (old && old.event === event && old.condition === condition && old.rules === rules) return before;
    return { ...(before ?? { id: newId('tr') }), from, to, event, condition, rules };
  });
  const isNew = <T extends { id: string }>(items: { id: string }[]) => {
    const ids = new Set(items.map(({ id }) => id));
    return ({ id }: T): boolean => !ids.has(id);
  };
  if (mode === 'replace') return { ...machine, states: said, transitions };
  return { ...machine, states: [...machine.states.filter(isNew(said)), ...said], transitions: [...machine.transitions.filter(isNew(transitions)), ...transitions] };
};

export const stateItems = ({ states, transitions }: StateMachine) => ({ nodes: states.map(({ id, name }) => ({ id, name })), lines: transitions });
