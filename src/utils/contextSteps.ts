import type {
  BoundedContext,
  ContextComparison,
  ContextGroup,
  ContextPlan,
  DiagramData,
  DiagramNode,
  DomainConcept,
  FunctionalRequirement,
  Project,
  UseCase
} from '../types/project';
import { listOf } from './businessRules.ts';
import { conceptualOf } from './conceptualModel.ts';
import {
  addContext,
  codeNameOf,
  EMPTY_DOMAIN_MODEL,
  findContext,
  mapIssues,
  newId,
  relationHints,
  type RelationHint
} from './domainModel.ts';
import { mentions } from './glossaryWords.ts';
import { nameKey } from './mermaid/mermaidText.ts';
import { isOfConcept } from './requirementPlan.ts';
import { isReportCategory } from './requirementsUtils.ts';

/**
 * How the bounded contexts are found, in four steps: group the concepts around each event, compare the groups that
 * touch by the four clues of chapter 1, name what is left and link it. The answers are the student's. What the project
 * already says (lines of the conceptual model, rules and actors of the requirements) only comes as evidence.
 *
 * The context of a concept is written here and nowhere else: every change of the plan goes through `changePlan`.
 */

const isFilled = (text: string | undefined): boolean => !!text?.trim();
const unique = <T>(items: T[]): T[] => [...new Set(items)];
const conceptsOf = (project: Project): DomainConcept[] => project.domainConcepts || [];

/* ------------------------------------------------------------------ *
 * What the project already says about each concept
 * ------------------------------------------------------------------ */

/** The same project is read for every pair of groups at each click. A change makes another project, so what was read holds. */
const remembered = <T>(read: (project: Project) => T): ((project: Project) => T) => {
  const known = new WeakMap<Project, { value: T }>();
  return project => {
    const found = known.get(project) ?? { value: read(project) };
    known.set(project, found);
    return found.value;
  };
};

const requirementsOf = ({ requirementsDoc }: Project): FunctionalRequirement[] =>
  (requirementsDoc?.functionalCategories || []).filter(category => !isReportCategory(category.name)).flatMap(category => category.requirements || []);

const requirementsByConcept = remembered(project => {
  const requirements = requirementsOf(project);
  return new Map(conceptsOf(project).map(({ id, name }) => [id, requirements.filter(requirement => isOfConcept(requirement, name))]));
});
const requirementsOfConcept = (project: Project, { id }: DomainConcept): FunctionalRequirement[] => requirementsByConcept(project).get(id) ?? [];

const conceptsIn = (textOf: (requirement: FunctionalRequirement) => string) =>
  remembered(
    project => new Map(requirementsOf(project).map(requirement => [requirement, new Set(conceptsOf(project).filter(({ name }) => mentions(textOf(requirement), name)).map(({ id }) => id))]))
  );
const conceptsInName = conceptsIn(({ name }) => name);
/** "Incluir Empréstimo" has one concept in its name. The others are in its purpose: "Registrar a saída de um exemplar para o aluno". */
const conceptsInText = conceptsIn(({ name, purpose }) => `${name}. ${purpose || ''}`);
/** "Receber exemplares" names Exemplar. */
const isNamedIn = (project: Project, { id }: DomainConcept, requirement: FunctionalRequirement): boolean => !!conceptsInName(project).get(requirement)?.has(id);
const isSpokenOfIn = (project: Project, { id }: DomainConcept, requirement: FunctionalRequirement): boolean => !!conceptsInText(project).get(requirement)?.has(id);

/** By its requirement. The use case of a report has none: the context of a report is the student's choice. */
const conceptOfUseCase = (project: Project, { linkedRequirementIds }: UseCase): DomainConcept | undefined => {
  const requirement = requirementsOf(project).find(item => linkedRequirementIds?.includes(item.id));
  return requirement && conceptsOf(project).find(concept => requirementsOfConcept(project, concept).includes(requirement));
};

const rulesOf = (requirements: FunctionalRequirement[]): string[] => unique(requirements.flatMap(({ businessRuleIds }) => businessRuleIds || []));
const actorsOf = (requirements: FunctionalRequirement[]): string[] =>
  unique(requirements.flatMap(({ actor }) => (actor || '').split(',').map(name => name.trim()).filter(Boolean)));

const wordsOfLabel = (label: string): string => label.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');

/** The class of a concept has its name. Undefined for the others (Pedido, in "Aquisição de exemplares"). */
const conceptNamedAs = (project: Project, node: DiagramNode): DomainConcept | undefined =>
  conceptsOf(project).find(concept => [concept.name, codeNameOf(concept, project.domainModel)].some(name => nameKey(name) === nameKey(node.label)));

/** For a class with a name of its own, the concept whose requirements name it the most, when there is only one. */
const conceptThatMentions = (project: Project, node: DiagramNode): DomainConcept | undefined => {
  const counts = conceptsOf(project)
    .map(concept => ({ concept, count: requirementsOfConcept(project, concept).filter(({ name }) => mentions(name, wordsOfLabel(node.label))).length }))
    .sort((a, b) => b.count - a.count);
  return counts[0]?.count > 0 && counts[0].count > (counts[1]?.count ?? 0) ? counts[0].concept : undefined;
};

const classesOf = (project: Project): DiagramNode[] => (conceptualOf(project)?.nodes || []).filter(node => node.type === 'uml_class');

/** The one with the name of the class or, for a class with a name of its own, the one whose requirements name it. */
export const conceptOfClass = (project: Project, node: DiagramNode): DomainConcept | undefined => conceptNamedAs(project, node) ?? conceptThatMentions(project, node);

/** Classes without a concept of the same name: the student says their context, and the tool only suggests it. */
export const classesWithoutConcept = (project: Project): DiagramNode[] => classesOf(project).filter(node => !conceptNamedAs(project, node));

/** The class with the same name in the class diagram goes along, unless it was put in another context there. */
export const placeClass = (project: Project, { id, label, context: before }: DiagramNode, context: string | undefined): Project => {
  const text = (value: string | undefined): string => (value || '').trim().toLowerCase();
  const placeIn = <D extends DiagramData | undefined>(diagram: D): D =>
    diagram && {
      ...diagram,
      nodes: diagram.nodes.map(node => {
        const isTheClass = node.id === id || text(node.label) === text(label);
        // With another context in the other drawing, someone already decided for that one
        const isToFollow = text(node.context) === text(before) || (node.id === id && !text(node.context));
        return isTheClass && isToFollow ? { ...node, context } : node;
      })
    };
  return { ...project, conceptualModel: placeIn(project.conceptualModel), classDiagram: placeIn(project.classDiagram) };
};

interface ConceptLine {
  ends: [string, string];
  /** "Aluno e Emprestimo" */
  text: string;
}

const conceptLines = remembered((project): ConceptLine[] => {
  const owners = new Map(classesOf(project).map(node => [node.id, { node, concept: conceptOfClass(project, node) }]));
  return (conceptualOf(project)?.edges || []).flatMap(({ sourceNodeId, targetNodeId }) => {
    const source = owners.get(sourceNodeId);
    const target = owners.get(targetNodeId);
    if (!source?.concept || !target?.concept || source.concept.id === target.concept.id) return [];
    return [{ ends: [source.concept.id, target.concept.id] as [string, string], text: `${source.node.label} e ${target.node.label}` }];
  });
});

/* ------------------------------------------------------------------ *
 * Step 1: one group for each event
 * ------------------------------------------------------------------ */

export interface Affinity {
  event: DomainConcept;
  points: number;
  /** In the words the student reads: "linha no modelo, RN-02 em comum". */
  reasons: string[];
}

/** How much each event uses a registration, the most used first. Events without a point stay out. */
export const affinitiesOf = (project: Project, concept: DomainConcept): Affinity[] => {
  const lines = conceptLines(project);
  const rules = rulesOf(requirementsOfConcept(project, concept));
  return conceptsOf(project)
    .filter(({ category, id }) => category === 'Processo' && id !== concept.id)
    .map(event => {
      const requirements = requirementsOfConcept(project, event);
      const hasLine = lines.some(({ ends }) => ends.includes(event.id) && ends.includes(concept.id));
      const shared = rulesOf(requirements).filter(id => rules.includes(id));
      const isInName = mentions(event.name, concept.name);
      // "Registrar Entrega do Carro" names Carro only because the event does, and that already counted
      const isNamedByEvent = ({ name }: FunctionalRequirement): boolean => isInName && mentions(name, event.name);
      const naming = requirements.filter(requirement => isNamedIn(project, concept, requirement) && !isNamedByEvent(requirement)).map(({ name }) => `"${name}"`);
      return {
        event,
        // The line is a decision of the student, and says more than the words of a name
        points: (hasLine ? 3 : 0) + (isInName ? 2 : 0) + shared.length + naming.length,
        reasons: [
          hasLine && 'linha no modelo',
          isInName && 'está no nome do evento',
          shared.length > 0 && `${listOf(shared)} em comum`,
          naming.length > 0 && `citado em ${listOf(naming)}`
        ].filter((reason): reason is string => !!reason)
      };
    })
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points);
};

/** One group for each event, with the registrations it uses more than the others do. One that no event uses stays alone. */
export const suggestGroups = (project: Project): ContextGroup[] => {
  const concepts = conceptsOf(project);
  const groups = concepts.filter(({ category }) => category === 'Processo').map(({ id }) => ({ id: newId('grp'), conceptIds: [id] }));
  concepts
    .filter(({ category }) => category === 'Cadastro')
    .forEach(concept => {
      const [best] = affinitiesOf(project, concept);
      const group = best && groups.find(({ conceptIds }) => conceptIds.includes(best.event.id));
      if (group) group.conceptIds.push(concept.id);
      else groups.push({ id: newId('grp'), conceptIds: [concept.id] });
    });
  return groups;
};

/* ------------------------------------------------------------------ *
 * The plan
 * ------------------------------------------------------------------ */

/** The concepts that will be one context: the groups joined by a comparison. */
export interface Cluster {
  groupIds: string[];
  conceptIds: string[];
  context?: BoundedContext;
}

export interface Verdict {
  same: number;
  different: number;
  isTie: boolean;
  /** Undefined while a clue has no answer, or on a tie the team did not decide yet. */
  decision?: 'juntar' | 'separar';
}

/** Three or four clues to one side decide. Two for each side do not: the team decides, and says why. */
export const verdictOf = ({ words, people, rules, records, decision }: ContextComparison): Verdict => {
  const answers = [words, people, rules, records];
  const same = answers.filter(answer => answer === 'igual').length;
  const different = answers.filter(answer => answer === 'muda').length;
  if (same + different < 4) return { same, different, isTie: false };
  if (same === different) return { same, different, isTie: true, decision };
  return { same, different, isTie: false, decision: same > different ? 'juntar' : 'separar' };
};

const joinedGroups = ({ groups, comparisons }: ContextPlan): ContextGroup[][] => {
  const parts = groups.map(group => [group]);
  comparisons
    .filter(comparison => verdictOf(comparison).decision === 'juntar')
    .forEach(({ groupIds: [a, b] }) => {
      const first = parts.find(part => part.some(({ id }) => id === a));
      const second = parts.find(part => part.some(({ id }) => id === b));
      if (!first || !second || first === second) return;
      first.push(...second);
      parts.splice(parts.indexOf(second), 1);
    });
  return parts;
};

const isPair = (a: [string, string], b: [string, string]): boolean => a.every(id => b.includes(id));

/**
 * Each context names one cluster. The group that had the name before the others joined it is the one that keeps it, and a
 * group left alone goes back to the name it had.
 */
const clustersIn = (project: Project, plan: ContextPlan): Cluster[] => {
  const parts = joinedGroups(plan);
  const named = new Map<ContextGroup[], BoundedContext>();
  const nameBy = (contextIdOf: (group: ContextGroup) => string | undefined) =>
    parts.forEach(part => {
      if (named.has(part)) return;
      const taken = [...named.values()];
      const context = part.map(group => project.domainModel?.contexts.find(({ id }) => id === contextIdOf(group))).find(found => found && !taken.includes(found));
      if (context) named.set(part, context);
    });
  nameBy(({ contextId, formerContextId }) => (formerContextId === undefined ? contextId : undefined));
  nameBy(({ contextId }) => contextId);
  nameBy(({ formerContextId }) => formerContextId);
  return parts.map(part => ({ groupIds: part.map(({ id }) => id), conceptIds: part.flatMap(({ conceptIds }) => conceptIds), context: named.get(part) }));
};

/** An empty group goes away. The ones it kept together stay so: one of them takes its comparisons, with the reasons. */
const withoutEmptyGroups = (plan: ContextPlan): ContextPlan =>
  plan.groups
    .filter(({ conceptIds }) => conceptIds.length === 0)
    .reduce(({ groups, comparisons }, { id: goneId }) => {
      const own = comparisons.filter(({ groupIds }) => groupIds.includes(goneId));
      const rest = comparisons.filter(comparison => !own.includes(comparison));
      const otherOf = ({ groupIds: [a, b] }: ContextComparison): string => (a === goneId ? b : a);
      const joined = own.find(comparison => verdictOf(comparison).decision === 'juntar');
      const heirId = joined && otherOf(joined);
      const inherited = own.flatMap((comparison): ContextComparison[] => {
        const otherId = otherOf(comparison);
        if (!heirId || otherId === heirId) return [];
        const groupIds: [string, string] = [heirId, otherId];
        return rest.some(known => isPair(known.groupIds, groupIds) && verdictOf(known).decision) ? [] : [{ ...comparison, groupIds }];
      });
      return {
        groups: groups.filter(({ id }) => id !== goneId),
        comparisons: [...rest.filter(known => !inherited.some(({ groupIds }) => isPair(known.groupIds, groupIds))), ...inherited]
      };
    }, plan);

/**
 * The plan as the project is now: without what was deleted, and with each concept in the group of the context it has. The
 * second part is for a file changed outside the tool, because here the two always change together.
 */
export const planOf = (project: Project): ContextPlan | undefined => {
  const stored = project.domainModel?.contextPlan;
  if (!stored) return undefined;
  const concepts = conceptsOf(project);
  const seen = new Set<string>();
  const known: ContextPlan = {
    ...stored,
    groups: stored.groups.map(group => ({
      ...group,
      conceptIds: group.conceptIds.filter(id => concepts.some(concept => concept.id === id) && !seen.has(id) && seen.add(id))
    }))
  };
  const clusters = clustersIn(project, known);
  let groups = known.groups;
  concepts.forEach(({ id, context: name }) => {
    const context = findContext(project.domainModel, name);
    if (!context || clusters.find(({ conceptIds }) => conceptIds.includes(id))?.context?.id === context.id) return;
    groups = groups.map(group => ({ ...group, conceptIds: group.conceptIds.filter(other => other !== id) }));
    const homeId = clusters.find(cluster => cluster.context?.id === context.id)?.groupIds[0] ?? groups.find(group => group.id === `grp-${context.id}`)?.id;
    if (homeId) groups = groups.map(group => (group.id === homeId ? { ...group, conceptIds: [...group.conceptIds, id] } : group));
    else groups = [...groups, { id: `grp-${context.id}`, conceptIds: [id], contextId: context.id }];
  });
  return withoutEmptyGroups({ groups, comparisons: stored.comparisons.filter(({ groupIds }) => groupIds.every(id => groups.some(group => group.id === id))) });
};

export const clustersOf = (project: Project): Cluster[] => {
  const plan = planOf(project);
  return plan ? clustersIn(project, plan) : [];
};

/** Contexts with concepts: only the groups take them away, and not the map. */
export const contextsInUse = (project: Project): string[] => {
  const inConcepts = conceptsOf(project).map(({ context }) => findContext(project.domainModel, context));
  return unique([...clustersOf(project).map(({ context }) => context), ...inConcepts].flatMap(context => context?.id ?? []));
};

/** Writes the plan and, from it, the context of each concept, of its class, use cases and term, and of its state machine. */
const withPlan = (project: Project, plan: ContextPlan): Project => {
  const model = project.domainModel ?? EMPTY_DOMAIN_MODEL;
  const clusters = clustersIn(project, plan);
  const contextOf = (id: string): string | undefined => clusters.find(({ conceptIds }) => conceptIds.includes(id))?.context?.name;
  const isSame = (a: string | undefined, b: string | undefined): boolean => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
  /** What the student put in another context by hand stays there. */
  const follow = <T extends { context?: string }>(item: T, concept: DomainConcept | undefined): T => {
    if (!concept || (isFilled(item.context) && !isSame(item.context, concept.context))) return item;
    const context = contextOf(concept.id);
    return isSame(item.context, context) ? item : { ...item, context };
  };
  const groupIn = (group: ContextGroup): ContextGroup => {
    const { context, groupIds } = clusters.find(cluster => cluster.groupIds.includes(group.id))!;
    const { formerContextId: known, ...rest } = group;
    const former = known ?? (group.contextId === context?.id ? undefined : group.contextId ?? '');
    return { ...rest, contextId: context?.id, ...(groupIds.length > 1 && former !== undefined && { formerContextId: former }) };
  };
  const followClasses = <D extends DiagramData | undefined>(diagram: D): D =>
    diagram && { ...diagram, nodes: diagram.nodes.map(node => (node.type === 'uml_class' ? follow(node, conceptOfClass(project, node)) : node)) };
  const conceptNamed = (name: string): DomainConcept | undefined => conceptsOf(project).find(concept => isSame(concept.name, name));

  return {
    ...project,
    domainConcepts: conceptsOf(project).map(concept => follow(concept, concept)),
    conceptualModel: followClasses(project.conceptualModel),
    classDiagram: followClasses(project.classDiagram),
    useCases: project.useCases?.map(useCase => follow(useCase, conceptOfUseCase(project, useCase))),
    domainModel: {
      ...model,
      glossary: model.glossary.map(term => follow(term, conceptNamed(term.term))),
      stateMachines: model.stateMachines.map(machine => follow(machine, conceptNamed(machine.entity))),
      contextPlan: { ...plan, groups: plan.groups.map(groupIn) }
    }
  };
};

/** The SAME project comes back when there is no plan yet, or when the change returns the plan as it came. */
const changePlan = (project: Project, change: (plan: ContextPlan) => ContextPlan): Project => {
  const plan = planOf(project);
  const changed = plan && change(plan);
  return !changed || changed === plan ? project : withPlan(project, changed);
};

/** A project that already has contexts starts from them, with one group for each. The others start from the events. */
export const startPlan = (project: Project): Project => {
  const names = unique(conceptsOf(project).flatMap(({ context }) => (isFilled(context) ? [context!.trim()] : [])));
  const domainModel = names.reduce((model, name) => addContext(model, name, project), project.domainModel ?? EMPTY_DOMAIN_MODEL);
  const start = { ...project, domainModel };
  const groups = domainModel.contexts
    .map(context => ({
      id: newId('grp'),
      contextId: context.id,
      conceptIds: conceptsOf(project).filter(concept => findContext(domainModel, concept.context)?.id === context.id).map(({ id }) => id)
    }))
    .filter(({ conceptIds }) => conceptIds.length > 0);
  return withPlan(start, { groups: groups.length > 0 ? groups : suggestGroups(project), comparisons: [] });
};

/** Throws the groups and the answers away. The contexts stay, without concepts, for the student to use again or remove. */
export const restartPlan = (project: Project): Project => withPlan(project, { groups: suggestGroups(project), comparisons: [] });

/** Without a group, the concept starts one of its own. */
export const moveConcept = (project: Project, conceptId: string, groupId?: string): Project =>
  changePlan(project, plan => {
    const from = plan.groups.find(({ conceptIds }) => conceptIds.includes(conceptId));
    if (from && (from.id === groupId || (!groupId && from.conceptIds.length === 1))) return plan;
    const without = plan.groups.map(group => (group === from ? { ...group, conceptIds: group.conceptIds.filter(id => id !== conceptId) } : group));
    const groups = groupId
      ? without.map(group => (group.id === groupId ? { ...group, conceptIds: [...group.conceptIds, conceptId] } : group))
      : [...without, { id: newId('grp'), conceptIds: [conceptId] }];
    return withoutEmptyGroups({ ...plan, groups });
  });

export const answerComparison = (project: Project, groupIds: [string, string], patch: Partial<Omit<ContextComparison, 'groupIds'>>): Project =>
  changePlan(project, plan => {
    const known = plan.comparisons.some(comparison => isPair(comparison.groupIds, groupIds));
    return {
      ...plan,
      comparisons: known
        ? plan.comparisons.map(comparison => (isPair(comparison.groupIds, groupIds) ? { ...comparison, ...patch } : comparison))
        : [...plan.comparisons, { groupIds, ...patch }]
    };
  });

export const removeComparison = (project: Project, groupIds: [string, string]): Project =>
  changePlan(project, plan => ({ ...plan, comparisons: plan.comparisons.filter(comparison => !isPair(comparison.groupIds, groupIds)) }));

/**
 * Gives a cluster its name, which registers the context and a subdomain with the same name. A context without concepts is
 * taken as it is. The SAME project comes back for a name that another cluster has. To rename, see `renameContext`.
 */
export const nameCluster = (project: Project, groupId: string, name: string): Project => {
  const clusters = clustersOf(project);
  const cluster = clusters.find(({ groupIds }) => groupIds.includes(groupId));
  if (!cluster || cluster.context || !isFilled(name)) return project;
  const known = findContext(project.domainModel, name);
  if (known && clusters.some(({ context }) => context?.id === known.id)) return project;

  const registered = addContext(project.domainModel ?? EMPTY_DOMAIN_MODEL, name, project);
  const context = findContext(registered, name)!;
  const subdomain = registered.subdomains.find(({ id, name: other }) => id === context.subdomainId || nameKey(other) === nameKey(name)) ?? { id: newId('sub'), name: name.trim() };
  const domainModel = {
    ...registered,
    subdomains: registered.subdomains.includes(subdomain) ? registered.subdomains : [...registered.subdomains, subdomain],
    contexts: registered.contexts.map(other => (other === context ? { ...other, subdomainId: subdomain.id } : other))
  };
  return changePlan({ ...project, domainModel }, plan => ({
    ...plan,
    groups: plan.groups.map(group => (cluster.groupIds.includes(group.id) ? { ...group, contextId: context.id, formerContextId: undefined } : group))
  }));
};

/* ------------------------------------------------------------------ *
 * Step 2: compare the groups that touch
 * ------------------------------------------------------------------ */

export interface ComparedSide {
  title: string;
  concepts: string[];
  people: string[];
  /** Rules that only this side has. */
  rules: string[];
}

export interface PairFacts {
  groupIds: [string, string];
  sides: [ComparedSide, ComparedSide];
  sharedRules: string[];
  /** Concepts that the requirements of both sides speak of, in the name or in the purpose. */
  sharedWords: string[];
  lines: string[];
  weight: number;
}

const namesOf = (project: Project, ids: string[]): DomainConcept[] => conceptsOf(project).filter(({ id }) => ids.includes(id));

/** The events name a group. One without an event has the name of what it registers. */
export const groupTitle = (project: Project, conceptIds: string[]): string => {
  const concepts = namesOf(project, conceptIds);
  const events = concepts.filter(({ category }) => category === 'Processo');
  return listOf((events.length > 0 ? events : concepts).map(({ name }) => name)) ?? '';
};

/** Two groups that still are apart are compared with everything already joined to each one. */
export const factsOfPair = (project: Project, groupIds: [string, string]): PairFacts => {
  const plan = planOf(project) ?? { groups: [], comparisons: [] };
  const clusters = clustersIn(project, plan);
  const [first, second] = groupIds.map(id => clusters.find(cluster => cluster.groupIds.includes(id)));
  const idsOf = (groupId: string, cluster: Cluster | undefined): string[] =>
    (first === second ? plan.groups.find(({ id }) => id === groupId)?.conceptIds : cluster?.conceptIds) ?? [];
  const ids = [idsOf(groupIds[0], first), idsOf(groupIds[1], second)];
  const requirements = ids.map(side => namesOf(project, side).flatMap(concept => requirementsOfConcept(project, concept)));
  const rules = requirements.map(rulesOf);
  const sharedRules = rules[0].filter(id => rules[1].includes(id));
  const names = (side: number, concept: DomainConcept): boolean => ids[side].includes(concept.id) || requirements[side].some(requirement => isSpokenOfIn(project, concept, requirement));
  const lines = conceptLines(project)
    .filter(({ ends: [a, b] }) => (ids[0].includes(a) && ids[1].includes(b)) || (ids[1].includes(a) && ids[0].includes(b)))
    .map(({ text }) => text);
  const sideOf = (side: number): ComparedSide => ({
    title: (first !== second && [first, second][side]?.context?.name) || groupTitle(project, ids[side]),
    concepts: namesOf(project, ids[side]).map(({ name }) => name),
    people: actorsOf(requirements[side]),
    rules: rules[side].filter(id => !sharedRules.includes(id))
  });
  return {
    groupIds,
    sides: [sideOf(0), sideOf(1)],
    sharedRules,
    sharedWords: conceptsOf(project).filter(concept => names(0, concept) && names(1, concept)).map(({ name }) => name),
    lines: unique(lines),
    weight: 2 * lines.length + sharedRules.length
  };
};

/** Decided comparisons, in the order they were made. */
export const decidedComparisons = (project: Project): ContextComparison[] => (planOf(project)?.comparisons || []).filter(comparison => verdictOf(comparison).decision);

/**
 * What is left to compare: one pair for each two clusters that touch and were not compared yet, the one with the most
 * evidence first. Joining two groups takes several pairs away at once, so the list only makes sense one at a time.
 */
export const pendingPairs = (project: Project): PairFacts[] => {
  const plan = planOf(project);
  if (!plan) return [];
  const clusters = clustersIn(project, plan);
  const between = (a: Cluster, b: Cluster) => ({ groupIds: [x, y] }: { groupIds: [string, string] }): boolean =>
    (a.groupIds.includes(x) && b.groupIds.includes(y)) || (a.groupIds.includes(y) && b.groupIds.includes(x));
  const pairs = clusters.flatMap((a, i) =>
    clusters.slice(i + 1).flatMap(b => {
      const made = plan.comparisons.filter(between(a, b));
      if (made.some(comparison => verdictOf(comparison).decision)) return [];
      const facts = factsOfPair(project, made[0]?.groupIds ?? [a.groupIds[0], b.groupIds[0]]);
      return made.length > 0 || facts.weight > 0 ? [{ facts, isStarted: made.length > 0 }] : [];
    })
  );
  return pairs.sort((a, b) => Number(b.isStarted) - Number(a.isStarted) || b.facts.weight - a.facts.weight).map(({ facts }) => facts);
};

export const comparisonIssues = (project: Project): string[] => {
  const clusters = clustersOf(project);
  return decidedComparisons(project).flatMap(comparison => {
    const { decision, isTie } = verdictOf(comparison);
    const title = listOf(factsOfPair(project, comparison.groupIds).sides.map(side => side.title));
    const isTogether = clusters.some(({ groupIds }) => comparison.groupIds.every(id => groupIds.includes(id)));
    return [
      ...(decision === 'separar' && isTogether ? [`${title} ficaram separados nesta comparação e juntos por causa de outra. Reveja uma das duas.`] : []),
      ...(isTie && !isFilled(comparison.reason) ? [`${title}: as pistas empataram, e a decisão foi da equipe. Escreva o motivo.`] : [])
    ];
  });
};

/* ------------------------------------------------------------------ *
 * Steps 3 and 4: what is still missing
 * ------------------------------------------------------------------ */

export const conceptsWithoutGroup = (project: Project): DomainConcept[] => {
  const plan = planOf(project);
  return conceptsOf(project).filter(({ id }) => !plan?.groups.some(({ conceptIds }) => conceptIds.includes(id)));
};

/** What the classes and the rules show between two contexts and the map does not have. The direction is only a guess. */
export const mapHints = (project: Project): RelationHint[] => {
  const model = project.domainModel;
  if (!model) return [];
  const hints = relationHints(project);
  const reports = (project.requirementsDoc?.functionalCategories || []).filter(category => isReportCategory(category.name)).flatMap(category => category.requirements || []);
  const readers = [
    ...conceptsOf(project).map(concept => ({ context: concept.context, rules: rulesOf(requirementsOfConcept(project, concept)) })),
    ...reports.map(report => ({ context: report.context, rules: report.businessRuleIds || [] }))
  ];
  model.contexts.forEach((supplier, i) =>
    model.contexts.slice(i + 1).forEach(consumer => {
      const isBetween = ({ supplierId, consumerId }: { supplierId: string; consumerId: string }): boolean =>
        [supplierId, consumerId].includes(supplier.id) && [supplierId, consumerId].includes(consumer.id);
      if ([...model.relations, ...hints].some(isBetween)) return;
      const rulesIn = (context: BoundedContext): string[] =>
        unique(readers.filter(reader => findContext(model, reader.context)?.id === context.id).flatMap(({ rules }) => rules));
      const shared = rulesIn(supplier).filter(id => rulesIn(consumer).includes(id));
      if (shared.length > 0) hints.push({ supplierId: supplier.id, consumerId: consumer.id, evidence: `${listOf(shared)} ${shared.length > 1 ? 'valem' : 'vale'} dos dois lados` });
    })
  );
  return hints;
};

/** Which of the four steps are done, for the marks on the bar. */
export const stepsDone = (project: Project): [boolean, boolean, boolean, boolean] => {
  const model = project.domainModel;
  const clusters = clustersOf(project);
  const isGrouped = clusters.length > 0 && conceptsWithoutGroup(project).length === 0;
  // With nothing to compare because no group touches another, the lines of the model are still missing
  const hasAnswers = clusters.length === 1 || decidedComparisons(project).length > 0;
  const isCompared = isGrouped && hasAnswers && pendingPairs(project).length === 0 && comparisonIssues(project).length === 0;
  const isNamed = isGrouped && clusters.every(({ context }) => context && isFilled(context.owns) && isFilled(context.doesNotOwn) && model?.subdomains.find(({ id }) => id === context.subdomainId)?.type);
  return [isGrouped, isCompared, isNamed, isNamed && !!model && (model.relations.length > 0 || model.contexts.length === 1) && mapIssues(model).length === 0];
};
