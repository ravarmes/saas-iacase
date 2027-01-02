import type { ClassCategory, ConceptField, DiagramData, DiagramEdge, DiagramEdgeType, DiagramNode, DomainConcept, Project, UMLAttribute, UMLMethod } from '../types/project';
import { listOf } from './businessRules.ts';
import { getClassBoxLayout } from './classBoxLayout.ts';
import { findMainAssociation } from './classDiagramGeometry.ts';
import { conceptOfClass } from './contextSteps.ts';
import { codeNameOf, contextOptions, newId, suggestAttributeName, suggestCodeName } from './domainModel.ts';
import { isReportCategory } from './requirementsUtils.ts';

/**
 * The class diagram as a domain model: the category of each class, what is still missing, and the classes, attributes and
 * lines that come from the conceptual model, from the concepts and from the field dictionary of the prototypes.
 */

export const CLASS_CATEGORIES: { value: ClassCategory; label: string; hint: string }[] = [
  { value: 'aggregate root', label: 'Raiz de agregado', hint: 'a única porta de entrada do agregado: quem está fora só fala com ela' },
  { value: 'entity', label: 'Entidade', hint: 'tem identidade: continua a mesma quando os dados dela mudam' },
  { value: 'value object', label: 'Objeto de valor', hint: 'vale pelo que contém: não tem id, e dois iguais são o mesmo' }
];

const plain = (text: string | undefined): string => (text || '').trim().toLowerCase();
const same = (a: string | undefined, b: string | undefined): boolean => plain(a) === plain(b);
const classesOf = (diagram: DiagramData | undefined): DiagramNode[] => (diagram?.nodes || []).filter(node => node.type === 'uml_class');
const hasId = (node: DiagramNode): boolean => (node.attributes || []).some(attribute => same(attribute.name, 'id'));

/** A subclass has the id of its superclass, and does not repeat it. The line of an inheritance leaves the subclass. */
const inheritsId = (node: DiagramNode, diagram: DiagramData, seen = new Set<string>()): boolean => {
  if (seen.has(node.id)) return false;
  seen.add(node.id);
  return diagram.edges
    .filter(edge => edge.type === 'generalization' && edge.sourceNodeId === node.id)
    .map(edge => diagram.nodes.find(other => other.id === edge.targetNodeId))
    .some(parent => parent !== undefined && (hasId(parent) || inheritsId(parent, diagram, seen)));
};

/* ------------------------------------------------------------------ *
 * Names
 * ------------------------------------------------------------------ */

const LINKING_WORDS = new Set(['do', 'da', 'de', 'dos', 'das']);

/** dataDoEmprestimo and dataEmprestimo are the same words, as are Título and titulo. In notaXMLId, XML is one word. */
const wordsOfName = (name: string | undefined): string[] =>
  (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(word => word && !LINKING_WORDS.has(word));

/** "nascimento: Date", or only the name. The sign of the visibility may come first, as in the diagram. */
export const attributeFrom = (text: string): UMLAttribute => {
  const [, visibility, name, type] = /^([+\-#])?\s*([^:]+)(?::(.*))?$/.exec(text.trim()) ?? [undefined, undefined, text];
  return { id: newId('att'), visibility: (visibility ?? '-') as UMLAttribute['visibility'], name: name.trim(), type: type?.trim() || 'String' };
};

/** "emprestar(hoje: Date): void", or only the name. */
export const methodFrom = (text: string): UMLMethod => {
  const [, visibility, name, parameters, returnType] = /^([+\-#])?\s*([^(:]+)(?:\((.*)\))?\s*:?\s*(.*)$/.exec(text.trim()) ?? [undefined, undefined, text];
  return { id: newId('met'), visibility: (visibility ?? '+') as UMLMethod['visibility'], name: name.trim(), parameters: parameters?.trim() ?? '', returnType: returnType?.trim() ?? '' };
};

const isWithin = (words: string[], others: string[]): boolean => words.every(word => others.includes(word));
const isSameName = (a: string[], b: string[]): boolean => a.length === b.length && isWithin(a, b);

/* ------------------------------------------------------------------ *
 * Lines between classes: inside the aggregate, a full line and no id; to the root of another aggregate of the same
 * context, the id and a dashed arrow; to another context, only the id. It is the published pattern of Vernon (Effective
 * Aggregate Design, part II) as Microsoft draws it (.NET Microservices, figure 7-9), and not a rule of this tool.
 * ------------------------------------------------------------------ */

const ASSOCIATION_TYPES = new Set<DiagramEdgeType>(['association', 'aggregation', 'composition']);
const CATEGORY_DEPTH: Record<ClassCategory, number> = { 'aggregate root': 0, entity: 1, 'value object': 2 };

/** Id of the root of the aggregate the class is in, or undefined while nobody said it. */
const aggregateOf = (node: DiagramNode, byId: Map<string, DiagramNode>): string | undefined => {
  if (node.category === 'aggregate root') return node.id;
  return node.category && node.aggregateId && byId.has(node.aggregateId) ? node.aggregateId : undefined;
};

/** Value objects have no id and may serve several aggregates, and a class without an aggregate is asked for elsewhere. */
const placeOf = (node: DiagramNode, byId: Map<string, DiagramNode>): string | undefined =>
  node.category === 'value object' ? undefined : aggregateOf(node, byId);

export interface ClassLineStyle {
  isDashed: boolean;
  arrowAt?: 'source' | 'target';
}

/**
 * How a line is drawn, on the screen and in the PNG. The arrow inside an aggregate goes from the root to its parts and is
 * never stored: a diagram whose classes have no aggregate is drawn as it always was. Inheritance has its own marker.
 */
export const classLineStyle = (edge: DiagramEdge, nodeById: Map<string, DiagramNode>, isConceptual = false): ClassLineStyle => {
  if (edge.type === 'association_class_connector') return { isDashed: true };
  if (isConceptual) return { isDashed: false };
  if (edge.type === 'reference') return { isDashed: true, arrowAt: 'target' };
  const [source, target] = [nodeById.get(edge.sourceNodeId), nodeById.get(edge.targetNodeId)];
  if (edge.type !== 'association' || !source?.category || !target?.category || source.id === target.id) return { isDashed: false };
  const aggregate = aggregateOf(source, nodeById);
  if (!aggregate || aggregate !== aggregateOf(target, nodeById)) return { isDashed: false };
  return { isDashed: false, arrowAt: CATEGORY_DEPTH[source.category] > CATEGORY_DEPTH[target.category] ? 'source' : 'target' };
};

/** exemplarId, exemplarAtribuidoId, idExemplar and exemplarIds, without the word that says it is an id. */
const idAttributesOf = (node: DiagramNode): { name: string; words: string[] }[] =>
  (node.attributes || []).flatMap(attribute => {
    const words = wordsOfName(attribute.name);
    if (words.length < 2) return [];
    const name = attribute.name.trim();
    if (['id', 'ids'].includes(words[words.length - 1])) return [{ name, words: words.slice(0, -1) }];
    return words[0] === 'id' ? [{ name, words: words.slice(1) }] : [];
  });

/** The class an id points to. The longest name wins: itemDoPedidoId is of ItemDoPedido, and not of Pedido. */
const classNamedBy = (words: string[], owner: DiagramNode, classes: DiagramNode[]): DiagramNode | undefined => {
  const lengthOf = (node: DiagramNode): number => wordsOfName(node.label).length;
  const isNear = (node: DiagramNode): number => (same(node.context, owner.context) ? 1 : 0);
  return classes
    .filter(node => lengthOf(node) > 0 && isWithin(wordsOfName(node.label), words))
    .sort((a, b) => lengthOf(b) - lengthOf(a) || isNear(b) - isNear(a))[0];
};

/** Whether both classes are in the same aggregate, or undefined while nobody said it or when a border separates them. */
export const areInSameAggregate = (edge: DiagramEdge, nodes: DiagramNode[]): boolean | undefined => {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const [source, target] = [byId.get(edge.sourceNodeId), byId.get(edge.targetNodeId)];
  if (!source || !target || !same(source.context, target.context)) return undefined;
  const [from, to] = [placeOf(source, byId), placeOf(target, byId)];
  return from && to ? from === to : undefined;
};

/** An association class is still to become a class of its own, with its own lines. */
export const hasAssociationClass = (edge: DiagramEdge, edges: DiagramEdge[]): boolean =>
  edges.some(other => other.type === 'association_class_connector' && findMainAssociation(other, edges)?.id === edge.id);

/** The attribute may be named after the class or after the role the other object plays (responsavelId). */
const keepsIdOf = (owner: DiagramNode, other: DiagramNode, role: string | undefined, classes: DiagramNode[]): boolean =>
  idAttributesOf(owner).some(({ words }) => classNamedBy(words, owner, classes)?.id === other.id || (!!plain(role) && isSameName(words, wordsOfName(role))));

export const reverseEdge = (edge: DiagramEdge): DiagramEdge => ({
  ...edge,
  sourceNodeId: edge.targetNodeId,
  targetNodeId: edge.sourceNodeId,
  sourceMultiplicity: edge.targetMultiplicity,
  targetMultiplicity: edge.sourceMultiplicity,
  sourceRole: edge.targetRole,
  targetRole: edge.sourceRole,
  sourceRoleVisibility: edge.targetRoleVisibility,
  targetRoleVisibility: edge.sourceRoleVisibility
});

const isMany = (multiplicity: string | undefined): boolean => /\*|\bn\b|[2-9]|\d{2}/i.test(multiplicity || '');

/**
 * The dashed arrow leaves the class that keeps the id: the one with the attribute. Without it, the arrow reaches the only
 * root of the two or, between two roots, leaves the side with many objects.
 */
export const toReference = (edge: DiagramEdge, nodes: DiagramNode[]): DiagramEdge => {
  const [source, target] = [edge.sourceNodeId, edge.targetNodeId].map(id => nodes.find(node => node.id === id));
  const isReversed = (): boolean => {
    if (!source || !target || source === target) return false;
    const [isInSource, isInTarget] = [keepsIdOf(source, target, edge.targetRole, nodes), keepsIdOf(target, source, edge.sourceRole, nodes)];
    if (isInSource !== isInTarget) return isInTarget;
    const [isSourceRoot, isTargetRoot] = [source, target].map(node => node.category === 'aggregate root');
    if (isSourceRoot !== isTargetRoot) return isSourceRoot;
    return isMany(edge.targetMultiplicity) && !isMany(edge.sourceMultiplicity);
  };
  return { ...(isReversed() ? reverseEdge(edge) : edge), type: 'reference' };
};

const idNameOf = (label: string): string => `${suggestAttributeName(label)}Id`;

/** The class the arrow leaves gets the id it is there to show, named after the role or the class, unless one end has it. */
export const withReferenceId = (edge: DiagramEdge, nodes: DiagramNode[]): DiagramNode[] => {
  const [source, target] = [edge.sourceNodeId, edge.targetNodeId].map(id => nodes.find(node => node.id === id));
  if (!source || !target || source === target || !plain(target.label)) return nodes;
  if (keepsIdOf(source, target, edge.targetRole, nodes) || keepsIdOf(target, source, edge.sourceRole, nodes)) return nodes;
  const type = (target.attributes || []).find(attribute => same(attribute.name, 'id'))?.type || 'String';
  const attribute: UMLAttribute = { id: newId('att'), visibility: '-', name: idNameOf(plain(edge.targetRole) ? edge.targetRole || '' : target.label), type };
  return nodes.map(node => (node === source ? { ...node, attributes: [...(node.attributes || []), attribute] } : node));
};

/** The line and the id change together, as the pattern shows both. */
export const turnIntoReference = (diagram: DiagramData, edgeId: string): DiagramData => {
  const edge = diagram.edges.find(({ id }) => id === edgeId);
  if (!edge) return diagram;
  const reference = toReference(edge, diagram.nodes);
  return {
    ...diagram,
    nodes: withReferenceId(reference, diagram.nodes),
    edges: diagram.edges.map(other => (other === edge ? reference : other))
  };
};

const lineIssueOf = (edge: DiagramEdge, edges: DiagramEdge[], byId: Map<string, DiagramNode>): string | undefined => {
  const [source, target] = [byId.get(edge.sourceNodeId), byId.get(edge.targetNodeId)];
  if (!source || !target || source === target) return undefined;
  const [from, to] = [placeOf(source, byId), placeOf(target, byId)];
  if (!from || !to) return undefined;
  if (edge.type === 'reference') {
    if (from === to) return `A seta tracejada entre ${source.label} e ${target.label} fica dentro de um agregado: troque o tipo para associação.`;
    const nodes = [...byId.values()];
    const isKept = keepsIdOf(source, target, edge.targetRole, nodes);
    if (!isKept && source.category === 'aggregate root' && keepsIdOf(target, source, edge.sourceRole, nodes)) {
      return `A seta entre ${source.label} e ${target.label} está ao contrário: quem guarda o id é ${target.label}. Apague a seta e trace de ${target.label} para ${source.label}.`;
    }
    if (target.category !== 'aggregate root') {
      return `${source.label} aponta para ${target.label}, que não é raiz de agregado: quem está fora só fala com a raiz, ${byId.get(to)?.label}.`;
    }
    if (isKept) return undefined;
    return `${source.label} aponta para ${target.label} e não guarda o id: crie o atributo ${idNameOf(target.label)} em ${source.label}.`;
  }
  if (from === to || hasAssociationClass(edge, edges) || !ASSOCIATION_TYPES.has(edge.type)) return undefined;
  return `A linha entre ${source.label} e ${target.label} liga dois agregados: clique nela e troque o tipo para a seta tracejada.`;
};

const idIssuesOf = (node: DiagramNode, classes: DiagramNode[], edges: DiagramEdge[], byId: Map<string, DiagramNode>): string[] =>
  idAttributesOf(node).flatMap(({ name, words }) => {
    const other = classNamedBy(words, node, classes);
    if (!other || other === node || !same(node.context, other.context)) return [];
    const [from, to] = [placeOf(node, byId), placeOf(other, byId)];
    if (!from || !to) return [];
    const isJoined = edges.some(edge => {
      const ends = [edge.sourceNodeId, edge.targetNodeId];
      return edge.type !== 'generalization' && ends.includes(node.id) && ends.includes(other.id);
    });
    if (from === to) {
      const advice = isJoined ? ', porque a linha entre as duas já diz isso' : ' e trace uma associação entre as duas';
      return [`${node.label} e ${other.label} são do mesmo agregado: apague ${name} de ${node.label}${advice}.`];
    }
    if (isJoined || other.category !== 'aggregate root') return [];
    return [`${node.label} guarda ${name}: trace a seta tracejada de ${node.label} para ${other.label}.`];
  });

/* ------------------------------------------------------------------ *
 * What is missing
 * ------------------------------------------------------------------ */

/** Silent until some class has a context or a category: the diagrams of other courses do not use them. */
export const findClassIssues = ({ classDiagram, domainModel }: Pick<Project, 'classDiagram' | 'domainModel'>): string[] => {
  const classes = classesOf(classDiagram);
  if (!classes.some(node => node.context || node.category)) return [];
  const issues: string[] = [];
  const names = (nodes: DiagramNode[]): string => listOf(nodes.map(node => node.label));
  const homeless = classes.filter(node => !plain(node.context));
  if (homeless.length > 0) issues.push(`Diga o contexto de ${names(homeless)}.`);
  // A conceptual model only names the concepts and joins them. The decisions below come after it
  if (classDiagram.isConceptual) return issues;

  const uncategorized = classes.filter(node => !node.category);
  if (uncategorized.length > 0) issues.push(`Classifique ${names(uncategorized)}: raiz de agregado, entidade ou objeto de valor.`);
  const byId = new Map(classes.map(node => [node.id, node]));
  const edges = classDiagram.edges || [];
  edges.forEach(edge => {
    const [source, target] = [byId.get(edge.sourceNodeId), byId.get(edge.targetNodeId)];
    if (!source || !target) return;
    if (!plain(source.context) || !plain(target.context) || same(source.context, target.context)) {
      const issue = lineIssueOf(edge, edges, byId);
      if (issue) issues.push(issue);
      return;
    }
    issues.push(
      `A linha entre ${source.label} e ${target.label} atravessa a fronteira de ${source.context} e ${target.context}: apague a linha e guarde o id da outra classe num atributo.`
    );
  });
  const withoutId = classes.filter(node => (node.category === 'aggregate root' || node.category === 'entity') && !hasId(node) && !inheritsId(node, classDiagram));
  if (withoutId.length > 0) issues.push(`Falta o atributo id em ${names(withoutId)}: raiz e entidade têm identidade.`);
  const valuesWithId = classes.filter(node => node.category === 'value object' && hasId(node));
  if (valuesWithId.length > 0) issues.push(`Objeto de valor não tem id: confira ${names(valuesWithId)}.`);

  const members = classes.filter(node => node.category === 'entity');
  const withoutAggregate = members.filter(node => !byId.has(node.aggregateId || ''));
  if (withoutAggregate.length > 0) issues.push(`Diga de que agregado ${withoutAggregate.length > 1 ? 'são' : 'é'} ${names(withoutAggregate)}.`);
  classes.forEach(node => {
    const root = byId.get(node.aggregateId || '');
    if (!root || node.category === 'aggregate root') return;
    if (root.category !== 'aggregate root') issues.push(`${node.label} está no agregado de ${root.label}, que não é raiz de agregado.`);
    else if (plain(node.context) && plain(root.context) && !same(node.context, root.context)) {
      issues.push(`${node.label} e a raiz ${root.label} estão em contextos diferentes: um agregado cabe inteiro num contexto.`);
    }
  });
  members.forEach(node => {
    const root = byId.get(node.aggregateId || '');
    if (!root || root.category !== 'aggregate root' || !same(node.context, root.context)) return;
    const isJoined = edges.some(edge => {
      const ends = [edge.sourceNodeId, edge.targetNodeId];
      const other = byId.get(ends.find(id => id !== node.id) || '');
      return ends.includes(node.id) && !!other && placeOf(other, byId) === root.id;
    });
    const guardsId = idIssuesOf(node, classes, edges, byId).length > 0; // that point already asks for the line
    if (!isJoined && !guardsId) issues.push(`${node.label} é do agregado de ${root.label} e não está ligada a nenhuma classe dele: trace uma associação.`);
  });
  classes.forEach(node => issues.push(...idIssuesOf(node, classes, edges, byId)));

  // The same name may be a class of several contexts, each with its own: only the ones the context does not have count
  classes.filter(node => plain(node.context)).forEach(node => {
    const types = new Set((node.attributes || []).map(attribute => (attribute.type || '').replace(/\[\]\s*$/, '').trim()));
    types.forEach(type => {
      const named = classes.filter(other => plain(other.context) && other.label.trim() === type);
      if (named.length === 0 || named.some(other => same(other.context, node.context))) return;
      const [owner] = named;
      issues.push(
        `${node.label} usa ${type}, que é de ${owner.context}: ` +
          (owner.category === 'value object'
            ? `um objeto de valor se repete em cada contexto que o usa. Crie ${type} também em ${node.context}.`
            : `guarde só o id dela, como ${type.charAt(0).toLowerCase()}${type.slice(1)}Id.`)
      );
    });
  });

  const codeNames = (domainModel?.glossary || []).map(term => (term.codeName || '').trim()).filter(Boolean);
  const unknown = classes.filter(node => node.category && node.category !== 'value object' && !codeNames.includes(node.label.trim()));
  if (codeNames.length > 0 && unknown.length > 0) {
    issues.push(`${names(unknown)}: nenhum termo da Linguagem ubíqua tem esse nome no código. Mude o nome da classe aqui ou, no Modelo de Domínio, o nome do termo no código.`);
  }
  return issues;
};

/* ------------------------------------------------------------------ *
 * Conceptual model, concepts and prototype fields → classes
 * ------------------------------------------------------------------ */

export interface PlannedAttribute {
  key: string;
  /** The field of the prototype it comes from. Absent for the id. */
  field?: string;
  name: string;
  type: string;
  hint?: string;
  isSuggested: boolean;
}

export interface PlannedClass {
  key: string;
  concept: string;
  name: string;
  context?: string;
  /** Present when the class is already in the diagram, and only attributes are missing. */
  existingId?: string;
  hint?: string;
  isSuggested: boolean;
  attributes: PlannedAttribute[];
}

/** A line of the conceptual model that the class diagram does not have. */
export interface PlannedLine {
  key: string;
  /** "Aluno 1 — * Emprestimo" */
  text: string;
  hint?: string;
  isSuggested: boolean;
  /** Which class each end is: one of the plan, or one already in the diagram. */
  ends: [PlannedEnd, PlannedEnd];
  edge: DiagramEdge;
  /** Association class: the line it hangs from, which may already be in the diagram. */
  hangsFrom?: PlannedEnd;
}

interface PlannedEnd {
  key: string;
  existingId?: string;
}

type PlanInput = Pick<Project, 'domainConcepts' | 'domainModel' | 'classDiagram' | 'requirementsDoc' | 'useCases'> & Partial<Pick<Project, 'conceptualModel'>>;

const TYPE_OF_FIELD: Partial<Record<ConceptField['type'], string>> = { number: 'int', date: 'Date', datetime: 'DateTime', boolean: 'boolean', 'multi-select': 'String[]' };
const TEXT_FIELDS: ConceptField['type'][] = ['text', 'select', 'select-filter'];

const fieldsOf = (doc: Project['requirementsDoc'] | undefined, concept: string): ConceptField[] =>
  (doc?.functionalCategories || [])
    .filter(category => !isReportCategory(category.name))
    .flatMap(category => Object.entries(category.conceptFields || {}).filter(([name]) => same(name, concept)).flatMap(([, fields]) => fields || []));

/** Every requirement of the concept was cut from this version: its class would become a table that nobody uses. */
const isPostponed = (doc: Project['requirementsDoc'] | undefined, concept: string): boolean => {
  const own = (doc?.functionalCategories || []).flatMap(category => category.requirements || []).filter(({ subConcept }) => same(subConcept, concept));
  return own.length > 0 && own.every(({ postponed }) => postponed);
};

/**
 * What a person types to find one: the first field that is required and not filled in by the system. Only for a
 * registration, because the first field of a process is often how it finds something else (the code of the copy returned).
 */
const identifyingField = (concept: DomainConcept, fields: ConceptField[]): ConceptField | undefined =>
  concept.category === 'Cadastro' ? fields.find(field => field.type === 'text' && field.required && !field.readOnly) : undefined;

/** Names that any concept may have: "Nome" of a student says nothing about the supplier, who is also found by name. */
const GENERIC_FIELDS = new Set(['nome', 'nomeCompleto', 'descricao', 'titulo', 'codigo', 'numero', 'tipo']);

/** The ubiquitous language may name a concept as an operation (inserirDevolucao): then it is a method, not a class. */
const isOperation = (codeName: string): boolean => /^[a-z]/.test(codeName);

const sameCode = (a: string, b: string): boolean => suggestCodeName(a).toLowerCase() === suggestCodeName(b).toLowerCase();

interface Candidate {
  /** The class drawn in the conceptual model. */
  drawn?: DiagramNode;
  /** Whose fields it gets. A class drawn without a concept stands for itself, and has none. */
  concept: DomainConcept;
  codeName: string;
}

/**
 * Every class that may be created. The conceptual model says which concepts are classes, and "Pedido" there may be what the
 * concepts call "Aquisição de exemplares": then it gets the fields of that concept.
 */
const candidatesOf = (project: PlanInput): Candidate[] => {
  const concepts = (project.domainConcepts || []).filter(concept => plain(concept.name));
  const drawn = project.classDiagram?.isConceptual ? [] : classesOf(project.conceptualModel);
  const nameOf = (concept: DomainConcept): string => codeNameOf(concept, project.domainModel);
  const owners = new Map<string, DiagramNode>();
  concepts.forEach(concept => {
    const node = drawn.find(({ label }) => sameCode(label, nameOf(concept)) || sameCode(label, concept.name));
    if (node) owners.set(concept.id, node);
  });
  const isTaken = (node: DiagramNode): boolean => [...owners.values()].includes(node);
  drawn.filter(node => !isTaken(node)).forEach(node => {
    const concept = conceptOfClass(project as Project, node);
    if (concept && !owners.has(concept.id)) owners.set(concept.id, node);
  });
  return [
    ...concepts.map((concept): Candidate => {
      const node = owners.get(concept.id);
      const codeName = nameOf(concept);
      const isNamedByDrawing = node && (isOperation(codeName) || !(sameCode(node.label, codeName) || sameCode(node.label, concept.name)));
      return { drawn: node, concept, codeName: isNamedByDrawing ? suggestCodeName(node.label) : codeName };
    }),
    ...drawn.filter(node => !isTaken(node)).map(
      (node): Candidate => ({ drawn: node, concept: { id: node.id, name: node.label, category: 'Processo', description: '', context: node.context }, codeName: suggestCodeName(node.label) })
    )
  ];
};

const classOfCandidate = ({ codeName, concept }: Candidate, classes: DiagramNode[]): DiagramNode | undefined =>
  classes.find(({ label }) => sameCode(label, codeName) || sameCode(label, concept.name));

const isInheritance = (edge: DiagramEdge): boolean => edge.type === 'generalization';
const isConnector = (edge: DiagramEdge): boolean => edge.type === 'association_class_connector';
const endsOf = (edge: DiagramEdge): [string, string] => [edge.sourceNodeId, edge.targetNodeId];

const textOfLine = (edge: DiagramEdge, [source, target]: string[], conceptual: DiagramData): string => {
  if (isInheritance(edge)) return `${source} herda de ${target}`;
  if (isConnector(edge)) {
    const main = findMainAssociation(edge, conceptual.edges);
    const names = main && endsOf(main).map(id => conceptual.nodes.find(node => node.id === id)?.label || '?');
    return `${target} é a classe associação${names ? ` de ${listOf(names)}` : ''}`;
  }
  return [source, edge.sourceMultiplicity, '—', edge.targetMultiplicity, target, plain(edge.label) && `(${edge.label?.trim()})`].filter(Boolean).join(' ');
};

/** The lines of the conceptual model, as they are there. The student, or the AI, then decides what crosses an aggregate. */
export const planLines = (project: PlanInput): PlannedLine[] => {
  const { conceptualModel, classDiagram } = project;
  if (!conceptualModel || classDiagram?.isConceptual) return [];
  const classes = classesOf(classDiagram);
  const ends = new Map(
    candidatesOf(project).flatMap(candidate =>
      candidate.drawn ? [[candidate.drawn.id, { key: candidate.concept.id, name: candidate.codeName, existing: classOfCandidate(candidate, classes) }]] : []
    )
  );
  // Each line of the diagram answers for one line of the model, because two classes may have more than one between them
  const free = new Set(classDiagram?.edges || []);
  const answers = new Map<string, string>();
  const isAnswered = (edge: DiagramEdge, sourceId: string | undefined, targetId: string | undefined): boolean => {
    const between = [...free].filter(
      other => isInheritance(other) === isInheritance(edge) && isConnector(other) === isConnector(edge) && [sourceId, targetId].every(id => id && endsOf(other).includes(id)) && (sourceId !== targetId || other.sourceNodeId === other.targetNodeId)
    );
    const answer = between.find(other => same(other.label, edge.label)) ?? between[0];
    if (answer) answers.set(edge.id, answer.id);
    return !!answer && free.delete(answer);
  };
  // The association classes last, because they hang from another line
  return [...conceptualModel.edges.filter(edge => !isConnector(edge)), ...conceptualModel.edges.filter(isConnector)].flatMap((edge): PlannedLine[] => {
    const [source, target] = endsOf(edge).map(id => ends.get(id));
    if (!source || !target || isAnswered(edge, source.existing?.id, target.existing?.id)) return [];
    const main = isConnector(edge) ? findMainAssociation(edge, conceptualModel.edges) : undefined;
    if (isConnector(edge) && !main) return [];
    const wasLeftOut = !!source.existing && !!target.existing;
    return [
      {
        key: `line:${edge.id}`,
        text: textOfLine(edge, [source.existing?.label ?? source.name, target.existing?.label ?? target.name], conceptualModel),
        hint: wasLeftOut ? 'as duas classes já estão no diagrama, sem esta linha' : undefined,
        isSuggested: !wasLeftOut,
        ends: [
          { key: source.key, existingId: source.existing?.id },
          { key: target.key, existingId: target.existing?.id }
        ],
        edge,
        hangsFrom: main && { key: main.id, existingId: answers.get(main.id) }
      }
    ];
  });
};

export const planClasses = (project: PlanInput): PlannedClass[] => {
  const { classDiagram, conceptualModel, requirementsDoc } = project;
  const classes = classesOf(classDiagram);
  const others = candidatesOf(project).map(candidate => ({
    ...candidate,
    identifier: identifyingField(candidate.concept, fieldsOf(requirementsDoc, candidate.concept.name))
  }));
  const hasModel = others.some(({ drawn }) => drawn);

  const byId = new Map(classes.map(node => [node.id, node]));
  /** The line between two classes of an aggregate already says it, so the id is offered and not suggested. */
  const isSameAggregate = (a: DiagramNode | undefined, b: DiagramNode | undefined): boolean =>
    !!a && !!b && !!placeOf(a, byId) && placeOf(a, byId) === placeOf(b, byId);

  /** What a line joins. The one of an association class joins it to the two classes of the association it hangs from. */
  const joinedBy = (edge: DiagramEdge): string[] => {
    const main = isConnector(edge) ? findMainAssociation(edge, conceptualModel?.edges || []) : undefined;
    return [...endsOf(edge), ...(main ? endsOf(main) : [])];
  };
  /** The superclass brings the id. Its line comes along with the classes, so the drawing may not have it yet. */
  const inheritsInModel = ({ drawn }: Candidate): boolean =>
    !!drawn && (conceptualModel?.edges || []).some(edge => isInheritance(edge) && edge.sourceNodeId === drawn.id && others.some(other => other.drawn?.id === edge.targetNodeId));

  /** The line of the model comes along, and says the same. Across a context there is no line, and the id stays. */
  const isJoinedInModel = (a: Candidate, b: Candidate): boolean =>
    !!a.drawn &&
    !!b.drawn &&
    (!plain(a.concept.context) || !plain(b.concept.context) || same(a.concept.context, b.concept.context)) &&
    (conceptualModel?.edges || []).some(edge => [a, b].every(({ drawn }) => joinedBy(edge).includes(drawn!.id)));

  /** "Obra", "Exemplar separado", "Matrícula do aluno" and "Código de barras" (of a copy) point to another concept. */
  const referenceOf = (field: ConceptField, owner: Candidate): Pick<PlannedAttribute, 'name' | 'type' | 'hint' | 'isSuggested'> | undefined => {
    if (!TEXT_FIELDS.includes(field.type)) return undefined;
    const text = plain(field.name);
    if (others.some(({ concept, identifier }) => concept.id === owner.concept.id && identifier?.id === field.id)) return undefined;
    for (const other of others) {
      const { concept, codeName, identifier, drawn } = other;
      if (concept.id === owner.concept.id || isOperation(codeName)) continue;
      // A field may use the name of the concept or the one of the class: "Aquisição de exemplares" or "Pedido"
      const name = [concept.name, drawn?.label].map(plain).find(known => known && ` ${text} `.includes(` ${known} `)) ?? plain(concept.name);
      const base = text.startsWith(`${name} `) ? suggestAttributeName(field.name) : codeName.charAt(0).toLowerCase() + codeName.slice(1);
      const isNamed = text === name || text.startsWith(`${name} `) || ['do', 'da', 'de'].some(word => text.endsWith(` ${word} ${name}`));
      if (!isNamed && !(identifier && text === plain(identifier.name) && !GENERIC_FIELDS.has(suggestAttributeName(field.name)))) continue;
      const isInside = isSameAggregate(classOfCandidate(owner, classes), classOfCandidate(other, classes));
      const isJoined = isJoinedInModel(owner, other);
      return {
        name: `${base}Id`,
        type: 'String',
        hint: isInside
          ? `${concept.name} é do mesmo agregado: a linha entre as duas classes já diz isso`
          : isJoined
            ? `a linha entre ${owner.codeName} e ${codeName} já diz isso: o id entra se ela virar a seta tracejada`
            : `aponta para ${concept.name}: a classe guarda o id, e não uma cópia dos dados`,
        isSuggested: !isInside && !isJoined
      };
    }
    return undefined;
  };

  const attributeOf = (field: ConceptField, owner: Candidate): Omit<PlannedAttribute, 'key'> => {
    const reference = referenceOf(field, owner);
    if (reference) return { field: field.name, ...reference };
    const name = suggestAttributeName(field.name);
    if (field.type === 'multi-select-detail') {
      return { field: field.name, name, type: `${suggestCodeName(field.name)}[]`, hint: 'lista com detalhes: costuma virar uma classe própria, ligada a esta', isSuggested: false };
    }
    const valueClass = classes.find(node => sameCode(node.label, field.name));
    return {
      field: field.name,
      name,
      type: valueClass?.label.trim() ?? TYPE_OF_FIELD[field.type] ?? 'String',
      hint: field.readOnly ? 'preenchido pelo sistema: desmarque se for calculado na hora, sem ficar guardado' : undefined,
      isSuggested: true
    };
  };

  return others.flatMap((candidate): PlannedClass[] => {
    const { concept, codeName, drawn } = candidate;
    const existing = classOfCandidate(candidate, classes);
    if (existing && classDiagram.isConceptual) return [];
    const taken = (existing?.attributes || []).filter(attribute => !same(attribute.name, 'id')).map(({ name }) => ({ name, words: wordsOfName(name) }));
    const fields = classDiagram?.isConceptual ? [] : fieldsOf(requirementsDoc, concept.name);
    const attributes: PlannedAttribute[] = [];
    if (!classDiagram?.isConceptual && existing?.category !== 'value object' && !inheritsInModel(candidate) && !(existing && classDiagram && (hasId(existing) || inheritsId(existing, classDiagram)))) {
      attributes.push({ key: `${concept.id}:id`, name: 'id', type: 'String', hint: 'o que faz dois objetos com os mesmos dados serem diferentes', isSuggested: true });
    }
    fields.forEach(field => {
      const planned = attributeOf(field, candidate);
      const words = wordsOfName(planned.name);
      if (words.length === 0 || [...taken, ...attributes].some(({ name }) => isSameName(words, wordsOfName(name)))) return;
      const similar = taken.find(attribute => isWithin(words, attribute.words) || isWithin(attribute.words, words));
      attributes.push({
        ...planned,
        key: `${concept.id}:${field.id}`,
        ...(similar && { hint: `a classe já tem ${similar.name}: confira se é o mesmo dado`, isSuggested: false })
      });
    });
    if (existing && attributes.length === 0) return [];
    const isEmpty = !classDiagram?.isConceptual && fields.length === 0;
    const isForLater = !classDiagram?.isConceptual && isPostponed(requirementsDoc, concept.name);
    const hint = isForLater
      ? 'os requisitos ficaram para depois: a classe entra quando eles entrarem'
      : hasModel && !drawn
      ? 'não está no modelo conceitual'
      : isOperation(codeName)
      ? 'na Linguagem ubíqua, o nome no código é o de uma operação: ela costuma ser um método de outra classe'
      : isEmpty
        ? 'sem dicionário de campos no Documento de Requisitos'
        : undefined;
    return [
      {
        key: concept.id,
        concept: concept.name.trim(),
        name: existing?.label ?? codeName,
        context: concept.context?.trim() || undefined,
        existingId: existing?.id,
        hint: existing && !isForLater ? undefined : hint,
        isSuggested: !isForLater && (!!existing || !!drawn || !hint),
        attributes
      }
    ];
  });
};

const CLASS_WIDTH = 160;
const CLASS_HEIGHT = 110;
const GAP = 60;
const PER_ROW = 4;

/** Rows of new classes under the drawing, one block for each context. Nothing that is already there moves. */
const placeBelow = (diagram: DiagramData, added: DiagramNode[], contexts: string[]): DiagramNode[] => {
  const sizeOf = (node: DiagramNode) => getClassBoxLayout(node, diagram.isConceptual);
  const bottoms = (diagram.nodes || []).map(node => node.y + sizeOf(node).height);
  let y = bottoms.length > 0 ? Math.max(...bottoms) + GAP : GAP;
  const groups = [...contexts, undefined].map(context => added.filter(node => (context === undefined ? !contexts.some(name => same(name, node.context)) : same(node.context, context))));
  return groups.flatMap(group =>
    Array.from({ length: Math.ceil(group.length / PER_ROW) }, (_, row) => group.slice(row * PER_ROW, (row + 1) * PER_ROW)).flatMap(row => {
      let x = GAP;
      const placed = row.map(node => {
        const position = { ...node, x, y };
        x += sizeOf(node).width + GAP;
        return position;
      });
      y += Math.max(...row.map(node => sizeOf(node).height)) + GAP;
      return placed;
    })
  );
};

/** Adds the chosen classes, attributes and lines. What depends on a class that was not chosen is left out. */
export const applyClassPlan = (project: PlanInput, plan: PlannedClass[], chosenKeys: Set<string>, lines: PlannedLine[] = []): DiagramData => {
  const diagram = project.classDiagram;
  const attributesOf = (planned: PlannedClass): UMLAttribute[] =>
    planned.attributes.filter(({ key }) => chosenKeys.has(key)).map(({ name, type }) => ({ id: newId('att'), visibility: '-', name, type }));
  const chosen = plan.filter(({ key }) => chosenKeys.has(key));
  const nodes = (diagram?.nodes || []).map(node => {
    const planned = chosen.find(({ existingId }) => existingId === node.id);
    if (!planned) return node;
    const added = attributesOf(planned);
    const isId = (attribute: UMLAttribute): boolean => attribute.name === 'id';
    return {
      ...node,
      context: node.context ?? planned.context,
      attributes: [...added.filter(isId), ...(node.attributes || []), ...added.filter(attribute => !isId(attribute))]
    };
  });
  const created = new Map<string, string>();
  const added = chosen
    .filter(({ existingId }) => !nodes.some(node => node.id === existingId))
    .map((planned): DiagramNode => {
      const id = newId('cls');
      created.set(planned.key, id);
      return {
        id,
        type: 'uml_class',
        x: 0,
        y: 0,
        width: CLASS_WIDTH,
        height: diagram?.isConceptual ? CLASS_HEIGHT : 60,
        label: planned.name,
        context: planned.context,
        attributes: attributesOf(planned),
        methods: []
      };
    });

  const idOf = ({ key, existingId }: PlannedEnd): string | undefined => created.get(key) ?? (nodes.some(({ id }) => id === existingId) ? existingId : undefined);
  const lineIds = new Map<string, string>();
  const drawnLines = lines.filter(({ key }) => chosenKeys.has(key)).flatMap(({ ends, edge, hangsFrom }): DiagramEdge[] => {
    const [sourceNodeId, targetNodeId] = ends.map(idOf);
    const associatedEdgeId = hangsFrom && (lineIds.get(hangsFrom.key) ?? (diagram?.edges || []).find(({ id }) => id === hangsFrom.existingId)?.id);
    if (!sourceNodeId || !targetNodeId || (hangsFrom && !associatedEdgeId)) return [];
    const id = newId('ce');
    lineIds.set(edge.id, id);
    return [{ ...edge, id, sourceNodeId, targetNodeId, ...(associatedEdgeId && { associatedEdgeId }) }];
  });
  const current = { ...diagram, nodes, edges: [...(diagram?.edges || []), ...drawnLines] };
  return { ...current, nodes: [...nodes, ...placeBelow(current, added, contextOptions(project))] };
};
