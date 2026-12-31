import type { AcceptanceCriterion, DiagramData, FunctionalRequirement, FunctionalRequirementCategory, ObjectDiagramData, Project } from '../types/project';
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

type Item = string | Fields;
/** What tells one item of a list from another. The steps of a flow have nothing: their number is their place. */
const KEYS: ((item: unknown) => unknown)[] = [
  item => (typeof item === 'string' ? item : undefined),
  ...['id', 'taskId', 'number'].map(key => (item: unknown) => (isRecord(item) ? item[key] : undefined)),
  item => (isRecord(item) && Array.isArray(item.groupIds) ? item.groupIds.join() : undefined)
];
const byKey = (lists: unknown[][]): Map<unknown, Item>[] | undefined =>
  KEYS.map(keyOf => lists.map(list => new Map(list.map(item => [keyOf(item), item as Item]))))
    .find(maps => maps.every((map, i) => !map.has(undefined) && map.size === lists[i].length));

/* ---------------- the generic part: fields and items ---------------- */

/** The highest number given so far (`lastUseCaseNumber`...): it only grows. */
const isLastNumber = (key: string): boolean => /^last\w+Number$/.test(key);
const highest = (a: unknown, b: unknown): number | undefined => Math.max(Number(a) || 0, Number(b) || 0) || undefined;

/** `overlaps` gets the place of what both changed: 'useCases/DCU01/summary'. */
const join = (base: unknown, mine: unknown, theirs: unknown, overlaps: string[], place = ''): unknown => {
  if (isSame(mine, base)) return theirs;
  if (isSame(theirs, base) || isSame(mine, theirs)) return mine;
  const inside = (key: unknown): string => (place ? `${place}/${key}` : String(key));
  if (isRecord(mine) && isRecord(theirs)) {
    const before = isRecord(base) ? base : {};
    const keys = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])];
    const joinKey = (key: string) => (isLastNumber(key) ? highest(mine[key], theirs[key]) : join(before[key], mine[key], theirs[key], overlaps, inside(key)));
    return Object.fromEntries(keys.map(key => [key, joinKey(key)] as const).filter(([, value]) => value !== undefined));
  }
  if (Array.isArray(mine) && Array.isArray(theirs) && (base === undefined || Array.isArray(base))) {
    const maps = byKey([base ?? [], mine, theirs]);
    if (maps) return joinItems(maps, overlaps, inside);
    // Nobody put anything in or took anything out: each place is the same item
    if (base?.length === mine.length && base.length === theirs.length) {
      const both: string[] = [];
      const items = mine.map((item: unknown, i) => join(base[i], item, theirs[i], both));
      if (both.length === 0) return items;
    }
  }
  overlaps.push(place);
  return mine;
};

const joinItems = ([before, here, there]: Map<unknown, Item>[], overlaps: string[], inside: (key: unknown) => string): unknown[] => {
  const kept = new Map<unknown, unknown>();
  for (const key of new Set([...there.keys(), ...here.keys()])) {
    const [was, a, b] = [before.get(key), here.get(key), there.get(key)];
    if (a !== undefined && b !== undefined) kept.set(key, join(was, a, b, overlaps, inside(key)));
    // Only one side has it: the other one deleted it, unless it is new. What was being edited does not go
    else if (was === undefined || !isSame(a ?? b, was)) kept.set(key, a ?? b);
  }
  const order = (items: Map<unknown, Item>) => [...items.keys()].filter(key => kept.has(key));
  const isMovedHere = !isSame(order(here).filter(key => before.has(key)), order(before).filter(key => here.has(key)));
  const [first, second] = isMovedHere ? [order(here), order(there)] : [order(there), order(here)];
  const keys = [...first];
  second.forEach((key, i) => {
    if (keys.includes(key)) return;
    let at = i === 0 ? 0 : keys.indexOf(second[i - 1]) + 1;
    // Both put something in the same place: one after the other
    while (at < keys.length && !before.has(keys[at]) && !second.includes(keys[at])) at++;
    keys.splice(at, 0, key);
  });
  return keys.map(key => kept.get(key));
};

/* ---------------- numbers that follow the order ---------------- */

interface Placed {
  id: string;
  name: string;
  /** The rest of what it is, without its number or the numbers it points to. */
  rest: string;
}
interface Gap {
  gone: Placed[];
  come: Placed[];
}

const isEqual = (a: Placed, b: Placed): boolean => a.name === b.name && a.rest === b.rest;
const wordsOf = ({ name }: Placed): string[] => (name || '').toLowerCase().split(/\s+/).filter(word => word.length > 2);
/** Up to 1 by the words of the name, and 1 more when only the name changed. */
const likeness = (a: Placed, b: Placed): number => {
  const [before, after] = [wordsOf(a), wordsOf(b)];
  const shared = before.filter(word => after.includes(word)).length;
  return (shared && (2 * shared) / (before.length + after.length)) + (a.rest === b.rest ? 1 : 0);
};

/** What is equal and in the same order in both lists, and the gaps between: what each one has only on its side. */
const compared = (before: Placed[], after: Placed[]): { pairs: Map<string, string>; gaps: Gap[] } => {
  const length = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) length[i][j] = isEqual(before[i], after[j]) ? length[i + 1][j + 1] + 1 : Math.max(length[i + 1][j], length[i][j + 1]);
  }
  const pairs = new Map<string, string>();
  const gaps: Gap[] = [{ gone: [], come: [] }];
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    const gap = gaps[gaps.length - 1];
    if (i < before.length && j < after.length && isEqual(before[i], after[j])) {
      pairs.set(after[j++].id, before[i++].id);
      gaps.push({ gone: [], come: [] });
    } else if (j >= after.length || (i < before.length && length[i + 1][j] >= length[i][j + 1])) gap.gone.push(before[i++]);
    else gap.come.push(after[j++]);
  }
  return { pairs, gaps };
};

/** Which item of `before` each one of `after` is, by what it says and by its place, and never by its number. */
const matched = (before: Placed[], after: Placed[]): Map<string, string> => {
  const { pairs, gaps } = compared(before, after);
  const found = new Set<Placed>();
  const pair = (old: Placed, now: Placed): void => {
    if (found.has(old) || found.has(now)) return;
    pairs.set(now.id, old.id);
    found.add(old).add(now);
  };
  const left = (items: Placed[]): Placed[] => items.filter(item => !found.has(item));

  // Changed in its place, with the same name
  for (const { gone, come } of gaps) come.forEach(now => left(gone).filter(({ name }) => name === now.name).slice(0, 1).forEach(old => pair(old, now)));
  // Put in another place: there is only one with that name on each side
  const [allGone, allCome] = [left(gaps.flatMap(({ gone }) => gone)), left(gaps.flatMap(({ come }) => come))];
  for (const now of allCome) {
    const [olds, nows] = [allGone, allCome].map(items => items.filter(({ name }) => name === now.name));
    if (olds.length === 1 && nows.length === 1) pair(olds[0], now);
  }
  for (const { gone, come } of gaps) {
    // Renamed: the most alike first
    left(gone).flatMap(old => left(come).map(now => ({ old, now, score: likeness(old, now) })))
      .filter(({ score }) => score > 0.5)
      .sort((a, b) => b.score - a.score)
      .forEach(({ old, now }) => pair(old, now));
    // As many out as in: they are the same ones, written again
    const [olds, nows] = [left(gone), left(come)];
    if (olds.length === nows.length) olds.forEach((old, i) => pair(old, nows[i]));
  }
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
    const at = free.findIndex(other => isEqual(other, item));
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
  const placed = (project: Project): Placed[] => requirementsOf(project).map(({ id, name, ...rest }) => ({ id, name, rest: textOf(rest) }));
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

/** Each category is joined by itself. A requirement that went to another one goes there in the three versions first, and so it is still one. */
const withSameCategories = (three: Three): Three => {
  const categoriesOf = (project: Project): FunctionalRequirementCategory[] => project.requirementsDoc?.functionalCategories || [];
  const [was, here, there] = three.map(project => new Map(categoriesOf(project).flatMap(({ id, requirements }) => (requirements || []).map(requirement => [requirement.id, id] as const))));
  const chosen = new Map([...here].flatMap(([id, category]) => {
    const other = there.get(id);
    return !other || other === category ? [] : [[id, category === was.get(id) ? other : category] as const];
  }));
  if (chosen.size === 0) return three;
  const [, mine, theirs] = three;
  const targets = new Map([...categoriesOf(theirs), ...categoriesOf(mine)].filter(({ id }) => [...chosen.values()].includes(id)).map(category => [category.id, category]));
  return three.map(project => {
    const moving = requirementsOf(project).filter(({ id }) => chosen.has(id));
    const known = categoriesOf(project);
    const all = [...known, ...[...targets.values()].filter(({ id }) => !known.some(category => category.id === id)).map(category => ({ ...category, requirements: [] }))];
    const functionalCategories = all.map(category => {
      const staying = (category.requirements || []).filter(({ id }) => (chosen.get(id) ?? category.id) === category.id);
      return { ...category, requirements: [...staying, ...moving.filter(requirement => chosen.get(requirement.id) === category.id && !staying.includes(requirement))] };
    });
    return { ...project, requirementsDoc: { ...project.requirementsDoc, functionalCategories } };
  }) as Three;
};

/** The number of a task is always its place. */
const withNamedTasks = (three: Three): Three => {
  const placed = (project: Project): Placed[] =>
    (project.scheduleTasks || []).map(({ id, name, dependencies: _links, predecessors: _typedLinks, startDate: _start, endDate: _end, ...rest }) => ({ id, name, rest: textOf(rest) }));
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

/** The same, for the acceptance criteria of each use case. The one of here takes the next number. */
const withoutRepeatedCriteria = ([base, mine, theirs]: Three): Three => {
  const useCaseOf = (project: Project, id: string) => project.useCases?.find(useCase => useCase.id === id);
  const useCases = mine.useCases?.map(useCase => {
    const [was, there] = [useCaseOf(base, useCase.id), useCaseOf(theirs, useCase.id)];
    let last = Math.max(0, ...[useCase, was, there].flatMap(version => [version?.lastCriterionNumber ?? 0, ...(version?.acceptanceCriteria || []).map(({ number }) => number)]));
    const acceptanceCriteria = useCase.acceptanceCriteria?.map(criterion => {
      const isIt = ({ number }: AcceptanceCriterion) => number === criterion.number;
      const other = there?.acceptanceCriteria?.find(isIt);
      return !other || isSame(criterion, other) || was?.acceptanceCriteria?.some(isIt) ? criterion : { ...criterion, number: ++last };
    });
    return { ...useCase, acceptanceCriteria };
  });
  return [base, { ...mine, useCases }, theirs];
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

/** The dates are what the engine gives, and not what the person wrote. This is what it starts from. */
const scheduleOf = ({ startDate, hoursPerWeek, scheduleTasks }: Project): unknown => ({ startDate, hoursPerWeek, tasks: scheduleTasks?.map(({ startDate: _start, endDate: _end, ...task }) => task) });
/** A longer task moves the dates of the ones after it, and nobody was editing those: they go to the join with the dates they had. */
const withDatesOf = (base: Project, project: Project): Project => {
  const dates = new Map(base.scheduleTasks?.map(({ id, startDate, endDate }) => [id, { startDate, endDate }]));
  return { ...project, scheduleTasks: project.scheduleTasks?.map(task => ({ ...task, ...dates.get(task.id) })) };
};

/** `overlaps`: where both changed the same thing, and what the colleague wrote there gave place to what is here. */
export const mergeProjects = (base: Project, mine: Project, theirs: Project): { project: Project; overlaps: string[] } => {
  const undated = (project: Project) => ({ ...project, updatedAt: '' });
  if (isSame(undated(mine), undated(base)) || isSame(undated(mine), undated(theirs))) return { project: theirs, overlaps: [] };
  if (isSame(undated(theirs), undated(base))) return { project: mine, overlaps: [] };

  const hasPlacedNumbers = !keepsNumbers(base);
  const numbered = withoutRepeatedCriteria(withoutRepeatedNumbers(hasPlacedNumbers ? withNamedRequirements([base, mine, theirs]) : [base, mine, theirs]));
  const [before, here, there] = withNamedTasks(withSameCategories(numbered));
  const overlaps: string[] = [];
  const joined = join(undated(before), undated(withDatesOf(before, here)), undated(withDatesOf(before, there)), overlaps) as Project;

  // The dates come from all the tasks, and each side had only its own. Where one side already has it all, the dates are the ones there
  const scheduled = [there, here].find(side => isSame(scheduleOf(side), scheduleOf(joined)));
  const placed = hasPlacedNumbers ? withPlacedRequirements(joined) : joined;
  const whole: Project = {
    ...withWholeLines(placed),
    updatedAt: mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt,
    scheduleTasks: renumberScheduleTasks((scheduled && withDatesOf(scheduled, placed).scheduleTasks) ?? placed.scheduleTasks ?? [])
  };
  return { project: scheduled ? whole : withScheduledDates(whole), overlaps };
};
