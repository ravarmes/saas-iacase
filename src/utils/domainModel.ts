import type {
  BoundaryForm,
  BoundedContext,
  ContextRelation,
  DiagramData,
  DiagramNode,
  DomainConcept,
  DomainModel,
  FunctionalRequirement,
  GlossaryTerm,
  Project,
  RelationChannel,
  StateMachine,
  Subdomain,
  SubdomainType,
  TeamRelation
} from '../types/project';
import { citedRules, listOf } from './businessRules.ts';
import { CLASS_FILL_PRESETS, normalizeClassFill } from './classColors.ts';
import { isReportCategory } from './requirementsUtils.ts';

/**
 * The strategic domain model (chapter 1 of the course): subdomains, bounded contexts, context map, ubiquitous
 * language and states. The screens, the class diagram and the PNG exports read it through these functions, and the
 * skeleton of the course writes its documents from the same JSON (ferramentas/lib, `npm run specs`).
 *
 * A context is pointed to by NAME (concepts, use cases, classes, terms, state machines), because that is how projects
 * from before this section did it. Only the arrows of the map and the subdomain use ids.
 */

export const EMPTY_DOMAIN_MODEL: DomainModel = {
  subdomains: [],
  contexts: [],
  externalSystems: [],
  relations: [],
  glossary: [],
  stateMachines: []
};

/** The items with an empty text where a required one is missing. */
const withTexts = <T, K extends keyof T>(items: T[] | undefined, ...required: K[]): T[] =>
  (items || []).map(item => ({ ...item, ...Object.fromEntries(required.map(key => [key, item[key] ?? ''])) }));

/** A file edited by hand or by an older version may bring only some of the lists, or items without a required text. */
export const withDomainLists = (model: Partial<DomainModel> | undefined): DomainModel | undefined =>
  model && {
    subdomains: withTexts(model.subdomains, 'name'),
    contexts: withTexts(model.contexts, 'name'),
    externalSystems: withTexts(model.externalSystems, 'name'),
    relations: withTexts(model.relations, 'supplierId', 'consumerId'),
    glossary: withTexts(model.glossary, 'term'),
    stateMachines: withTexts(model.stateMachines, 'entity').map(machine => ({
      ...machine,
      states: withTexts(machine.states, 'name'),
      // `null` in the file also means that the entity is born with the transition
      transitions: withTexts(machine.transitions, 'to', 'event').map(transition => ({ ...transition, from: transition.from || undefined }))
    })),
    ...(model.contextPlan && {
      contextPlan: {
        groups: (model.contextPlan.groups || []).map(group => ({ ...group, conceptIds: group.conceptIds || [] })),
        comparisons: (model.contextPlan.comparisons || []).filter(({ groupIds }) => groupIds?.length === 2)
      }
    })
  };

export const newId = (prefix: string): string => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const plain = (text: string | undefined): string => (text || '').trim().toLowerCase();
const same = (a: string | undefined, b: string | undefined): boolean => plain(a) === plain(b);
const isFilled = (text: string | undefined): boolean => plain(text) !== '';

export const SUBDOMAIN_TYPES: { value: SubdomainType; hint: string }[] = [
  { value: 'Principal', hint: 'onde estão as regras próprias deste negócio, o que o diferencia' },
  { value: 'De suporte', hint: 'necessário para o principal, mas sem regra que diferencie' },
  { value: 'Genérico', hint: 'igual em qualquer sistema, como login e envio de e-mail' }
];

export const TEAM_RELATIONS: { value: TeamRelation; hint: string }[] = [
  { value: 'Cliente e fornecedor', hint: 'os dois lados são da casa, e quem usa pode pedir' },
  { value: 'Conformista', hint: 'quem usa aceita o modelo do outro como ele vem' },
  { value: 'Parceria', hint: 'os dois times planejam e entregam juntos' },
  { value: 'Kernel compartilhado', hint: 'os dois dividem um pedaço do modelo e só o mudam juntos' }
];

export const BOUNDARY_FORMS: { value: BoundaryForm; hint: string }[] = [
  { value: 'Camada anticorrupção', hint: 'quem usa traduz o que chega, e os termos de fora não entram no modelo dele' },
  { value: 'Linguagem publicada', hint: 'quem fornece publica um formato documentado e com versão' },
  { value: 'Serviço de host aberto', hint: 'quem fornece abre uma porta única, a mesma para todos os que usam' }
];

export const RELATION_CHANNELS: { value: RelationChannel; hint: string }[] = [
  { value: 'Pergunta', hint: 'quem usa pergunta, por uma fachada' },
  { value: 'Aviso', hint: 'quem fornece avisa, por um evento' }
];

/* ------------------------------------------------------------------ *
 * Contexts
 * ------------------------------------------------------------------ */

/** The strong yellow is left out: it is used in class to point at something. */
export const CONTEXT_COLORS = ['Laranja', 'Verde', 'Azul', 'Rosa', 'Roxo', 'Ciano', 'Lima', 'Amarelo claro', 'Vermelho', 'Cinza'].map(
  name => CLASS_FILL_PRESETS.find(preset => preset.name === name)!
);

const nextColor = (contexts: BoundedContext[]): string => {
  const timesUsed = (color: string): number => contexts.filter(context => normalizeClassFill(context.color) === color).length;
  return CONTEXT_COLORS.reduce((best, { value }) => (timesUsed(value) < timesUsed(best) ? value : best), CONTEXT_COLORS[0].value);
};

export const findContext = (model: DomainModel | undefined, name: string | undefined): BoundedContext | undefined =>
  isFilled(name) ? model?.contexts.find(context => same(context.name, name)) : undefined;

const withoutRepeated = (names: string[]): string[] => names.filter((name, i) => names.findIndex(other => same(other, name)) === i);

type ContextReaders = Pick<Project, 'domainConcepts' | 'useCases' | 'classDiagram' | 'domainModel'> & Partial<Pick<Project, 'requirementsDoc' | 'conceptualModel'>>;

/** Of both drawings: the conceptual model stays when the class diagram grows from it. */
const drawnClassesOf = ({ conceptualModel, classDiagram }: Partial<Pick<Project, 'conceptualModel' | 'classDiagram'>>): DiagramNode[] => [
  ...(conceptualModel?.nodes || []),
  ...(classDiagram?.nodes || [])
];

const requirementsOf = ({ requirementsDoc }: ContextReaders): FunctionalRequirement[] =>
  (requirementsDoc?.functionalCategories || []).flatMap(category => category.requirements || []);

/** Everything that says which context it belongs to. */
const contextNamesInUse = (project: ContextReaders): string[] => {
  const { domainConcepts, useCases, domainModel } = project;
  const names = [
    ...(domainConcepts || []),
    ...requirementsOf(project),
    ...(useCases || []),
    ...drawnClassesOf(project),
    ...(domainModel?.glossary || []),
    ...(domainModel?.stateMachines || [])
  ]
    .map(item => (item.context || '').trim())
    .filter(Boolean);
  return withoutRepeated(names);
};

/** Contexts typed before this section existed, or whose registration was deleted. */
export const unregisteredContexts = (project: ContextReaders): string[] =>
  contextNamesInUse(project).filter(name => !findContext(project.domainModel, name));

/** What a picker offers: the registered contexts and the ones in use. */
export const contextOptions = (project: ContextReaders): string[] => [
  ...withoutRepeated((project.domainModel?.contexts || []).map(context => context.name).filter(isFilled)),
  ...unregisteredContexts(project)
];

/** Classes painted by area before this section existed keep their colour: the context takes the most common one. */
const colorInUse = (project: ContextReaders, name: string): string | undefined => {
  const concepts = (project.domainConcepts || []).filter(concept => same(concept.context, name)).map(concept => suggestCodeName(concept.name));
  const colors = drawnClassesOf(project)
    .filter(node => same(node.context, name) || (!isFilled(node.context) && concepts.some(label => same(label, node.label))))
    .map(node => normalizeClassFill(node.fillColor))
    .filter((color): color is string => !!color);
  const count = (color: string): number => colors.filter(other => other === color).length;
  return colors.reduce<string | undefined>((best, color) => (best === undefined || count(color) > count(best) ? color : best), undefined);
};

/** Registers a context, or returns the SAME model when there is one with that name. */
export const addContext = (model: DomainModel, name: string, project?: ContextReaders): DomainModel => {
  if (!isFilled(name) || findContext(model, name)) return model;
  const inUse = project && colorInUse(project, name);
  const isFree = inUse && !model.contexts.some(context => normalizeClassFill(context.color) === inUse);
  return {
    ...model,
    contexts: [...model.contexts, { id: newId('ctx'), name: name.trim(), color: isFree ? inUse : nextColor(model.contexts) }]
  };
};

/** Refuses an empty name and one that is taken: two contexts with one name would become one. */
export const renameContext = (model: DomainModel, id: string, name: string): DomainModel => {
  const owner = findContext(model, name);
  if (!isFilled(name) || (owner && owner.id !== id)) return model;
  const renamed = model.contexts.find(context => context.id === id);
  // The subdomain was born with the name of the context (`nameCluster`): while nobody renames it, the two go together
  const isTwin = ({ id: subdomainId, name: other }: Subdomain): boolean =>
    !!renamed && subdomainId === renamed.subdomainId && same(other, renamed.name) && model.contexts.filter(context => context.subdomainId === subdomainId).length === 1;
  return {
    ...model,
    contexts: model.contexts.map(context => (context.id === id ? { ...context, name: name.trim() } : context)),
    subdomains: model.subdomains.map(subdomain => (isTwin(subdomain) ? { ...subdomain, name: name.trim() } : subdomain))
  };
};

const withoutRelationsOf = (relations: ContextRelation[], id: string): ContextRelation[] =>
  relations.filter(relation => relation.supplierId !== id && relation.consumerId !== id);

/** Whoever pointed to it keeps the name, and `contextIssues` says that the name has no registration. */
export const removeContext = (model: DomainModel, id: string): DomainModel => ({
  ...model,
  contexts: model.contexts.filter(context => context.id !== id),
  relations: withoutRelationsOf(model.relations, id)
});

export const removeExternalSystem = (model: DomainModel, id: string): DomainModel => ({
  ...model,
  externalSystems: model.externalSystems.filter(system => system.id !== id),
  relations: withoutRelationsOf(model.relations, id)
});

export const removeSubdomain = (model: DomainModel, id: string): DomainModel => ({
  ...model,
  subdomains: model.subdomains.filter(subdomain => subdomain.id !== id),
  contexts: model.contexts.map(context => (context.subdomainId === id ? { ...context, subdomainId: undefined } : context))
});

/**
 * Concepts, reports, use cases, classes, terms and state machines point to a context by name, so a renamed one takes them along.
 * Not when two contexts had that name (only an imported file brings them): they may be of the other one.
 */
export const followContextNames = (project: ContextReaders, changed: DomainModel): Partial<Project> => {
  const known = project.domainModel?.contexts || [];
  const renamed = known.flatMap(before => {
    const after = changed.contexts.find(context => context.id === before.id);
    const isSharedName = known.some(context => context.id !== before.id && same(context.name, before.name));
    return after && after.name !== before.name && !isSharedName ? [{ from: before.name, to: after.name }] : [];
  });
  if (renamed.length === 0) return {};

  const follow = <T extends { context?: string }>(items: T[]): T[] => {
    let hasChanged = false;
    const followed = items.map(item => {
      const match = renamed.find(({ from }) => isFilled(item.context) && same(item.context, from));
      if (!match) return item;
      hasChanged = true;
      return { ...item, context: match.to };
    });
    return hasChanged ? followed : items;
  };
  return {
    domainModel: { ...changed, glossary: follow(changed.glossary), stateMachines: follow(changed.stateMachines) },
    domainConcepts: project.domainConcepts && follow(project.domainConcepts),
    useCases: follow(project.useCases || []),
    requirementsDoc: project.requirementsDoc && {
      ...project.requirementsDoc,
      functionalCategories: (project.requirementsDoc.functionalCategories || []).map(category => ({ ...category, requirements: follow(category.requirements || []) }))
    },
    ...(project.conceptualModel && { conceptualModel: { ...project.conceptualModel, nodes: follow(project.conceptualModel.nodes || []) } }),
    classDiagram: project.classDiagram && { ...project.classDiagram, nodes: follow(project.classDiagram.nodes || []) }
  };
};

/** A renamed concept takes along its term and its state machine. The SAME model comes back when nothing changed. */
export const followConceptTerms = (model: DomainModel | undefined, before: DomainConcept[] = [], after: DomainConcept[] = []): DomainModel | undefined => {
  if (!model) return model;
  const renamed = before.flatMap(({ id, name }) => {
    const concept = after.find(other => other.id === id);
    return concept && concept.name !== name && !after.some(other => other.id !== id && same(other.name, name)) ? [{ from: name, to: concept.name }] : [];
  });
  const newNameOf = (name: string): string | undefined => renamed.find(({ from }) => same(from, name))?.to;
  if (![...model.glossary.map(term => term.term), ...model.stateMachines.map(machine => machine.entity)].some(newNameOf)) return model;
  return {
    ...model,
    glossary: model.glossary.map(term => ({ ...term, term: newNameOf(term.term) ?? term.term })),
    stateMachines: model.stateMachines.map(machine => ({ ...machine, entity: newNameOf(machine.entity) ?? machine.entity }))
  };
};

/** The colour a class takes from its context. Undefined for a context without registration: the class keeps its own. */
export const colorOfContext = (model: DomainModel | undefined, name: string | undefined): string | undefined =>
  normalizeClassFill(findContext(model, name)?.color);

/** The class diagram with the colours of the contexts. For drawing only: never write it back. */
export const paintByContext = (diagram: DiagramData, model: DomainModel | undefined): DiagramData => {
  const isPainted = (diagram?.nodes || []).some(node => colorOfContext(model, node.context));
  return isPainted
    ? { ...diagram, nodes: diagram.nodes.map(node => ({ ...node, fillColor: colorOfContext(model, node.context) ?? node.fillColor })) }
    : diagram;
};

const verb = (items: unknown[], one: string, many: string): string => (items.length > 1 ? many : one);

export const contextIssues = (project: ContextReaders): string[] => {
  const model = project.domainModel || EMPTY_DOMAIN_MODEL;
  const issues: string[] = [];
  const unregistered = unregisteredContexts(project);
  if (unregistered.length > 0) {
    issues.push(`${listOf(unregistered)} ${verb(unregistered, 'é usado como contexto e não está', 'são usados como contexto e não estão')} na lista de contextos.`);
  }
  if (model.contexts.length === 0) return issues;

  const homeless = (project.domainConcepts || []).filter(concept => !isFilled(concept.context)).map(concept => concept.name);
  if (homeless.length > 0) issues.push(`Falta o contexto de ${listOf(homeless)}: ponha num grupo, no passo 1, e dê nome a ele, no passo 3.`);

  const reports = (project.requirementsDoc?.functionalCategories || [])
    .filter(category => isReportCategory(category.name))
    .flatMap(category => category.requirements || [])
    .filter(report => !isFilled(report.context) && !report.postponed)
    .map(report => report.name);
  if (reports.length > 0) issues.push(`Diga o contexto ${verb(reports, 'do relatório', 'dos relatórios')} ${listOf(reports)}, em Classes e relatórios.`);

  const names = (contexts: BoundedContext[]): string => listOf(contexts.map(context => context.name));
  const withoutSubdomain = model.contexts.filter(context => !model.subdomains.some(subdomain => subdomain.id === context.subdomainId));
  if (withoutSubdomain.length > 0) issues.push(`Diga a que subdomínio ${verb(withoutSubdomain, 'atende', 'atendem')} ${names(withoutSubdomain)}.`);
  const withoutOwned = model.contexts.filter(context => !isFilled(context.owns));
  if (withoutOwned.length > 0) issues.push(`Escreva o que ${names(withoutOwned)} ${verb(withoutOwned, 'possui', 'possuem')}.`);
  const withoutLimit = model.contexts.filter(context => !isFilled(context.doesNotOwn));
  if (withoutLimit.length > 0) issues.push(`Escreva o que ${names(withoutLimit)} não ${verb(withoutLimit, 'possui', 'possuem')}: é isso que marca a fronteira.`);
  const { useCases, domainConcepts } = project;
  const empty = model.contexts.filter(
    context => ![...(domainConcepts || []), ...requirementsOf(project), ...(useCases || []), ...drawnClassesOf(project)].some(item => same(item.context, context.name))
  );
  if (empty.length > 0) issues.push(`Nenhum conceito, caso de uso ou classe é de ${names(empty)} ainda.`);

  const untyped = model.subdomains.filter(subdomain => !subdomain.type).map(subdomain => subdomain.name);
  if (untyped.length > 0) issues.push(`Classifique ${listOf(untyped)}: principal, de suporte ou genérico.`);
  const unjustified = model.subdomains.filter(subdomain => subdomain.type && !isFilled(subdomain.justification)).map(subdomain => subdomain.name);
  if (unjustified.length > 0) issues.push(`Justifique a classificação de ${listOf(unjustified)}.`);
  if (model.subdomains.length > 0 && untyped.length === 0 && !model.subdomains.some(subdomain => subdomain.type === 'Principal')) {
    issues.push('Nenhum subdomínio é o principal: em qual deles está o que diferencia este sistema?');
  }
  return issues;
};

/* ------------------------------------------------------------------ *
 * Context map
 * ------------------------------------------------------------------ */

export const nameOnMap = (model: DomainModel, id: string): string =>
  [...model.contexts, ...model.externalSystems].find(item => item.id === id)?.name || '?';

export const relationTitle = (model: DomainModel, relation: Pick<ContextRelation, 'supplierId' | 'consumerId'>): string =>
  `${nameOnMap(model, relation.supplierId)} → ${nameOnMap(model, relation.consumerId)}`;

export interface RelationHint {
  supplierId: string;
  consumerId: string;
  /** Why the drawings ask for it, in the words the student reads. */
  evidence: string;
}

const isOne = (multiplicity: string | undefined): boolean => /^(0\.\.)?1$/.test((multiplicity || '').trim());

/**
 * Links the class diagram and the conceptual model show between two contexts and the map does not have: a copy of the id of a class of the other
 * context, or a line between them. Only that they exist: which kind of link it is, the student decides. Use cases do not
 * count, because "avisar o aluno" extending "receber exemplares" says nothing about which context supplies.
 */
export const relationHints = ({
  domainModel: model,
  conceptualModel,
  classDiagram
}: Pick<Project, 'domainModel' | 'classDiagram'> & Partial<Pick<Project, 'conceptualModel'>>): RelationHint[] => {
  if (!model) return [];
  const hints: RelationHint[] = [];
  const add = (supplier: BoundedContext, consumer: BoundedContext, evidence: string) => {
    const isKnown = [...model.relations, ...hints].some(
      ({ supplierId, consumerId }) =>
        (supplierId === supplier.id && consumerId === consumer.id) || (supplierId === consumer.id && consumerId === supplier.id)
    );
    if (supplier.id !== consumer.id && !isKnown) hints.push({ supplierId: supplier.id, consumerId: consumer.id, evidence });
  };

  // The class diagram first: its arrows say better which side is the supplier
  [classDiagram, conceptualModel].forEach(diagram => {
    const nodes = (diagram?.nodes || []).flatMap(node => {
      const context = findContext(model, node.context);
      return context ? [{ node, context }] : [];
    });
    nodes.forEach(({ node, context }) =>
      (node.attributes || []).forEach(attribute => {
        const owner = nodes.find(
          other => other.context.id !== context.id && new RegExp(`^${other.node.label.replace(/[^\p{L}\p{N}_]/gu, '')}Ids?$`, 'iu').test(attribute.name)
        );
        if (owner) add(owner.context, context, `${node.label} guarda ${attribute.name}`);
      })
    );
    (diagram?.edges || []).forEach(edge => {
      const source = nodes.find(({ node }) => node.id === edge.sourceNodeId);
      const target = nodes.find(({ node }) => node.id === edge.targetNodeId);
      if (!source || !target) return;
      // The class on the "1" end is the one the other side points to
      const isTargetPointedTo = isOne(edge.targetMultiplicity) && !isOne(edge.sourceMultiplicity);
      const [supplier, consumer] = isTargetPointedTo ? [target, source] : [source, target];
      add(supplier.context, consumer.context, `há uma linha entre ${source.node.label} e ${target.node.label}`);
    });
  });
  return hints;
};

/**
 * Who asks depends on the other to go on. A notice does not count: the module that tells may declare the interface of what
 * it tells, and the other one implements it, so the notice can go against the question without closing a circle.
 */
const callOf = ({ supplierId, consumerId, channel }: ContextRelation): [string, string][] =>
  channel === 'Pergunta' && supplierId !== consumerId ? [[consumerId, supplierId]] : [];

/** The shortest way from a context back to itself along the questions, or nothing. The first context comes only at the start. */
const circleFrom = (start: string, calls: [string, string][]): string[] => {
  const paths = [[start]];
  const seen = new Set<string>();
  for (const path of paths) {
    for (const [from, to] of calls) {
      if (from !== path[path.length - 1]) continue;
      if (to === start) return path;
      if (seen.has(to)) continue;
      seen.add(to);
      paths.push([...path, to]);
    }
  }
  return [];
};

/** Circles that share a context come one at a time: turning an arrow of the first often undoes the others. */
const circleIssues = (model: DomainModel): string[] => {
  const calls = model.relations.flatMap(callOf).filter(ends => ends.every(id => model.contexts.some(context => context.id === id)));
  const told = new Set<string>();
  return model.contexts.flatMap(({ id }) => {
    const circle = circleFrom(id, calls);
    if (circle.length === 0 || circle.some(member => told.has(member))) return [];
    circle.forEach(member => told.add(member));
    const names = circle.map(member => nameOnMap(model, member));
    const problem =
      circle.length === 2
        ? `${listOf(names)} perguntam um ao outro, e assim nenhum dos dois módulos funciona sozinho.`
        : `As perguntas dão a volta em ${[...names, names[0]].join(' → ')}, e assim nenhum desses módulos funciona sozinho.`;
    return [`${problem} Troque uma das perguntas por um aviso, ou reveja a fronteira no passo 2.`];
  });
};

/** Two contexts of the same team start as customer and supplier. With a system from outside, how they get along is a decision. */
export const newRelation = (model: DomainModel, supplierId: string, consumerId: string, reason?: string): ContextRelation => {
  const isOurs = [supplierId, consumerId].every(id => model.contexts.some(context => context.id === id));
  return { id: newId('rel'), supplierId, consumerId, reason, ...(isOurs && { teams: 'Cliente e fornecedor' as const }) };
};

export const mapIssues = (model: DomainModel): string[] => {
  const issues: string[] = [];
  model.relations.forEach(relation => {
    const title = relationTitle(model, relation);
    if (!relation.teams && !relation.form) issues.push(`${title}: diga como os times se combinam ou de que forma o modelo atravessa a fronteira.`);
    if (relation.teams === 'Conformista' && relation.form === 'Camada anticorrupção') {
      issues.push(`${title}: o conformista aceita o modelo como vem, e a camada anticorrupção o traduz. Escolha um dos dois.`);
    }
    if (!isFilled(relation.passes)) issues.push(`${title}: diga o que passa pela ligação.`);
    // How an outside system talks is its own business; between two of ours, it is what tells who depends on whom
    const isOurs = [relation.supplierId, relation.consumerId].every(id => model.contexts.some(context => context.id === id));
    if (isOurs && !relation.channel) issues.push(`${title}: diga se é pergunta (quem usa vai buscar) ou aviso (quem fornece conta o que aconteceu).`);
  });
  issues.push(...circleIssues(model));
  const isLoose = ({ id }: { id: string }): boolean => !model.relations.some(relation => relation.supplierId === id || relation.consumerId === id);
  const looseContexts = model.contexts.length > 1 ? model.contexts.filter(isLoose).map(context => context.name) : [];
  if (looseContexts.length > 0) {
    issues.push(`${listOf(looseContexts)} ${verb(looseContexts, 'não se liga', 'não se ligam')} a ninguém: confira se é isso mesmo.`);
  }
  const looseSystems = model.externalSystems.filter(isLoose).map(system => system.name);
  if (looseSystems.length > 0) issues.push(`Ligue ${listOf(looseSystems)} ao contexto que usa ou que alimenta esse sistema.`);
  return issues;
};

/* ------------------------------------------------------------------ *
 * Ubiquitous language
 * ------------------------------------------------------------------ */

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // "E-mail" is one word in the code: Email
    .replace(/(\p{L})-(?=\p{L})/gu, '$1')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);

/** "Código de barras" becomes CodigoDeBarras. An operation (incluirEmprestimo) is up to the student. */
export const suggestCodeName = (term: string): string =>
  wordsOf(term).map(word => word[0].toUpperCase() + (word === word.toUpperCase() && word.length > 1 ? word.slice(1).toLowerCase() : word.slice(1))).join('');

/**
 * The situations the student already wrote in the fields of the concept ("Situação: aberta, encerrada"), without the ones
 * the drawing has.
 */
export const situationsToBring = ({ requirementsDoc }: Pick<Project, 'requirementsDoc'>, { entity, states }: Pick<StateMachine, 'entity' | 'states'>): string[] => {
  const known = states.map(({ name }) => suggestCodeName(name).toLowerCase());
  return (requirementsDoc?.functionalCategories || [])
    .flatMap(category => Object.entries(category.conceptFields || {}))
    .filter(([concept]) => same(suggestCodeName(concept), suggestCodeName(entity)))
    .flatMap(([, fields]) => fields || [])
    .filter(({ name, type }) => type.startsWith('select') && /^(situa|status|estado)/i.test(name.trim()))
    .flatMap(({ options }) => (options || '').split(','))
    .map(option => option.trim())
    .filter((option, index, all) => !!option && all.indexOf(option) === index && !known.includes(suggestCodeName(option).toLowerCase()));
};

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
/** "Data prevista" becomes dataPrevista. */
export const suggestAttributeName = (field: string): string => lowerFirst(suggestCodeName(field));

/** One term for each concept that has none. The meaning is the description of the concept, when there is one. */
export const termsFromConcepts = ({ domainConcepts, domainModel }: Pick<Project, 'domainConcepts' | 'domainModel'>): GlossaryTerm[] =>
  (domainConcepts || [])
    .filter(concept => isFilled(concept.name) && !(domainModel?.glossary || []).some(term => same(term.term, concept.name)))
    .map(concept => ({
      id: newId('term'),
      term: concept.name.trim(),
      context: concept.context?.trim() || undefined,
      meaning: concept.description?.trim() || undefined,
      codeName: suggestCodeName(concept.name)
    }));

/** The name the student chose for the concept in the code. */
export const codeNameOf = (concept: { name: string; context?: string }, model: DomainModel | undefined): string => {
  const terms = (model?.glossary || []).filter(term => same(term.term, concept.name) && isFilled(term.codeName));
  const term = terms.find(({ context }) => same(context, concept.context)) ?? terms[0];
  return term?.codeName?.trim() || suggestCodeName(concept.name);
};

const groupsOf = (terms: GlossaryTerm[], keyOf: (term: GlossaryTerm) => string): GlossaryTerm[][] => {
  const groups = new Map<string, GlossaryTerm[]>();
  terms.forEach(term => groups.set(keyOf(term), [...(groups.get(keyOf(term)) || []), term]));
  return [...groups.values()].filter(group => group.length > 1);
};

export const glossaryIssues = ({ domainConcepts, domainModel }: Pick<Project, 'domainConcepts' | 'domainModel'>): string[] => {
  const glossary = (domainModel?.glossary || []).filter(term => isFilled(term.term));
  if (glossary.length === 0) return [];
  const issues: string[] = [];
  const namesWhere = (isLoose: (term: GlossaryTerm) => boolean): string[] => glossary.filter(isLoose).map(term => term.term);
  const missing = (domainConcepts || []).filter(concept => !glossary.some(term => same(term.term, concept.name))).map(concept => concept.name);
  if (missing.length > 0) issues.push(`${listOf(missing)} ${verb(missing, 'é conceito e não tem', 'são conceitos e não têm')} termo aqui.`);
  const withoutContext = namesWhere(term => !isFilled(term.context));
  if (withoutContext.length > 0) issues.push(`Diga em que contexto ${verb(withoutContext, 'vale', 'valem')} ${listOf(withoutContext)}.`);
  const withoutMeaning = namesWhere(term => !isFilled(term.meaning));
  if (withoutMeaning.length > 0) issues.push(`Escreva o significado de ${listOf(withoutMeaning)}.`);
  const withoutCode = namesWhere(term => !isFilled(term.codeName));
  if (withoutCode.length > 0) issues.push(`Dê a ${listOf(withoutCode)} um nome no código.`);
  const invalid = glossary.filter(term => isFilled(term.codeName) && !/^[A-Za-z][A-Za-z0-9]*$/.test(term.codeName!.trim())).map(term => term.codeName!.trim());
  if (invalid.length > 0) issues.push(`O nome no código não leva acento, espaço nem hífen: ${listOf(invalid)}.`);

  const inContext = (term: GlossaryTerm): string => (isFilled(term.context) ? ` em ${term.context!.trim()}` : '');
  groupsOf(glossary, term => `${plain(term.context)}|${plain(term.term)}`).forEach(([term]) =>
    issues.push(`${term.term} aparece mais de uma vez${inContext(term)}: num contexto, cada palavra tem um significado só.`)
  );
  groupsOf(glossary.filter(term => isFilled(term.codeName)), term => `${plain(term.context)}|${plain(term.codeName)}`)
    .filter(group => new Set(group.map(term => plain(term.term))).size > 1)
    .forEach(group =>
      issues.push(`${listOf(group.map(term => term.term))} têm o mesmo nome no código${inContext(group[0])}: fique com um termo e anote o outro em "não usar".`)
    );
  return issues;
};

/* ------------------------------------------------------------------ *
 * States
 * ------------------------------------------------------------------ */

export const stateName = (machine: StateMachine, id: string | undefined): string =>
  id === undefined ? 'início' : machine.states.find(state => state.id === id)?.name || '?';

/** Nothing leaves a final state. A state nobody reaches is not final, it is loose. */
export const isFinalState = (machine: StateMachine, id: string): boolean =>
  machine.transitions.some(transition => transition.to === id) && !machine.transitions.some(transition => transition.from === id);

export const removeState = (machine: StateMachine, id: string): StateMachine => ({
  ...machine,
  states: machine.states.filter(state => state.id !== id),
  transitions: machine.transitions.filter(transition => transition.from !== id && transition.to !== id)
});

export const stateIssues = (machine: StateMachine, doc?: Project['requirementsDoc']): string[] => {
  const { states, transitions } = machine;
  if (states.length === 0) return ['Escreva os estados pelos quais a entidade passa.'];
  const issues: string[] = [];
  if (!transitions.some(transition => transition.from === undefined)) {
    issues.push('Falta a transição que sai do início: em que estado a entidade nasce, e o que a cria?');
  }
  const reached = new Set<string>();
  const visit = (id: string) => {
    if (reached.has(id)) return;
    reached.add(id);
    transitions.filter(transition => transition.from === id).forEach(transition => visit(transition.to));
  };
  transitions.filter(transition => transition.from === undefined).forEach(transition => visit(transition.to));
  const unreachable = reached.size > 0 ? states.filter(state => !reached.has(state.id)).map(state => state.name) : [];
  if (unreachable.length > 0) issues.push(`Nenhum caminho chega a ${listOf(unreachable)}.`);

  const withoutEvent = transitions.filter(transition => !isFilled(transition.event));
  withoutEvent.forEach(({ from, to }) => issues.push(`${stateName(machine, from)} → ${stateName(machine, to)}: diga o que provoca a mudança.`));
  const byEvent = new Map<string, typeof transitions>();
  transitions
    .filter(transition => isFilled(transition.event))
    .forEach(transition => {
      const key = `${transition.from ?? ''}|${plain(transition.event)}`;
      byEvent.set(key, [...(byEvent.get(key) || []), transition]);
    });
  byEvent.forEach(group => {
    if (group.length > 1 && group.some(transition => !isFilled(transition.condition))) {
      issues.push(`De ${stateName(machine, group[0].from)}, "${group[0].event.trim()}" leva a mais de um lugar: escreva a condição de cada caminho.`);
    }
  });
  if (doc?.businessRules) {
    const known = new Set(doc.businessRules.map(rule => rule.id));
    const missing = [...new Set(transitions.flatMap(transition => citedRules(transition.rules)))].filter(id => !known.has(id));
    if (missing.length > 0) issues.push(`${listOf(missing)} não ${verb(missing, 'está', 'estão')} nas Regras de Negócio do Documento de Requisitos.`);
  }
  return issues;
};
