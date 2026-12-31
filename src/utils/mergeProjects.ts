import type { DiagramData, FunctionalRequirement, ObjectDiagramData, Project, ScheduleTask } from '../types/project';
import { remapTaskIds, withScheduledDates } from '../services/scheduleEngine.ts';
import { textOf } from './fileSync.ts';
import { renumberScheduleTasks } from './openedProject.ts';
import { keepsNumbers } from './requirementPlan.ts';

/**
 * Two people of the group changed the project since the last version both had (`base`). What each one changed stays. Where
 * both changed the same field the one of here stays, because it is the last to arrive in the room.
 */

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSame = (a: unknown, b: unknown): boolean => a === b || textOf(a) === textOf(b);

/** Lists of items with an id are joined item by item. The others (steps, names) are one value. */
const isListOfItems = (value: unknown): value is (Fields & { id: string })[] =>
  Array.isArray(value) && value.every(item => isRecord(item) && typeof item.id === 'string') && new Set(value.map((item: Fields) => item.id)).size === value.length;

/* ---------------- the generic part: fields and items ---------------- */

const join = (base: unknown, mine: unknown, theirs: unknown, onOverlap: () => void): unknown => {
  if (isSame(mine, base)) return theirs;
  if (isSame(theirs, base) || isSame(mine, theirs)) return mine;
  if (isRecord(mine) && isRecord(theirs)) {
    const before = isRecord(base) ? base : {};
    const keys = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])];
    return Object.fromEntries(keys.map(key => [key, join(before[key], mine[key], theirs[key], onOverlap)] as const).filter(([, value]) => value !== undefined));
  }
  if (isListOfItems(mine) && isListOfItems(theirs) && (base === undefined || isListOfItems(base))) return joinItems(base ?? [], mine, theirs, onOverlap);
  onOverlap();
  return mine;
};

const joinItems = (base: { id: string }[], mine: { id: string }[], theirs: { id: string }[], onOverlap: () => void): unknown[] => {
  const byId = (items: { id: string }[]) => new Map(items.map(item => [item.id, item]));
  const [before, here, there] = [byId(base), byId(mine), byId(theirs)];
  const kept = new Map<string, unknown>();
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const [was, a, b] = [before.get(id), here.get(id), there.get(id)];
    if (a && b) kept.set(id, join(was, a, b, onOverlap));
    // Only one side has it: the other one deleted it, unless it is new. What was being edited does not go
    else if (!was || !isSame(a ?? b, was)) kept.set(id, a ?? b);
  }
  const order = (items: { id: string }[]) => items.map(({ id }) => id).filter(id => kept.has(id));
  const isMovedHere = !isSame(order(mine).filter(id => before.has(id)), order(base).filter(id => here.has(id)));
  const [first, second] = isMovedHere ? [order(mine), order(theirs)] : [order(theirs), order(mine)];
  const ids = [...first];
  second.forEach((id, i) => {
    if (ids.includes(id)) return;
    let at = i === 0 ? 0 : ids.indexOf(second[i - 1]) + 1;
    // Both put something in the same place: one after the other
    while (at < ids.length && !before.has(ids[at]) && !second.includes(ids[at])) at++;
    ids.splice(at, 0, id);
  });
  return ids.map(id => kept.get(id));
};

/* ---------------- numbers that follow the order ---------------- */

interface Placed {
  id: string;
  name: string;
  /** What it is, without its number or the numbers it points to. */
  print: string;
}

/** Which item of `before` each one of `after` is, by what it says and by its place, and never by its number. */
const matched = (before: Placed[], after: Placed[]): Map<string, string> => {
  const length = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) length[i][j] = before[i].print === after[j].print ? length[i + 1][j + 1] + 1 : Math.max(length[i + 1][j], length[i][j + 1]);
  }
  const pairs = new Map<string, string>();
  let gone: Placed[] = [];
  let come: Placed[] = [];
  const closeGap = () => {
    const byName = come.filter(item => {
      const at = gone.findIndex(({ name }) => name === item.name);
      if (at >= 0) pairs.set(item.id, gone.splice(at, 1)[0].id);
      return at < 0;
    });
    // As many out as in: they are the same ones, renamed
    if (byName.length === gone.length) byName.forEach((item, i) => pairs.set(item.id, gone[i].id));
    [gone, come] = [[], []];
  };
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i].print === after[j].print) {
      closeGap();
      pairs.set(after[j++].id, before[i++].id);
    } else if (j >= after.length || (i < before.length && length[i + 1][j] >= length[i][j + 1])) gone.push(before[i++]);
    else come.push(after[j++]);
  }
  closeGap();
  return pairs;
};

/** One name for each item that is the same in the three versions, to join them by it. */
const sharedNames = (base: Placed[], mine: Placed[], theirs: Placed[], prefix: string) => {
  const ofBase = new Map(base.map(({ id }, i) => [id, `${prefix}b${i}_`]));
  const namesOf = (items: Placed[], side: string) => {
    const pairs = matched(base, items);
    return new Map(items.map(({ id }, i) => [id, ofBase.get(pairs.get(id) ?? '') ?? `${prefix}${side}${i}_`]));
  };
  const [here, there] = [namesOf(mine, 'm'), namesOf(theirs, 't')];
  // The same new item on both sides, as when both read the file of the same commit
  const isNew = (name: string | undefined, side: string) => name?.startsWith(prefix + side);
  const free = mine.filter(({ id }) => isNew(here.get(id), 'm'));
  theirs.filter(({ id }) => isNew(there.get(id), 't')).forEach(item => {
    const at = free.findIndex(({ print }) => print === item.print);
    if (at >= 0) there.set(item.id, here.get(free.splice(at, 1)[0].id)!);
  });
  return { ofBase, here, there };
};

const requirementsOf = (project: Project): FunctionalRequirement[] => (project.requirementsDoc?.functionalCategories || []).flatMap(({ requirements }) => requirements || []);

/** Every text of the project, the ids included, and not the pictures. */
const withTexts = (project: Project, change: (text: string) => string): Project =>
  JSON.parse(JSON.stringify(project), (_key, value: unknown) => (typeof value === 'string' && !value.startsWith('data:') ? change(value) : value)) as Project;

const NUMBER = /(?<![\w-])(?:RF|RNF|RN-|DCU|UC)\d+(?!\w)/g;
const withNumbers = (project: Project, names: Map<string, string>): Project => withTexts(project, text => text.replace(NUMBER, id => names.get(id) ?? id));

type Three = [base: Project, mine: Project, theirs: Project];

/** Until the first use case, the number of a requirement is its place. */
const withNamedRequirements = (three: Three): Three => {
  const placed = (project: Project): Placed[] => requirementsOf(project).map(({ id, ...rest }) => ({ id, name: rest.name, print: textOf(rest) }));
  const [base, mine, theirs] = three;
  const names = sharedNames(placed(base), placed(mine), placed(theirs), 'RF_');
  return [withNumbers(base, names.ofBase), withNumbers(mine, names.here), withNumbers(theirs, names.there)];
};
const withPlacedRequirements = (project: Project): Project => {
  const numbers = new Map(requirementsOf(project).map(({ id }, i) => [id, `RF${String(i + 1).padStart(2, '0')}`]));
  const isGone = (id: string): boolean => id.startsWith('RF_') && !numbers.has(id);
  const linked = {
    ...project,
    useCases: project.useCases?.map(useCase => ({ ...useCase, linkedRequirementIds: (useCase.linkedRequirementIds || []).filter(id => !isGone(id)) })),
    scheduleTasks: project.scheduleTasks?.map(task => (task.linkedRequirementIds ? { ...task, linkedRequirementIds: task.linkedRequirementIds.filter(id => !isGone(id)) } : task))
  };
  return withTexts(linked, text => text.replace(/RF_[bmt]\d+_/g, id => numbers.get(id) ?? 'requisito excluído'));
};

/** The number of a task is always its place. */
const withNamedTasks = (three: Three): Three => {
  const placed = (project: Project): Placed[] =>
    (project.scheduleTasks || []).map(({ id, dependencies: _links, predecessors: _typedLinks, startDate: _start, endDate: _end, ...rest }) => ({ id, name: rest.name, print: textOf(rest) }));
  const [base, mine, theirs] = three;
  const names = sharedNames(placed(base), placed(mine), placed(theirs), 'task_');
  const named = (project: Project, ids: Map<string, string>): Project => ({ ...project, scheduleTasks: remapTaskIds(project.scheduleTasks || [], Object.fromEntries(ids)) });
  return [named(base, names.ofBase), named(mine, names.here), named(theirs, names.there)];
};

/* ---------------- numbers given once ---------------- */

const NUMBERED: { prefix: string; itemsOf: (project: Project) => { id: string }[]; lastOf?: (project: Project) => number | undefined; alsoAs?: string }[] = [
  { prefix: 'RF', itemsOf: requirementsOf, lastOf: ({ lastRequirementNumber }) => lastRequirementNumber },
  { prefix: 'RNF', itemsOf: ({ requirementsDoc }) => requirementsDoc?.supplementaryRequirements || [] },
  { prefix: 'RN-', itemsOf: ({ requirementsDoc }) => requirementsDoc?.businessRules || [] },
  { prefix: 'DCU', itemsOf: ({ useCases }) => useCases || [], lastOf: ({ lastUseCaseNumber }) => lastUseCaseNumber, alsoAs: 'UC' }
];

/** Both created an item, and both gave it the next number. The one of here takes another, and what cites it here follows. */
const withoutRepeatedNumbers = ([base, mine, theirs]: Three): Three => {
  const names = new Map<string, string>();
  for (const { prefix, itemsOf, lastOf, alsoAs } of NUMBERED) {
    const numberOf = (id: string): number => (id.startsWith(prefix) ? Number(id.slice(prefix.length)) || 0 : 0);
    const before = new Set(itemsOf(base).map(({ id }) => id));
    const there = new Map(itemsOf(theirs).map(item => [item.id, item]));
    let last = Math.max(0, ...[base, mine, theirs].flatMap(project => [lastOf?.(project) ?? 0, ...itemsOf(project).map(({ id }) => numberOf(id))]));
    for (const item of itemsOf(mine)) {
      const other = there.get(item.id);
      if (before.has(item.id) || !other || numberOf(item.id) === 0 || isSame(item, other)) continue;
      const digits = String(++last).padStart(2, '0');
      names.set(item.id, prefix + digits);
      if (alsoAs) names.set(alsoAs + item.id.slice(prefix.length), alsoAs + digits);
    }
  }
  return names.size === 0 ? [base, mine, theirs] : [base, withNumbers(mine, names), theirs];
};

/* ---------------- the project ---------------- */

/** A line needs both ends: the other one may have deleted the box. */
const withWholeLines = (project: Project): Project => {
  const drawing = <T extends DiagramData | undefined>(diagram: T): T => {
    if (!diagram?.edges) return diagram;
    const ids = new Set((diagram.nodes || []).map(({ id }) => id));
    return { ...diagram, edges: diagram.edges.filter(({ sourceNodeId, targetNodeId }) => ids.has(sourceNodeId) && ids.has(targetNodeId)) };
  };
  const objects = (diagram: ObjectDiagramData): ObjectDiagramData => {
    const ids = new Set((diagram.objects || []).map(({ id }) => id));
    return { ...diagram, links: (diagram.links || []).filter(({ sourceObjectId, targetObjectId }) => ids.has(sourceObjectId) && ids.has(targetObjectId)) };
  };
  return {
    ...project,
    useCaseDiagram: drawing(project.useCaseDiagram),
    conceptualModel: drawing(project.conceptualModel),
    classDiagram: drawing(project.classDiagram),
    ...(project.objectDiagram && { objectDiagram: objects(project.objectDiagram) })
  };
};

/** The dates are what the engine gives, and not what the person wrote. */
const withoutDates = (tasks: ScheduleTask[] | undefined): unknown => tasks?.map(({ startDate: _start, endDate: _end, ...task }) => task);

/** `overlaps`: both changed the same thing, and what the colleague wrote there gave place to what is here. */
export const mergeProjects = (base: Project, mine: Project, theirs: Project): { project: Project; overlaps: boolean } => {
  const undated = (project: Project) => ({ ...project, updatedAt: '' });
  if (isSame(undated(mine), undated(base)) || isSame(undated(mine), undated(theirs))) return { project: theirs, overlaps: false };
  if (isSame(undated(theirs), undated(base))) return { project: mine, overlaps: false };

  const hasPlacedNumbers = !keepsNumbers(base);
  const numbered = withoutRepeatedNumbers(hasPlacedNumbers ? withNamedRequirements([base, mine, theirs]) : [base, mine, theirs]);
  const [before, here, there] = withNamedTasks(numbered);
  let overlaps = false;
  const joined = join({ ...undated(before) }, undated(here), undated(there), () => { overlaps = true; }) as Project;

  const highest = (a = 0, b = 0): number | undefined => Math.max(a, b) || undefined;
  const placed = hasPlacedNumbers ? withPlacedRequirements(joined) : joined;
  const whole: Project = {
    ...withWholeLines(placed),
    updatedAt: mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt,
    lastUseCaseNumber: highest(mine.lastUseCaseNumber, theirs.lastUseCaseNumber),
    lastRequirementNumber: highest(mine.lastRequirementNumber, theirs.lastRequirementNumber),
    scheduleTasks: renumberScheduleTasks(placed.scheduleTasks || [])
  };
  // The dates of the schedule come from all the tasks, and each side had only its own
  const isScheduleJoined = ![here, there].some(side => isSame(withoutDates(side.scheduleTasks), withoutDates(joined.scheduleTasks)));
  return { project: isScheduleJoined ? withScheduledDates(whole) : whole, overlaps };
};
