import type { ClassCategory, DomainModel, DiagramData, DiagramEdge, DiagramEdgeType, DiagramNode, UMLAttribute, UMLMethod } from '../../types/project';
import { normalizeClassFill } from '../classColors.ts';
import { findMainAssociation } from '../classDiagramGeometry.ts';
import { classLineStyle } from '../classModel.ts';
import { colorOfContext, newId, paintByContext } from '../domainModel.ts';
import { pinSlotKeys } from '../objectDiagram.ts';
import {
  escapeLabel,
  escapeText,
  isDirective,
  keysFor,
  lineCounter,
  linesOf,
  matchBy,
  nameKey,
  unescapeText,
  type ApplyMode,
  type MermaidDrawing,
  type TextReading
} from './mermaidText.ts';

/** The class diagram and the conceptual model as Mermaid text, and back. */

const ASSOCIATION_CLASS = 'classe associação de';
const CATEGORIES: ClassCategory[] = ['aggregate root', 'entity', 'value object'];

const classesOf = (diagram: DiagramData | undefined): DiagramNode[] => (diagram?.nodes || []).filter(node => node.type === 'uml_class');

/** Braces would close the class, and Mermaid writes List<Item> as List~Item~. */
const memberText = (text: string): string => text.replace(/\s+/g, ' ').replace(/[{}]/g, '').replace(/[<>]/g, '~').replace(/#/g, '').trim();
const attributeText = ({ visibility, name, type }: UMLAttribute): string => `${visibility}${memberText(name)}${type?.trim() ? `: ${memberText(type)}` : ''}`;
const methodText = ({ visibility, name, parameters, returnType }: UMLMethod): string =>
  `${visibility}${memberText(name)}(${memberText(parameters || '')})${returnType?.trim() ? ` ${memberText(returnType)}` : ''}`;

const ARROWS: Record<string, string> = {
  association: '--',
  generalization: '--|>',
  composition: '*--',
  aggregation: 'o--',
  reference: '..>',
  association_class_connector: '..'
};

const endText = (multiplicity: string | undefined, role: string | undefined): string => {
  const text = [multiplicity, role].map(part => part?.trim()).filter(Boolean).join(' ');
  return text ? `"${escapeText(text)}" ` : '';
};

/**
 * The diagram with the colours it is drawn in. For drawing only: never write it back. A conceptual model has the ones of
 * the contexts and no others, so it is plain until the contexts are defined.
 */
export const paintedClasses = (diagram: DiagramData, model: DomainModel | undefined): DiagramData =>
  diagram?.isConceptual ? { ...diagram, nodes: diagram.nodes.map(node => ({ ...node, fillColor: colorOfContext(model, node.context) })) } : paintByContext(diagram, model);

/** The colour of each class goes to the style of the drawing (see `paintedClasses`). */
export const classDrawing = (diagram: DiagramData | undefined): MermaidDrawing => {
  const classes = classesOf(diagram);
  const isConceptual = diagram?.isConceptual ?? false;
  const keys = keysFor(classes.map(({ id, label }) => ({ id, name: label })));
  const byId = new Map(classes.map(node => [node.id, node]));
  const lines = ['classDiagram', '  direction LR'];

  const declare = (node: DiagramNode, indent: string) => {
    const key = keys.get(node.id)!;
    const head = `${indent}class ${key}${key === node.label ? '' : `["${escapeText(node.label) || '?'}"]`}`;
    const members = isConceptual
      ? []
      : [...(node.category ? [`<<${node.category}>>`] : []), ...(node.attributes || []).map(attributeText), ...(node.methods || []).map(methodText)];
    lines.push(...(members.length > 0 ? [`${head} {`, ...members.map(member => `${indent}  ${member}`), `${indent}}`] : [head]));
  };
  // The conceptual model comes before the contexts, and the frames would give the answer of a later step
  const contextOf = (node: DiagramNode): string => (isConceptual ? '' : node.context?.trim() || '');
  const contexts = [...new Set(classes.map(contextOf))].filter(Boolean);
  const frames = keysFor(contexts.map(name => ({ id: name, name })));
  classes.filter(node => !contextOf(node)).forEach(node => declare(node, '  '));
  contexts.forEach(context => {
    lines.push(`  namespace ${frames.get(context)}["${escapeText(context)}"] {`);
    classes.filter(node => contextOf(node) === context).forEach(node => declare(node, '    '));
    lines.push('  }');
  });

  const nextKey = lineCounter();
  const linkIds: Record<string, string> = {};
  const edges = diagram?.edges || [];
  edges.forEach(edge => {
    const [source, target] = [keys.get(edge.sourceNodeId), keys.get(edge.targetNodeId)];
    if (!source || !target) return;
    linkIds[nextKey(source, target)] = edge.id;
    const { arrowAt } = classLineStyle(edge, byId, isConceptual);
    // The conceptual model has no aggregates: there, the dashed arrow of the final diagram is a line like the others
    const type = isConceptual && edge.type === 'reference' ? 'association' : edge.type;
    const arrow = type === 'association' && arrowAt ? (arrowAt === 'target' ? '-->' : '<--') : ARROWS[type] ?? '--';
    let label = edge.label;
    if (edge.type === 'association_class_connector') {
      const main = findMainAssociation(edge, edges);
      const ends = main && [byId.get(main.sourceNodeId)?.label, byId.get(main.targetNodeId)?.label];
      label = ends ? `${ASSOCIATION_CLASS} ${ends.join(' e ')}` : 'classe associação';
    }
    lines.push(
      `  ${source} ${endText(edge.sourceMultiplicity, edge.sourceRole)}${arrow} ${endText(edge.targetMultiplicity, edge.targetRole)}${target}${label?.trim() ? ` : ${escapeLabel(label)}` : ''}`
    );
  });

  const style = classes.flatMap(node => {
    const fill = normalizeClassFill(node.fillColor);
    return fill ? [`  style ${keys.get(node.id)} fill:${fill},stroke:#334155,color:#0f172a`] : [];
  });
  return { text: lines.join('\n'), style, nodeIds: Object.fromEntries([...keys].map(([id, key]) => [key, id])), linkIds };
};

/* ------------------------------------------------------------------ *
 * Reading
 * ------------------------------------------------------------------ */

export interface TextClass {
  key: string;
  /** Absent when the text only has the key. */
  label?: string;
  category?: ClassCategory;
  context?: string;
  attributes: Omit<UMLAttribute, 'id'>[];
  methods: Omit<UMLMethod, 'id'>[];
  /** The kind of each member, in the order of the text. */
  order: MemberKind[];
}

type MemberKind = 'attributes' | 'methods';

export interface TextRelation {
  source: string;
  target: string;
  type: DiagramEdgeType;
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  label?: string;
}

export interface ClassText {
  classes: TextClass[];
  relations: TextRelation[];
}

const TYPE_NAME = /^(?:string|str|text|int|integer|long|short|float|double|decimal|bigdecimal|number|numeric|bool|boolean|date|datetime|localdate|localdatetime|timestamp|time|char|void|money|uuid|(?:list|set|map|array)\b.*|.*\[\]|.*~.*~)$/i;

/** Map~String, List~X~~: the one before a name opens. */
const generics = (type: string): string => type.replace(/~(?=[\p{L}\p{N}_?])/gu, '<').replace(/~/g, '>').trim();

const categoryOf = (stereotype: string): ClassCategory | undefined => {
  const name = nameKey(stereotype);
  if (/^(?:aggregateroot|raiz|raizdeagregado|raizdoagregado|aggregate|agregado)$/.test(name)) return 'aggregate root';
  if (/^(?:valueobject|objetodevalor|vo)$/.test(name)) return 'value object';
  return CATEGORIES.find(category => nameKey(category) === name) ?? (name === 'entidade' ? 'entity' : undefined);
};

const readMember = (text: string, owner: TextClass): void => {
  const visibility = (/^[+\-#]/.exec(text)?.[0] ?? '-') as UMLAttribute['visibility'];
  const body = text.replace(/^[+\-#~]\s*/, '').replace(/[$*]$/, '').trim();
  const method = /^(?:([^\s(]+)\s+)?([\p{L}\p{N}_]+)\s*\((.*)\)\s*:?\s*(.*)$/u.exec(body);
  if (method) {
    const [, before, name, parameters, after] = method;
    owner.order.push('methods');
    owner.methods.push({ visibility: /^[+\-#]/.test(text) ? visibility : '+', name, parameters: generics(parameters), returnType: generics(after || before || '') });
    return;
  }
  // "nome: String" says which is which. In "String nome" and "nome String" only the known types do
  const typed = /^(.+?)\s*:\s*(.+)$/.exec(body);
  const words = body.split(/\s+/);
  const isTypeLast = words.length > 1 && TYPE_NAME.test(words[words.length - 1]) && !TYPE_NAME.test(words[0]);
  const [name, type] = typed
    ? [typed[1], typed[2]]
    : words.length === 1
      ? [body, 'String']
      : isTypeLast
        ? [words.slice(0, -1).join(' '), words[words.length - 1]]
        : [words[words.length - 1], words.slice(0, -1).join(' ')];
  owner.order.push('attributes');
  owner.attributes.push({ visibility, name, type: generics(type) });
};

const NAME = String.raw`(?:\x60[^\x60]+\x60|[\p{L}\p{N}_]+)`;
const RELATION = new RegExp(
  String.raw`^(${NAME})\s*(?:"([^"]*)")?\s*(<\|--|<\|\.\.|--\|>|\.\.\|>|\*-->?|<?--\*|o-->?|<?--o|<-->|-->|<--|\.\.>|<\.\.|--|\.\.)\s*(?:"([^"]*)")?\s*(${NAME})\s*(?::\s*(.+))?$`,
  'u'
);
const CLASS = new RegExp(String.raw`^class\s+(${NAME})(?:~[^~]+~)?\s*(?:\["([^"]*)"\])?\s*(?::::[\w-]+)?\s*(?:<<(.+?)>>)?\s*(?:(\{)\s*(.*?)\s*(\})?)?$`, 'u');
const NAMESPACE = /^namespace\s+([\p{L}\p{N}_.-]+)\s*(?:\["([^"]*)"\])?\s*\{$/u;
const STEREOTYPE = new RegExp(String.raw`^<<(.+)>>\s*(${NAME})$`, 'u');
const LOOSE_MEMBER = new RegExp(String.raw`^(${NAME})\s*:\s*(.+)$`, 'u');

const isReversed = (arrow: string): boolean => /^(?:<\||<--$|<\.\.$)|(?:--\*|--o)$/.test(arrow);
const typeOfArrow = (arrow: string): DiagramEdgeType => {
  if (arrow.includes('|')) return 'generalization';
  if (arrow.includes('*')) return 'composition';
  if (arrow.includes('o')) return 'aggregation';
  if (arrow === '..') return 'association_class_connector';
  return arrow.includes('..') ? 'reference' : 'association';
};

/** "0..* itens" is the multiplicity and the role. */
const readEnd = (text: string | undefined): { multiplicity?: string; role?: string } => {
  const [, multiplicity, role] = /^(\d+\s*\.\.\s*(?:\d+|\*|[nN])|\d+|\*|[nN](?=\s|$)|many\b|zero or more\b)?\s*(.*)$/i.exec(unescapeText(text || ''))!;
  const written = multiplicity?.replace(/\s/g, '').replace(/n$/i, '*');
  return { multiplicity: /^(?:many|zeroormore)$/i.test(written || '') ? '*' : written, role: role || undefined };
};

export const readClassText = (text: string): TextReading<ClassText> => {
  const statements = linesOf(text);
  if (!/^classDiagram/.test(statements.find(line => !isDirective(line)) || '')) {
    return { parsed: { classes: [], relations: [] }, ignored: [], problem: 'O texto de um diagrama de classes começa com classDiagram.' };
  }
  const classes = new Map<string, TextClass>();
  const relations: TextRelation[] = [];
  const ignored: string[] = [];
  const frames: string[] = [];
  let open: TextClass | null = null;
  let isInNote = false;

  const classOf = (name: string): TextClass => {
    const key = name.replace(/\x60/g, '');
    const known = classes.get(key);
    if (known) return known;
    const added: TextClass = { key, attributes: [], methods: [], order: [], ...(frames.length > 0 && { context: frames[frames.length - 1] }) };
    if (name !== key) added.label = key;
    classes.set(key, added);
    return added;
  };
  const addMember = (member: string, owner: TextClass) => {
    const stereotype = /^<<(.+)>>$/.exec(member);
    if (stereotype) owner.category = categoryOf(stereotype[1]);
    else readMember(member, owner);
  };

  statements.forEach(line => {
    if (isInNote) {
      isInNote = !/"$/.test(line);
      return;
    }
    if (open) {
      if (line === '}') open = null;
      else addMember(line, open);
      return;
    }
    if (isDirective(line) || /^classDiagram/.test(line)) return;
    if (line === '}') {
      if (frames.pop() === undefined) ignored.push(line);
      return;
    }
    if (/^note\b/.test(line)) {
      isInNote = (line.match(/"/g) || []).length === 1;
      return;
    }
    const frame = NAMESPACE.exec(line);
    if (frame) {
      frames.push(unescapeText(frame[2] ?? frame[1]));
      return;
    }
    const declared = CLASS.exec(line);
    if (declared) {
      const [, name, label, stereotype, brace, members, closing] = declared;
      const node = classOf(name);
      if (frames.length > 0) node.context = frames[frames.length - 1];
      if (label) node.label = unescapeText(label);
      if (stereotype) node.category = categoryOf(stereotype);
      if (members) members.split(/;|,(?![^(]*\))/).map(member => member.trim()).filter(Boolean).forEach(member => addMember(member, node));
      if (brace && !closing) open = node;
      return;
    }
    const stereotype = STEREOTYPE.exec(line);
    if (stereotype) {
      classOf(stereotype[2]).category = categoryOf(stereotype[1]);
      return;
    }
    const relation = RELATION.exec(line);
    if (relation) {
      const [, left, leftEnd, arrow, rightEnd, right, label] = relation;
      const type = typeOfArrow(arrow);
      // A dashed line without an arrow is only used to hang an association class, and the label says from which one
      if (type === 'association_class_connector' && !/classe (?:de )?associa|association class/i.test(label || '')) {
        ignored.push(line);
        return;
      }
      const ends = [
        { key: classOf(left).key, ...readEnd(leftEnd) },
        { key: classOf(right).key, ...readEnd(rightEnd) }
      ];
      if (isReversed(arrow)) ends.reverse();
      const [source, target] = ends;
      relations.push({
        source: source.key,
        target: target.key,
        type,
        sourceMultiplicity: source.multiplicity,
        targetMultiplicity: target.multiplicity,
        sourceRole: source.role,
        targetRole: target.role,
        label: unescapeText(label || '') || undefined
      });
      return;
    }
    const member = LOOSE_MEMBER.exec(line);
    if (member) {
      addMember(member[2].trim(), classOf(member[1]));
      return;
    }
    ignored.push(line);
  });
  return { parsed: { classes: [...classes.values()], relations }, ignored };
};

/* ------------------------------------------------------------------ *
 * Applying
 * ------------------------------------------------------------------ */

const COLUMNS = 4;

/** Mermaid places the classes. The position is only what the object diagram starts from, and no two may be the same. */
export const freePlace = (nodes: Pick<DiagramNode, 'x' | 'y'>[]): { x: number; y: number } => {
  for (let n = 0; ; n++) {
    const place = { x: 60 + (n % COLUMNS) * 260, y: 60 + Math.floor(n / COLUMNS) * 220 };
    if (!nodes.some(({ x, y }) => Math.abs(x - place.x) < 200 && Math.abs(y - place.y) < 160)) return place;
  }
};

const labelOf = ({ key, label }: TextClass): string => label ?? key;
const without = <T extends object>(item: T): T => Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)) as T;

type Member = { kind: 'attributes'; item: UMLAttribute } | { kind: 'methods'; item: UMLMethod };

const membersOf = ({ id, attributes, methods }: DiagramNode): Member[] => [
  // The objects of an old attribute without an id find it by the position
  ...pinSlotKeys(id, attributes || []).map((item): Member => ({ kind: 'attributes', item })),
  ...(methods || []).map((item): Member => ({ kind: 'methods', item }))
];
const signatureOf = (kind: MemberKind, item: object): string => JSON.stringify([kind, item]);
/** How the text says it today. "valor (R$)" is read as a method, for example. */
const memberSignature = ({ kind, item }: Member): string => {
  const alone: TextClass = { key: '', attributes: [], methods: [], order: [] };
  readMember(kind === 'attributes' ? attributeText(item) : methodText(item), alone);
  return signatureOf(alone.order[0], alone[alone.order[0]][0]);
};

/** The members the text gives to a class. The ones nobody touched stay as they are, and `isKeeping` lets none leave. */
const applyMembers = (node: DiagramNode, { order, ...said }: TextClass, isKeeping: boolean): Pick<DiagramNode, MemberKind> => {
  const before = membersOf(node).map(member => ({ ...member, signature: memberSignature(member) }));
  const next = { attributes: 0, methods: 0 };
  const incoming = order.map(kind => {
    const item = said[kind][next[kind]++];
    return { kind, item, signature: signatureOf(kind, item) };
  });
  const same = matchBy(
    incoming,
    before,
    (a, b) => a.signature === b.signature,
    (a, b) => a.kind === b.kind && a.item.name === b.item.name,
    (a, b) => a.kind === b.kind && nameKey(a.item.name) === nameKey(b.item.name)
  );
  const written = new Map(
    incoming.map(member => {
      const known = same.get(member);
      if (known?.signature === member.signature) return [member, known as Member];
      return [member, { kind: member.kind, item: { ...member.item, id: known?.item.id ?? newId(member.kind === 'attributes' ? 'att' : 'met') } } as Member];
    })
  );
  const incomingOf = new Map([...same].map(([member, known]) => [known, member]));
  const members = isKeeping
    ? [...before.map((known): Member => written.get(incomingOf.get(known)!) ?? known), ...incoming.filter(member => !same.has(member)).map(member => written.get(member)!)]
    : [...written.values()];
  return {
    attributes: members.flatMap(({ kind, item }) => (kind === 'attributes' ? [item] : [])),
    methods: members.flatMap(({ kind, item }) => (kind === 'methods' ? [item] : []))
  };
};

/**
 * The diagram with what the text says. A class is recognised by its name and keeps what the text does not carry (context,
 * aggregate, colour), and so does each attribute, that the objects of the object diagram point to. What the text says as
 * the diagram already does is not written again: the text is poorer than the project.
 */
export const applyClassText = (diagram: DiagramData, { classes, relations }: ClassText, mode: ApplyMode): DiagramData => {
  const current = classesOf(diagram);
  const keys = keysFor(current.map(({ id, label }) => ({ id, name: label })));
  const today = readClassText(classDrawing(diagram).text).parsed;
  const matches = matchBy(
    classes,
    current,
    (incoming, node) => labelOf(incoming) === node.label,
    (incoming, node) => incoming.key === keys.get(node.id),
    (incoming, node) => nameKey(labelOf(incoming)) === nameKey(node.label)
  );
  // A text without any member says nothing about them. The conceptual one hides them, so none of them leaves through it
  const hasMembers = classes.some(({ order }) => order.length > 0);
  const isKeeping = mode === 'add' || !!diagram.isConceptual;

  const placed: DiagramNode[] = [...diagram.nodes];
  const idOf = new Map<string, string>();
  const changed = new Map<string, DiagramNode>();
  const added: DiagramNode[] = [];
  classes.forEach(incoming => {
    const known = matches.get(incoming);
    if (known) {
      const before = today.classes.find(({ key }) => key === keys.get(known.id));
      idOf.set(incoming.key, known.id);
      changed.set(known.id, {
        ...known,
        ...(incoming.label && incoming.label !== before?.label && { label: incoming.label }),
        ...(incoming.category && { category: incoming.category }),
        ...(incoming.context && incoming.context !== before?.context && { context: incoming.context }),
        ...(hasMembers && applyMembers(known, incoming, isKeeping))
      });
      return;
    }
    const node: DiagramNode = without({
      id: newId('cls'),
      type: 'uml_class',
      ...freePlace(placed),
      width: 160,
      height: 120,
      label: labelOf(incoming),
      category: incoming.category,
      context: incoming.context
    });
    const filled = { ...node, ...applyMembers(node, incoming, false) };
    placed.push(filled);
    added.push(filled);
    idOf.set(incoming.key, filled.id);
  });

  const isKept = (node: DiagramNode): boolean => node.type !== 'uml_class' || mode === 'add' || changed.has(node.id);
  const nodes = [...diagram.nodes.filter(isKept).map(node => changed.get(node.id) ?? node), ...added];

  const between = (relation: TextRelation, source: string, target: string): TextRelation => ({ ...relation, source, target });
  const wanted = relations.map(relation => between(relation, idOf.get(relation.source)!, idOf.get(relation.target)!));
  // An association from the part to its root is written with the arrow turned: only the text of today tells it is the same
  const idByKey = new Map([...keys].map(([id, key]) => [key, id]));
  const drawn = diagram.edges.filter(({ sourceNodeId, targetNodeId }) => keys.has(sourceNodeId) && keys.has(targetNodeId));
  const saidToday = new Map(
    today.relations.length === drawn.length ? today.relations.map((relation, i) => [drawn[i].id, JSON.stringify(between(relation, idByKey.get(relation.source)!, idByKey.get(relation.target)!))]) : []
  );
  const isUntouched = (a: TextRelation, b: DiagramEdge): boolean => saidToday.get(b.id) === JSON.stringify(a);
  const isSamePair = (a: TextRelation, b: DiagramEdge): boolean => a.source === b.sourceNodeId && a.target === b.targetNodeId;
  const isTurned = (a: TextRelation, b: DiagramEdge): boolean => a.source === b.targetNodeId && a.target === b.sourceNodeId;
  const lines = matchBy(
    wanted,
    diagram.edges,
    isUntouched,
    (a, b) => isSamePair(a, b) && a.type === b.type && (a.label || '') === (b.label || ''),
    (a, b) => isSamePair(a, b) && a.type === b.type,
    isSamePair,
    isTurned
  );
  const nameOf = new Map(nodes.map(({ id, label }) => [id, label]));
  const edges = wanted.map((relation): DiagramEdge => {
    const known = lines.get(relation);
    if (known && isUntouched(relation, known)) return known;
    // The side an association was drawn from means nothing, and the links between the objects follow it
    const isDrawnOtherWay = known?.type === 'association' && relation.type === 'association' && !isSamePair(relation, known);
    const { source, target, ...said } = isDrawnOtherWay
      ? {
          ...between(relation, relation.target, relation.source),
          sourceMultiplicity: relation.targetMultiplicity,
          targetMultiplicity: relation.sourceMultiplicity,
          sourceRole: relation.targetRole,
          targetRole: relation.sourceRole
        }
      : relation;
    const isKnownTurned = known !== undefined && source !== known.sourceNodeId;
    const isConnector = said.type === 'association_class_connector';
    return without({
      id: known?.id ?? newId('ce'),
      ...said,
      ...(isConnector && { label: undefined, associatedEdgeId: known?.associatedEdgeId }),
      // A conceptual text draws the dashed arrow of the final diagram as a line
      type: diagram.isConceptual && known?.type === 'reference' && said.type === 'association' ? 'reference' : said.type,
      sourceRoleVisibility: isKnownTurned ? known.targetRoleVisibility : known?.sourceRoleVisibility,
      targetRoleVisibility: isKnownTurned ? known.sourceRoleVisibility : known?.targetRoleVisibility,
      sourceNodeId: source,
      targetNodeId: target
    });
  });
  wanted.forEach((relation, i) => {
    if (relation.type !== 'association_class_connector' || edges[i].associatedEdgeId) return;
    const names = new RegExp(`${ASSOCIATION_CLASS}\\s+(.+)$`, 'i').exec(relation.label || '')?.[1];
    const main = edges.find(
      edge => edge.type !== 'association_class_connector' && names !== undefined && nameKey(names) === nameKey(`${nameOf.get(edge.sourceNodeId)} e ${nameOf.get(edge.targetNodeId)}`)
    );
    if (main) edges[i] = { ...edges[i], associatedEdgeId: main.id };
  });

  const used = new Set(edges.map(({ id }) => id));
  const kept = mode === 'add' ? diagram.edges.filter(({ id }) => !used.has(id)) : [];
  return { ...diagram, nodes, edges: [...kept, ...edges] };
};

/** Lines that changed sides: the links between the objects have to turn with them. */
export const turnedLines = (before: DiagramData, after: DiagramData): string[] =>
  after.edges
    .filter(({ id, sourceNodeId, targetNodeId }) => {
      const known = before.edges.find(edge => edge.id === id);
      return known && sourceNodeId !== targetNodeId && known.sourceNodeId === targetNodeId && known.targetNodeId === sourceNodeId;
    })
    .map(({ id }) => id);

/** For the summary of what the text changes. */
export const classItems = (diagram: DiagramData) => ({ nodes: classesOf(diagram).map(({ id, label }) => ({ id, name: label })), lines: diagram.edges });

