// The chain concept → requirement → use case → task, in one place. The three generators (requirements,
// use cases, schedule) read the document through these functions, so they always divide it the same way.

import type {
  DomainConcept,
  DomainConceptCategory,
  FunctionalRequirement,
  FunctionalRequirementCategory,
  Project,
  RequirementsDocument,
  ScheduleTask,
  UseCase
} from '../types/project';
import { nextUseCaseNumber } from './acceptanceCriteria.ts';
import { secondaryActorsOf } from './useCaseUtils.ts';
import { isReportCategory, UNNUMBERED } from './requirementsUtils.ts';

const same = (a: string | undefined, b: string | undefined): boolean =>
  (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

/* ------------------------------------------------------------------ *
 * Concept → requirements
 * ------------------------------------------------------------------ */

export interface ConceptOperation {
  /** The verb, which is also how the operation is identified. */
  verb: string;
  purpose: (concept: string) => string;
}

/**
 * The same four operations, with the same names, for registrations and for events: close to the standard menu of TOTVS
 * Protheus, which says Incluir for Inserir. Excluding an event is for one recorded by mistake: it leaves the lists, and the history keeps who did it and why.
 * The names may stay as they are. The student takes out the operations the system does not have and adds what only the
 * business does, like renewing, or cancelling when the record stays in sight as cancelled.
 */
export const CONCEPT_OPERATIONS: Record<DomainConceptCategory, ConceptOperation[]> = {
  Cadastro: [
    { verb: 'Inserir', purpose: c => `Permitir a inserção de ${c}.` },
    { verb: 'Alterar', purpose: c => `Permitir a alteração dos dados de ${c}.` },
    { verb: 'Excluir', purpose: c => `Permitir a exclusão ou a inativação de ${c}.` },
    { verb: 'Visualizar', purpose: c => `Listar ${c}, com filtros, e abrir os dados de um registro na mesma tela.` }
  ],
  Processo: [
    { verb: 'Inserir', purpose: c => `Permitir o registro de ${c}, com a data e quem inseriu.` },
    { verb: 'Alterar', purpose: c => `Permitir a correção dos dados de ${c}.` },
    {
      verb: 'Excluir',
      purpose: c => `Permitir a exclusão de ${c} em caso de lançamento por engano. O histórico guarda quem excluiu, quando e por quê.`
    },
    { verb: 'Visualizar', purpose: c => `Listar ${c}, com filtros, e abrir os dados de um registro na mesma tela.` }
  ]
};

export const newConceptRequirements = (
  concept: string,
  operations: ConceptOperation[],
  actor: string
): FunctionalRequirement[] =>
  operations.map(operation => ({
    id: UNNUMBERED,
    name: `${operation.verb} ${concept}`,
    actor,
    purpose: operation.purpose(concept),
    subConcept: concept,
    linkedUseCaseIds: []
  }));

const isRegistrationCategory = (name: string): boolean => (name || '').toLowerCase().includes('cadastro');
const isProcessCategory = (name: string): boolean => (name || '').toLowerCase().includes('processo');

/** What a subsection holds, by its name. Null when the student named it otherwise ("Segurança"). */
export const conceptCategoryOf = (categoryName: string): DomainConceptCategory | null => {
  if (isRegistrationCategory(categoryName)) return 'Cadastro';
  return isProcessCategory(categoryName) ? 'Processo' : null;
};

/** The last five are what older projects have: their concepts are not generated again. */
const OPERATION_VERBS = ['Inserir', 'Alterar', 'Excluir', 'Visualizar', 'Incluir', 'Remover', 'Consultar', 'Registrar', 'Cancelar'];

/** Belongs to the concept, or was typed by hand with the name the generator would give it. */
export const isOfConcept = (requirement: FunctionalRequirement, concept: string): boolean =>
  same(requirement.subConcept, concept) || OPERATION_VERBS.some(verb => same(requirement.name, `${verb} ${concept}`));

const STANDARD_CATEGORIES = [
  {
    matches: isRegistrationCategory,
    key: 'cadastros',
    name: 'Manutenção de Cadastros',
    description: 'Requisitos para cadastramento e manutenção das entidades mestres.'
  },
  {
    matches: isProcessCategory,
    key: 'processos',
    name: 'Processos de Negócio',
    description: 'Requisitos operacionais para execução dos processos de negócio.'
  },
  {
    matches: isReportCategory,
    key: 'relatorios',
    name: 'Relatórios',
    description: 'Requisitos para geração de relatórios gerenciais e estatísticos.'
  }
];

export const conceptsWithoutRequirements = (current: FunctionalRequirementCategory[], concepts: DomainConcept[]): DomainConcept[] =>
  concepts.filter(({ name }) => !current.some(c => !isReportCategory(c.name) && c.requirements.some(r => isOfConcept(r, name))));

/**
 * Drafts the requirements of each concept. A concept that already has requirements is skipped as a whole:
 * comparing names would bring back the ones the student renamed or deleted.
 */
export const generateConceptRequirements = (
  current: FunctionalRequirementCategory[],
  concepts: DomainConcept[],
  actor: string,
  isWanted: (concept: DomainConcept, verb: string) => boolean = () => true
): { categories: FunctionalRequirementCategory[]; added: number; skipped: string[] } => {
  const withMissing = [...current];
  STANDARD_CATEGORIES.forEach(({ matches, key, name, description }) => {
    if (!withMissing.some(c => matches(c.name))) {
      withMissing.push({ id: `cat-${Date.now()}-${key}`, name, description, requirements: [] });
    }
  });
  const position = (name: string): number => {
    const index = STANDARD_CATEGORIES.findIndex(c => c.matches(name));
    return index < 0 ? STANDARD_CATEGORIES.length : index;
  };
  const sorted = withMissing.sort((a, b) => position(a.name) - position(b.name));

  const pending = conceptsWithoutRequirements(current, concepts);

  const target: Record<DomainConceptCategory, FunctionalRequirementCategory | undefined> = {
    Cadastro: sorted.find(c => isRegistrationCategory(c.name)),
    Processo: sorted.find(c => isProcessCategory(c.name))
  };
  let added = 0;
  const categories = sorted.map(category => {
    const requirements = pending
      .filter(concept => target[concept.category] === category)
      .flatMap(concept =>
        newConceptRequirements(concept.name, CONCEPT_OPERATIONS[concept.category].filter(({ verb }) => isWanted(concept, verb)), actor)
      );
    added += requirements.length;
    return requirements.length === 0 ? category : { ...category, requirements: [...category.requirements, ...requirements] };
  });

  return { categories, added, skipped: concepts.filter(concept => !pending.includes(concept)).map(c => c.name) };
};

/* ------------------------------------------------------------------ *
 * Requirements → use cases and tasks
 * ------------------------------------------------------------------ */

export type SliceKind = 'process' | 'registration' | 'report';

/** One slice of the system: a use case, implemented from the database to the screen, and its task. */
export interface PlannedSlice {
  /**
   * Identifies the slice in the dialog where the student chooses which ones to create. It is made of names,
   * because the numbers of the requirements change while a colleague edits the document.
   */
  key: string;
  kind: SliceKind;
  name: string;
  /** Of a registration: the concept it keeps. */
  concept?: string;
  context?: string;
  summary: string;
  actors: string[];
  requirementIds: string[];
  /** Starting estimate; the student replaces it. */
  hours: number;
  useCaseId?: string;
}

/** Requirements that belong to a use case or task that is already there. */
export interface PlannedExtension {
  key: string;
  id: string;
  name: string;
  requirementIds: string[];
}

export interface SlicePlan {
  create: PlannedSlice[];
  extend: PlannedExtension[];
  /** Names of the use cases that do not say which requirements they meet, so nothing is known about them. */
  withoutRequirements: string[];
}

export interface TaskPlan extends SlicePlan {
  /** Task id → use case it implements, for tasks created before their use case. */
  claims: Record<string, string>;
}

type PlanInput = Pick<Project, 'domainConcepts' | 'requirementsDoc' | 'useCases'>;

const KIND_ORDER: SliceKind[] = ['process', 'registration', 'report'];
/** Hours per requirement. */
const KIND_HOURS: Record<SliceKind, number> = { process: 8, registration: 4, report: 2 };

const kindOf = (category: FunctionalRequirementCategory, requirement: FunctionalRequirement, concepts: DomainConcept[]): SliceKind => {
  if (isReportCategory(category.name)) return 'report';
  const concept =
    conceptCategoryOf(category.name) ?? concepts.find(c => same(c.name, requirement.subConcept))?.category ?? 'Processo';
  return concept === 'Cadastro' ? 'registration' : 'process';
};

const actorsOf = (requirement: FunctionalRequirement): string[] =>
  (requirement.actor || '').split(/[/,]/).map(actor => actor.trim()).filter(Boolean);

const byKind = <T extends { kind: SliceKind }>(items: T[]): T[] =>
  KIND_ORDER.flatMap(kind => items.filter(item => item.kind === kind));

/** Two slices may have the same name: the second one gets a number of its own. */
const withUniqueKeys = <T extends { key: string }>(items: T[]): T[] => {
  const seen = new Map<string, number>();
  return items.map(item => {
    const times = (seen.get(item.key) || 0) + 1;
    seen.set(item.key, times);
    return times === 1 ? item : { ...item, key: `${item.key} (${times})` };
  });
};

const extension = (item: { id: string; name: string }, requirementIds: string[]): PlannedExtension => ({
  key: `extend:${item.name}`,
  id: item.id,
  name: item.name,
  requirementIds
});

/** A requirement belongs where its concept does. A report has no concept, so it says its own context. */
const contextOfRequirement = (requirement: FunctionalRequirement, concepts: DomainConcept[]): string | undefined =>
  (concepts.find(c => same(c.name, requirement.subConcept))?.context ?? requirement.context)?.trim() || undefined;

/**
 * One use case per requirement: inserting, changing, removing and viewing a student are four goals, each reached by
 * itself, with its own rules, criteria and tests. A use case is one slice, so putting them together ("Manter Aluno")
 * would leave a slice that is only done when the four are. What was left for later is not asked for.
 */
const slicesOfRequirements = ({ domainConcepts = [], requirementsDoc }: PlanInput): PlannedSlice[] =>
  byKind(
    (requirementsDoc?.functionalCategories || []).flatMap(category =>
      category.requirements.filter(({ postponed }) => !postponed).map((requirement): PlannedSlice => {
        const kind = kindOf(category, requirement, domainConcepts);
        return {
          key: `${kind}:${requirement.name}`,
          kind,
          name: requirement.name,
          concept: kind === 'registration' ? requirement.subConcept?.trim() || undefined : undefined,
          context: contextOfRequirement(requirement, domainConcepts),
          summary: requirement.purpose,
          actors: Array.from(new Set(actorsOf(requirement))),
          requirementIds: [requirement.id],
          hours: KIND_HOURS[kind]
        };
      })
    )
  );

const allRequirements = ({ requirementsDoc }: PlanInput): FunctionalRequirement[] =>
  (requirementsDoc?.functionalCategories || []).flatMap(c => c.requirements);

/** The requirements a use case meets, in document order. A link to one that no longer exists does not count. */
export const requirementIdsOfUseCase = (project: PlanInput, useCase: UseCase): string[] =>
  allRequirements(project)
    .map(r => r.id)
    .filter(id => useCase.linkedRequirementIds?.includes(id));

/**
 * The requirements a task implements. The tasks of older projects only name theirs ("[RF05] - Inserir Aluno"):
 * the name is read while nobody has filled in the list, which from then on is what counts.
 */
export const requirementIdsOfTask = (task: ScheduleTask): string[] =>
  task.linkedRequirementIds ??
  Array.from(
    new Set([...(task.linkedRequirementId ? [task.linkedRequirementId] : []), ...(task.name.match(/\bRF\d+\b/g) || [])])
  );

/** "[RF05] - Inserir Aluno" is "Inserir Aluno" once the task no longer meets RF05. */
const withoutMarks = (name: string, isUnlinked: (id: string) => boolean): string => {
  const cleaned = name
    .replace(/\[([^\]]*)\]\s*-?\s*/g, (mark, inside: string) => {
      const marks = inside.split(',').map(id => id.trim());
      const kept = marks.filter(id => !isUnlinked(id));
      if (kept.length === marks.length) return mark;
      return kept.length === 0 ? '' : mark.replace(inside, kept.join(', '));
    })
    .replace(/\b(RF\d+)\b\s*[-–:]?\s*/g, (mark, id: string) => (isUnlinked(id) ? '' : mark))
    .trim();
  return cleaned || name;
};

export const linkTaskToRequirement = (task: ScheduleTask, requirementId: string, isLinked: boolean): ScheduleTask => {
  const others = requirementIdsOfTask(task).filter(id => id !== requirementId);
  return {
    ...task,
    name: isLinked ? task.name : withoutMarks(task.name, id => id === requirementId),
    linkedRequirementId: undefined,
    linkedRequirementIds: isLinked ? [...others, requirementId].sort() : others
  };
};

const without = (ids: string[], covered: Set<string>): string[] => ids.filter(id => !covered.has(id));
const meetsAny = (ids: string[], wanted: string[]): boolean => wanted.some(id => ids.includes(id));

/**
 * Separates the slices nobody meets yet. Among the items that do not say which requirement they meet, the one with the
 * name of the slice takes the requirement, and a "Manter Aluno" made by hand takes the ones of the student: asking for
 * the four operations beside it would double the work. The others are created.
 */
const divide = <T extends { id: string; name: string }>(
  missing: PlannedSlice[],
  itemsWithoutRequirements: T[],
  isNamedAs: (item: T, name: string) => boolean
): Pick<SlicePlan, 'create' | 'extend'> => {
  const create: PlannedSlice[] = [];
  const taken = new Map<T, string[]>();
  missing.forEach(slice => {
    const owner =
      itemsWithoutRequirements.find(item => isNamedAs(item, slice.name)) ??
      itemsWithoutRequirements.find(item => slice.concept && isNamedAs(item, `Manter ${slice.concept}`));
    if (owner) taken.set(owner, [...(taken.get(owner) || []), ...slice.requirementIds]);
    else create.push(slice);
  });
  return { create, extend: Array.from(taken, ([item, requirementIds]) => extension(item, requirementIds)) };
};

const unlinkedUseCases = (project: PlanInput): UseCase[] =>
  (project.useCases || []).filter(uc => requirementIdsOfUseCase(project, uc).length === 0);

/** The use cases the document still asks for. */
export const planUseCases = (project: PlanInput): SlicePlan => {
  const useCases = project.useCases || [];
  const covered = new Set(useCases.flatMap(uc => requirementIdsOfUseCase(project, uc)));
  const missing = slicesOfRequirements(project).filter(slice => slice.requirementIds.every(id => !covered.has(id)));
  const withoutRequirements = unlinkedUseCases(project);
  const { create, extend } = divide(missing, withoutRequirements, (uc, name) => same(uc.name, name));

  return {
    create: withUniqueKeys(create),
    extend: withUniqueKeys(extend),
    withoutRequirements: withoutRequirements.map(uc => uc.name)
  };
};

const CONTEXT_SEPARATOR = ' · ';
const taskNameOf = (slice: PlannedSlice): string =>
  slice.context ? `${slice.context}${CONTEXT_SEPARATOR}${slice.name}` : slice.name;
const isNamed = (task: ScheduleTask, name: string): boolean =>
  same(task.name, name) || same(task.name.split(CONTEXT_SEPARATOR).pop(), name);

const QUERY_VERBS = /^(consultar|listar|visualizar|buscar)(?!\p{L})/iu;

/** Changing and removing start from a list, so the query of a concept comes right after what inserts it. */
const queriesFirst = (slices: PlannedSlice[], { requirementsDoc }: PlanInput): PlannedSlice[] => {
  const conceptOf = (slice: PlannedSlice): string | undefined =>
    (requirementsDoc?.functionalCategories || []).flatMap(c => c.requirements).find(r => slice.requirementIds.includes(r.id))?.subConcept?.trim();
  return slices.reduce<PlannedSlice[]>((ordered, slice) => {
    const concept = QUERY_VERBS.test(slice.name) ? conceptOf(slice) : undefined;
    const first = concept ? ordered.findIndex(other => other.kind === slice.kind && same(conceptOf(other), concept)) : -1;
    return first < 0 ? [...ordered, slice] : [...ordered.slice(0, first + 1), slice, ...ordered.slice(first + 1)];
  }, []);
};

/** The slices the schedule still has no task for: the use cases and, where none was written yet, the requirements. */
export const planTasks = (project: PlanInput & Pick<Project, 'scheduleTasks'>): TaskPlan => {
  const requirementSlices = slicesOfRequirements(project);
  const kinds = new Map(requirementSlices.flatMap(slice => slice.requirementIds.map(id => [id, slice.kind] as const)));

  // A use case with the name of a requirement meets it even before the student says so there
  const useCasePlan = planUseCases(project);
  const useCases = addPlannedUseCases(project.useCases || [], useCasePlan, useCasePlan.extend.map(e => e.key));
  const useCaseSlices = useCases
    .map(useCase => ({ useCase, requirementIds: requirementIdsOfUseCase(project, useCase).filter(id => kinds.has(id)) }))
    .filter(({ requirementIds }) => requirementIds.length > 0)
    .map(({ useCase, requirementIds }): PlannedSlice => {
      const ofRequirements = requirementIds.map(id => kinds.get(id) as SliceKind);
      return {
        key: `use case:${useCase.name}`,
        kind: ofRequirements.every(kind => kind === ofRequirements[0]) ? ofRequirements[0] : 'process',
        name: useCase.name,
        context: useCase.context?.trim() || undefined,
        summary: useCase.summary,
        actors: useCase.actors,
        requirementIds,
        hours: ofRequirements.reduce((sum, kind) => sum + KIND_HOURS[kind], 0),
        useCaseId: useCase.id
      };
    });
  const inUseCases = new Set(useCaseSlices.flatMap(slice => slice.requirementIds));

  const tasks = project.scheduleTasks || [];
  const idsOf = (task: ScheduleTask): string[] => requirementIdsOfTask(task).filter(id => kinds.has(id));
  const covered = new Set(tasks.flatMap(idsOf));
  const claims: Record<string, string> = {};
  const create: PlannedSlice[] = [];
  const extend: PlannedExtension[] = [];

  // Each task implements one use case. The surest sign goes first: the link, then the name, then a common requirement.
  // The use cases with fewer requirements choose first, because they have fewer tasks to choose from.
  const isFree = (task: ScheduleTask): boolean =>
    !claims[task.id] && !useCases.some(uc => uc.id === task.linkedUseCaseId);
  const meetsMoreThan = (task: ScheduleTask, slice: PlannedSlice): boolean =>
    without(slice.requirementIds, new Set(idsOf(task))).length === 0 && without(idsOf(task), new Set(slice.requirementIds)).length > 0;
  const taskOf = new Map<PlannedSlice, ScheduleTask>();
  const signs: ((task: ScheduleTask, slice: PlannedSlice) => boolean)[] = [
    (task, slice) => task.linkedUseCaseId === slice.useCaseId,
    (task, slice) => isFree(task) && isNamed(task, slice.name),
    (task, slice) => isFree(task) && !meetsMoreThan(task, slice) && meetsAny(idsOf(task), slice.requirementIds)
  ];
  const smallestFirst = [...useCaseSlices].sort((a, b) => a.requirementIds.length - b.requirementIds.length);
  signs.forEach(matches =>
    smallestFirst.forEach(slice => {
      const task = taskOf.has(slice) ? undefined : tasks.find(t => matches(t, slice));
      if (!task) return;
      taskOf.set(slice, task);
      if (task.linkedUseCaseId !== slice.useCaseId) claims[task.id] = slice.useCaseId as string;
    })
  );

  // A task that does more than one use case, like the "Manter Aluno" of the projects divided by registration, stays the
  // task of all of them: it belongs to none, and none is asked for again. Two use cases of the same requirement are
  // another matter: the student has just split it, and the second one needs its own task.
  const doneIn = new Map<string, string[]>();
  taskOf.forEach((task, slice) => doneIn.set(task.id, slice.requirementIds));
  const isDone = (slice: PlannedSlice): boolean => {
    const task = tasks.find(t => meetsMoreThan(t, slice) && !meetsAny(doneIn.get(t.id) || [], slice.requirementIds));
    if (task) doneIn.set(task.id, [...(doneIn.get(task.id) || []), ...slice.requirementIds]);
    return task !== undefined;
  };
  useCaseSlices.filter(slice => taskOf.has(slice) || !isDone(slice)).forEach(slice => {
    const task = taskOf.get(slice);
    const missing = without(slice.requirementIds, covered);
    if (!task) create.push(slice);
    else if (missing.length > 0) extend.push(extension(task, missing));
  });

  const ofUseCases = new Set(taskOf.values());
  const otherTasks = tasks.filter(task => !ofUseCases.has(task) && idsOf(task).length === 0);
  const missing = requirementSlices.filter(slice => slice.requirementIds.every(id => !inUseCases.has(id) && !covered.has(id)));
  const ofRequirements = divide(missing, otherTasks, isNamed);
  create.push(...ofRequirements.create);
  extend.push(...ofRequirements.extend);

  return {
    create: withUniqueKeys(queriesFirst(byKind(create), project)),
    extend: withUniqueKeys(extend),
    claims,
    withoutRequirements: useCasePlan.withoutRequirements.filter(name => !useCaseSlices.some(slice => slice.name === name))
  };
};

/** The requirements the student agreed to add to an item that is already there. */
const chosenExtension = (plan: SlicePlan, id: string, chosenKeys: string[]): string[] =>
  plan.extend.filter(e => e.id === id && chosenKeys.includes(e.key)).flatMap(e => e.requirementIds);

/** Creates the chosen use cases and gives the ones that are there the requirements they were missing. */
export const addPlannedUseCases = (useCases: UseCase[], plan: SlicePlan, chosenKeys: string[], lastNumber?: number): UseCase[] => {
  const firstNumber = nextUseCaseNumber(useCases, lastNumber);
  const created = plan.create
    .filter(slice => chosenKeys.includes(slice.key))
    .map((slice, index): UseCase => {
      const number = String(firstNumber + index).padStart(2, '0');
      const actors = slice.actors.length > 0 ? slice.actors : ['Usuário'];
      return {
        id: `DCU${number}`,
        code: `UC${number}`,
        name: slice.name,
        summary: slice.summary,
        actors,
        primaryActor: actors[0],
        secondaryActor: secondaryActorsOf({ actors }),
        context: slice.context,
        // Blank: a sentence written by the tool, true for any use case, would stay there and say nothing.
        preConditions: [],
        postConditions: [],
        mainFlow: [],
        alternativeFlows: [],
        linkedRequirementIds: slice.requirementIds
      };
    });
  const extended = useCases.map(uc => {
    const added = chosenExtension(plan, uc.id, chosenKeys);
    return added.length === 0 ? uc : { ...uc, linkedRequirementIds: [...(uc.linkedRequirementIds || []), ...added] };
  });
  return [...extended, ...created];
};

/**
 * Creates the chosen tasks. They wait only for the last document: which slice comes first is a decision of the student,
 * said by the order of the list, and the leveling gives each person one at a time in that order.
 */
export const addPlannedTasks = (
  tasks: ScheduleTask[],
  plan: TaskPlan,
  chosenKeys: string[],
  defaults: { startDate: string; resourceIds: string[]; idPrefix: string; afterId?: string }
): ScheduleTask[] => {
  const created = plan.create
    .filter(slice => chosenKeys.includes(slice.key))
    .map((slice, index): ScheduleTask => ({
      id: `${defaults.idPrefix}-${index}`,
      name: taskNameOf(slice),
      assignedResourceIds: defaults.resourceIds,
      startDate: defaults.startDate,
      durationHours: slice.hours,
      iteration: KIND_ORDER.indexOf(slice.kind) + 1,
      priority: 'Média',
      status: 'Pendente',
      dependencies: defaults.afterId ? [defaults.afterId] : [],
      predecessors: defaults.afterId ? [{ taskId: defaults.afterId, type: 'FS', lagDays: 0 }] : [],
      // Without documents in the schedule, they are anchored to the start of the project
      constraintType: defaults.afterId ? 'ASAP' : 'SNET',
      constraintDate: defaults.afterId ? undefined : defaults.startDate,
      schedulingMode: 'auto',
      linkedRequirementIds: slice.requirementIds,
      linkedUseCaseId: slice.useCaseId
    }));
  const updated = tasks.map(task => {
    const added = chosenExtension(plan, task.id, chosenKeys);
    const linkedUseCaseId = plan.claims[task.id] || task.linkedUseCaseId;
    if (added.length === 0 && linkedUseCaseId === task.linkedUseCaseId) return task;
    return {
      ...task,
      linkedRequirementIds: added.length === 0 ? task.linkedRequirementIds : [...requirementIdsOfTask(task), ...added],
      linkedUseCaseId
    };
  });
  return [...updated, ...created];
};

/* ------------------------------------------------------------------ *
 * Numbering
 * ------------------------------------------------------------------ */

type Numbered = Pick<Project, 'requirementsDoc' | 'useCases'> & Partial<Pick<Project, 'lastRequirementNumber' | 'lastUseCaseNumber'>>;

const idsOfDocument = (doc: RequirementsDocument | undefined): string[] => (doc?.functionalCategories || []).flatMap(c => c.requirements.map(r => r.id));
const numberOfRequirement = (id: string): number => Number(/^RF(\d+)$/.exec(id)?.[1] ?? 0);
const requirementId = (number: number): string => `RF${String(number).padStart(2, '0')}`;

/**
 * From the first use case on, a requirement keeps its number: the specs, the decisions of architecture and the notes of
 * the team cite it, and none of them would follow a change. Until then the numbers follow the order of the document.
 * Deleting every use case does not free them: what cites them is still there.
 */
export const keepsNumbers = ({ useCases, lastUseCaseNumber = 0, lastRequirementNumber = 0 }: Omit<Numbered, 'requirementsDoc'>): boolean =>
  (useCases || []).length > 0 || lastUseCaseNumber > 0 || lastRequirementNumber > 0;

const highestNumber = ({ requirementsDoc, lastRequirementNumber = 0 }: Numbered): number =>
  Math.max(0, lastRequirementNumber, ...idsOfDocument(requirementsDoc).map(numberOfRequirement));

/** The number a new requirement will have. Undefined while it depends on the place it is put in. */
export const nextRequirementId = (project: Numbered): string | undefined => (keepsNumbers(project) ? requirementId(highestNumber(project) + 1) : undefined);

/** Is any number missing, repeated or, while they follow the order, out of it? A file made elsewhere may arrive so. */
export const isOutOfNumber = (project: Numbered): boolean => {
  const ids = idsOfDocument(project.requirementsDoc);
  return keepsNumbers(project) ? new Set(ids).size < ids.length || ids.some(id => numberOfRequirement(id) === 0) : ids.some((id, index) => id !== requirementId(index + 1));
};

/**
 * Numbers the requirements: in reading order (RF01, RF02…) or, once they keep their numbers, only the new ones. While the
 * number changes when one is inserted or deleted above it, the use cases and tasks that point to it, and the texts that
 * cite it, change in the same step: otherwise they would silently point to the next requirement. Returns only the parts
 * of the project that changed.
 */
export const renumberRequirements = (
  project: Numbered & Pick<Project, 'scheduleTasks' | 'systemDescription'>,
  doc: RequirementsDocument
): Pick<Project, 'requirementsDoc'> & Partial<Pick<Project, 'useCases' | 'scheduleTasks' | 'lastRequirementNumber' | 'systemDescription'>> => {
  const { requirementsDoc: before, useCases = [], scheduleTasks = [] } = project;
  const idsBefore = idsOfDocument(before);
  const newIds = new Map<string, string>();
  const isKept = keepsNumbers(project);
  const highest = highestNumber(project);
  const taken = new Set<string>();
  let next = isKept ? Math.max(highest, highestNumber({ requirementsDoc: doc, useCases })) + 1 : 1;
  const numberFor = (id: string): string => {
    if (!isKept || numberOfRequirement(id) === 0 || taken.has(id)) return requirementId(next++);
    taken.add(id);
    return id;
  };
  let hasNewNumbers = false;
  const functionalCategories = (doc.functionalCategories || []).map(category => ({
    ...category,
    requirements: category.requirements.map(requirement => {
      const id = numberFor(requirement.id);
      if (!newIds.has(requirement.id)) newIds.set(requirement.id, id);
      if (requirement.id === id) return requirement;
      hasNewNumbers = true;
      return { ...requirement, id };
    })
  }));
  const deleted = new Set(idsBefore.filter(id => !newIds.has(id)));
  if (!hasNewNumbers && deleted.size === 0) return { requirementsDoc: doc };
  // The number of a deleted requirement does not go to another one: what cites it would start to say something else
  const isHighestGone = isKept && highest > (project.lastRequirementNumber ?? 0) && [...deleted].some(id => numberOfRequirement(id) === highest);

  // A number the document never had is not ours to touch
  const follow = (ids: string[]): string[] => ids.filter(id => !deleted.has(id)).map(id => newIds.get(id) ?? id);
  const isSame = (ids: string[], after: string[]): boolean => after.length === ids.length && after.every((id, i) => id === ids[i]);

  // The questions to the client, the rules and the general vision cite a requirement in the middle of the text
  const cited = (text: string): string =>
    isKept ? text : text.replace(/\bRF\d+\b/g, id => (deleted.has(id) ? 'requisito excluído' : newIds.get(id) ?? id));
  const following = <T extends object>(item: T, keys: (keyof T)[]): T =>
    keys.reduce((current, key) => {
      const text = current[key];
      const changed = typeof text === 'string' ? cited(text) : text;
      return changed === text ? current : { ...current, [key]: changed };
    }, item);
  const followingAll = <T extends object>(items: T[], keys: (keyof T)[]): T[] => {
    const changed = items.map(item => following(item, keys));
    return changed.some((item, i) => item !== items[i]) ? changed : items;
  };
  const { systemDescription } = project;
  const questions = systemDescription && followingAll(systemDescription.questions, ['question', 'answer']);
  const followed = following(hasNewNumbers ? { ...doc, functionalCategories } : doc, ['generalVision']);
  const businessRules = doc.businessRules && followingAll(doc.businessRules, ['statement', 'source']);

  return {
    requirementsDoc: businessRules === doc.businessRules ? followed : { ...followed, businessRules },
    ...(systemDescription && questions !== systemDescription.questions && { systemDescription: { ...systemDescription, questions: questions! } }),
    ...(isHighestGone && { lastRequirementNumber: highest }),
    useCases: useCases.map(useCase => {
      const ids = useCase.linkedRequirementIds || [];
      const linkedRequirementIds = follow(ids);
      return isSame(ids, linkedRequirementIds) ? useCase : { ...useCase, linkedRequirementIds };
    }),
    scheduleTasks: scheduleTasks.map(task => {
      const ids = requirementIdsOfTask(task);
      const linkedRequirementIds = follow(ids);
      const name = withoutMarks(task.name, id => deleted.has(id)).replace(/\bRF\d+\b/g, id => newIds.get(id) ?? id);
      if (isSame(ids, linkedRequirementIds) && name === task.name) return task;
      return { ...task, name, linkedRequirementIds, linkedRequirementId: undefined };
    })
  };
};

/* ------------------------------------------------------------------ *
 * What follows a change of use cases or concepts
 * ------------------------------------------------------------------ */

/** Tasks point to their use case by id. A deleted one leaves them free, and one that got another number is followed. */
export const followUseCases = (tasks: ScheduleTask[] = [], before: UseCase[] = [], after: UseCase[]): ScheduleTask[] => {
  const renumbered = new Map(
    before.length === after.length ? before.map((uc, i) => [uc.id, after[i].id] as const).filter(([id]) => !after.some(uc => uc.id === id)) : []
  );
  const isThere = (id: string): boolean => after.some(uc => uc.id === id);
  return tasks.some(t => t.linkedUseCaseId && !isThere(t.linkedUseCaseId))
    ? tasks.map(t =>
        t.linkedUseCaseId && !isThere(t.linkedUseCaseId) ? { ...t, linkedUseCaseId: renumbered.get(t.linkedUseCaseId) } : t
      )
    : tasks;
};

const renameKey = <T>(record: Record<string, T> | undefined, from: string, to: string): Record<string, T> | undefined => {
  if (!record || !(from in record) || to in record) return record;
  const { [from]: value, ...rest } = record;
  return { ...rest, [to]: value };
};

/** The document points to a concept by name, so a renamed concept keeps its requirements, fields and prototype. */
export const followConceptNames = (
  doc: RequirementsDocument,
  before: DomainConcept[] = [],
  after: DomainConcept[] = []
): RequirementsDocument =>
  before.reduce((current, { id, name }) => {
    const renamed = after.find(c => c.id === id);
    // Another concept may still have the old name: the requirements are then as much its as of the renamed one
    if (!current || !renamed || renamed.name === name || after.some(c => c.id !== id && same(c.name, name))) return current;
    return {
      ...current,
      functionalCategories: (current.functionalCategories || []).map(category => ({
        ...category,
        requirements: category.requirements.map(r => (same(r.subConcept, name) ? { ...r, subConcept: renamed.name } : r)),
        conceptFields: renameKey(category.conceptFields, name, renamed.name),
        conceptPrototypes: renameKey(category.conceptPrototypes, name, renamed.name)
      }))
    };
  }, doc);
