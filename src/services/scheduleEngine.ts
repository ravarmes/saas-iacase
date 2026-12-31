/**
 * Schedule Engine — Critical Path Method (CPM) scheduler modelled after
 * Microsoft Project / OpenProject.
 *
 * Design rules (do not break them):
 *
 * 1. `startDate` / `endDate` on a ScheduleTask are OUTPUT, never input. The
 *    scheduling input is `predecessors` + `constraintType`/`constraintDate`.
 *    Deriving the schedule from a stored start date is what produced the old
 *    "ratchet effect" (dates only moved forward and never relaxed back when a
 *    predecessor finished earlier).
 *
 * 2. Precedence and resource allocation are SEPARATE passes. The forward pass
 *    only looks at links + constraints + the working calendar. Resource
 *    over-allocation is resolved afterwards by an optional leveling pass, the
 *    same way MS Project separates scheduling from "Level Resources". Mixing
 *    both (the old `calculateTaskEndDate`) made a predecessor's finish date
 *    depend on the *current* dates of tasks positioned later in the list, so a
 *    successor could be pushed days beyond its predecessor's real finish.
 *
 * 3. Every date is handled through the local-date helpers below. Never use
 *    `new Date('YYYY-MM-DD')` (parsed as UTC → off-by-one bars in the Gantt).
 */

import type {
  DependencyType,
  ScheduleTask,
  TaskConstraintType,
  TaskDependency,
  TaskPriority
} from '../types/project';

export const HOURS_PER_DAY = 8;
/** Days worked in a week, by the default calendar. */
const WORKING_DAYS_PER_WEEK = 5;
export const HOURS_PER_WEEK = HOURS_PER_DAY * WORKING_DAYS_PER_WEEK;
/** Hours come from divisions (8 h a week are 1.6 h a day), and the rest of one is never exactly zero. */
const HOUR_TOLERANCE = 1e-6;

/** What each person gives to the project. Until the team says it, a full week. */
export const hoursPerWeekOf = (project: { hoursPerWeek?: number }): number =>
  project.hoursPerWeek && project.hoursPerWeek > 0 ? project.hoursPerWeek : HOURS_PER_WEEK;
export const hoursPerDayOf = (project: { hoursPerWeek?: number }): number => hoursPerWeekOf(project) / WORKING_DAYS_PER_WEEK;

/** "1,6": at most one decimal place. */
export const formatHours = (hours: number): string => String(Math.round(hours * 10) / 10).replace('.', ',');

/** Hard cap so a pathological project can never freeze the UI. */
const MAX_LEVELING_PASSES = 500;
const MAX_DAY_WALK = 20000;

/* ------------------------------------------------------------------ *
 * Timezone-safe calendar helpers
 * ------------------------------------------------------------------ */

export const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const todayLocalDate = (): string => formatLocalDate(new Date());

export const parseLocalDate = (dateStr: string): Date => {
  if (!dateStr || dateStr === '-') return parseLocalDate(todayLocalDate());
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day, 0, 0, 0, 0);
};

/** ISO date strings sort lexicographically, so min/max are plain comparisons. */
export const minDate = (a: string, b: string): string => (a < b ? a : b);
export const maxDate = (a: string, b: string): string => (a > b ? a : b);

export interface WorkCalendar {
  /** YYYY-MM-DD dates treated as non-working (holidays / project shutdowns). */
  holidays: Set<string>;
  worksOnWeekends: boolean;
}

export const createCalendar = (holidays: string[] = [], worksOnWeekends = false): WorkCalendar => ({
  holidays: new Set(holidays),
  worksOnWeekends
});

export const DEFAULT_CALENDAR: WorkCalendar = createCalendar();

export const isWorkingDay = (date: Date, calendar: WorkCalendar = DEFAULT_CALENDAR): boolean => {
  const weekday = date.getDay();
  if (!calendar.worksOnWeekends && (weekday === 0 || weekday === 6)) return false;
  return !calendar.holidays.has(formatLocalDate(date));
};

export const isWorkingDayStr = (dateStr: string, calendar: WorkCalendar = DEFAULT_CALENDAR): boolean =>
  isWorkingDay(parseLocalDate(dateStr), calendar);

/** Moves a date to the closest working day, forward (1) or backward (-1). */
export const snapToWorkingDay = (
  dateStr: string,
  direction: 1 | -1 = 1,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): string => {
  const cursor = parseLocalDate(dateStr);
  let guard = 0;
  while (!isWorkingDay(cursor, calendar) && guard++ < MAX_DAY_WALK) {
    cursor.setDate(cursor.getDate() + direction);
  }
  return formatLocalDate(cursor);
};

/**
 * Adds `offset` WORKING days to a date. `offset === 0` only snaps the date onto
 * a working day. Negative offsets walk backwards.
 */
export const addWorkingDays = (
  dateStr: string,
  offset: number,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): string => {
  const direction: 1 | -1 = offset >= 0 ? 1 : -1;
  const cursor = parseLocalDate(snapToWorkingDay(dateStr, direction, calendar));
  let remaining = Math.abs(Math.trunc(offset));
  let guard = 0;
  while (remaining > 0 && guard++ < MAX_DAY_WALK) {
    cursor.setDate(cursor.getDate() + direction);
    if (isWorkingDay(cursor, calendar)) remaining--;
  }
  return formatLocalDate(cursor);
};

/**
 * Number of working-day steps needed to go from `fromStr` to `toStr`
 * (so `addWorkingDays(from, workingDayOffset(from, to)) === to`).
 * Negative when `toStr` is earlier.
 */
export const workingDayOffset = (
  fromStr: string,
  toStr: string,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): number => {
  const from = parseLocalDate(fromStr);
  const to = parseLocalDate(toStr);
  if (from.getTime() === to.getTime()) return 0;
  const direction = to.getTime() > from.getTime() ? 1 : -1;
  const cursor = new Date(from);
  let count = 0;
  let guard = 0;
  while (cursor.getTime() !== to.getTime() && guard++ < MAX_DAY_WALK) {
    cursor.setDate(cursor.getDate() + direction);
    if (isWorkingDay(cursor, calendar)) count++;
  }
  return count * direction;
};

/** Working days covered by a task, inclusive of both ends. */
export const countWorkingDays = (
  startStr: string,
  finishStr: string,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): number => {
  if (finishStr < startStr) return 0;
  const cursor = parseLocalDate(startStr);
  const end = parseLocalDate(finishStr);
  let count = 0;
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard++ < MAX_DAY_WALK) {
    if (isWorkingDay(cursor, calendar)) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
};

/** Duration in working days for a given effort in hours (8h = 1 day). */
export const durationDaysFromHours = (hours: number | undefined, hoursPerDay = HOURS_PER_DAY): number =>
  Math.max(1, Math.ceil((hours && hours > 0 ? hours : HOURS_PER_DAY) / hoursPerDay - HOUR_TOLERANCE));

export const finishFromStart = (
  startStr: string,
  durationDays: number,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): string => addWorkingDays(startStr, Math.max(1, durationDays) - 1, calendar);

export const startFromFinish = (
  finishStr: string,
  durationDays: number,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): string => addWorkingDays(finishStr, -(Math.max(1, durationDays) - 1), calendar);

/** The working days a task actually occupies. */
export const workingDaysOfSpan = (
  startStr: string,
  durationDays: number,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): string[] => {
  const days: string[] = [];
  let cursor = snapToWorkingDay(startStr, 1, calendar);
  for (let i = 0; i < Math.max(1, durationDays); i++) {
    days.push(cursor);
    cursor = addWorkingDays(cursor, 1, calendar);
  }
  return days;
};

/* ------------------------------------------------------------------ *
 * Dependency / constraint metadata (pt-BR labels for the UI)
 * ------------------------------------------------------------------ */

export const DEPENDENCY_TYPES: DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

/** MS Project pt-BR uses TI / II / TT / IT for the four link types. */
export const DEPENDENCY_SHORT_LABEL: Record<DependencyType, string> = {
  FS: 'TI',
  SS: 'II',
  FF: 'TT',
  SF: 'IT'
};

export const DEPENDENCY_LABEL: Record<DependencyType, string> = {
  FS: 'TI — Término a Início',
  SS: 'II — Início a Início',
  FF: 'TT — Término a Término',
  SF: 'IT — Início a Término'
};

export const DEPENDENCY_HINT: Record<DependencyType, string> = {
  FS: 'A sucessora só inicia após o término da predecessora (padrão).',
  SS: 'A sucessora inicia junto com o início da predecessora.',
  FF: 'A sucessora só termina após o término da predecessora.',
  SF: 'A sucessora só termina após o início da predecessora.'
};

export const CONSTRAINT_LABEL: Record<TaskConstraintType, string> = {
  ASAP: 'O Mais Breve Possível',
  SNET: 'Não Iniciar Antes De',
  MSO: 'Deve Iniciar Em'
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  Crítica: 4,
  Alta: 3,
  Média: 2,
  Baixa: 1
};

/** Formats a link the way MS Project shows it in the Predecessors column: "3TI+2d". */
export const formatDependencyLabel = (link: TaskDependency, displayId: string): string => {
  const base = `${displayId}${DEPENDENCY_SHORT_LABEL[link.type]}`;
  if (!link.lagDays) return base;
  return `${base}${link.lagDays > 0 ? '+' : '-'}${Math.abs(link.lagDays)}d`;
};

/* ------------------------------------------------------------------ *
 * Normalization & migration of persisted tasks
 * ------------------------------------------------------------------ */

const normalizeLinks = (task: ScheduleTask, knownIds?: Set<string>): TaskDependency[] => {
  const raw: TaskDependency[] =
    task.predecessors && task.predecessors.length > 0
      ? task.predecessors
      : (task.dependencies || []).map(id => ({ taskId: id, type: 'FS' as DependencyType, lagDays: 0 }));

  const seen = new Set<string>();
  const links: TaskDependency[] = [];

  raw.forEach(link => {
    if (!link || !link.taskId) return;
    if (link.taskId === task.id) return; // self reference
    if (knownIds && !knownIds.has(link.taskId)) return; // dangling link (deleted task)
    if (seen.has(link.taskId)) return; // duplicated predecessor
    seen.add(link.taskId);
    links.push({
      taskId: link.taskId,
      type: DEPENDENCY_TYPES.includes(link.type) ? link.type : 'FS',
      lagDays: Number.isFinite(link.lagDays) ? Math.trunc(link.lagDays) : 0
    });
  });

  return links;
};

/**
 * Brings a persisted task up to the current model. Legacy tasks only carry
 * `dependencies: string[]` and a start date that already mixed user intent with
 * engine output — those become FS links plus, for tasks without predecessors,
 * a "Start No Earlier Than" constraint so they stay where the user put them.
 */
export const normalizeScheduleTasks = (tasks: ScheduleTask[]): ScheduleTask[] => {
  const knownIds = new Set(tasks.map(t => t.id));

  return tasks.map(task => {
    const links = normalizeLinks(task, knownIds);
    const schedulingMode = task.schedulingMode === 'manual' ? 'manual' : 'auto';

    let constraintType: TaskConstraintType = task.constraintType || (links.length > 0 ? 'ASAP' : 'SNET');
    let constraintDate = task.constraintDate || task.startDate;

    if (schedulingMode === 'manual') {
      // Manually scheduled tasks are always pinned to their own date.
      constraintType = 'MSO';
      constraintDate = constraintDate || task.startDate;
    }
    if (constraintType !== 'ASAP' && !constraintDate) {
      constraintType = 'ASAP';
    }

    return {
      ...task,
      predecessors: links,
      dependencies: links.map(l => l.taskId),
      schedulingMode,
      constraintType,
      constraintDate: constraintType === 'ASAP' ? undefined : constraintDate
    };
  });
};

/** Re-maps every link when task ids are renumbered after a reorder. */
export const remapTaskIds = (tasks: ScheduleTask[], idMap: Record<string, string>): ScheduleTask[] =>
  tasks.map(task => {
    const links = (task.predecessors || (task.dependencies || []).map(id => ({ taskId: id, type: 'FS' as DependencyType, lagDays: 0 })))
      .map(link => ({ ...link, taskId: idMap[link.taskId] || link.taskId }));
    return {
      ...task,
      id: idMap[task.id] || task.id,
      predecessors: links,
      dependencies: links.map(l => l.taskId)
    };
  });

/* ------------------------------------------------------------------ *
 * Graph utilities (topological order + cycle detection)
 * ------------------------------------------------------------------ */

/** Returns every dependency cycle as an ordered list of task ids. */
export const findDependencyCycles = (tasks: ScheduleTask[]): string[][] => {
  const links: Record<string, string[]> = {};
  tasks.forEach(t => {
    links[t.id] = normalizeLinks(t, new Set(tasks.map(x => x.id))).map(l => l.taskId);
  });

  const cycles: string[][] = [];
  const state: Record<string, 'white' | 'gray' | 'black'> = {};
  const stack: string[] = [];
  const registered = new Set<string>();

  const visit = (id: string) => {
    state[id] = 'gray';
    stack.push(id);

    (links[id] || []).forEach(predId => {
      if (!(predId in links)) return;
      if (state[predId] === 'gray') {
        const from = stack.indexOf(predId);
        const cycle = stack.slice(from);
        const fingerprint = [...cycle].sort().join('>');
        if (!registered.has(fingerprint)) {
          registered.add(fingerprint);
          cycles.push(cycle);
        }
      } else if (state[predId] !== 'black') {
        visit(predId);
      }
    });

    stack.pop();
    state[id] = 'black';
  };

  tasks.forEach(t => {
    if (state[t.id] !== 'black') visit(t.id);
  });

  return cycles;
};

/**
 * Would linking `predecessorId` → `taskId` create a circular reference?
 * Used by the UI to block the link before it corrupts the schedule
 * (MS Project shows the same "circular relationship" error).
 */
export const wouldCreateCycle = (tasks: ScheduleTask[], taskId: string, predecessorId: string): boolean => {
  if (taskId === predecessorId) return true;
  const knownIds = new Set(tasks.map(t => t.id));
  const linksById: Record<string, string[]> = {};
  tasks.forEach(t => {
    linksById[t.id] = normalizeLinks(t, knownIds).map(l => l.taskId);
  });

  // Walk the predecessor closure of `predecessorId`; hitting `taskId` closes a loop.
  const queue = [predecessorId];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    (linksById[current] || []).forEach(p => queue.push(p));
  }
  return false;
};

/** Kahn topological order (predecessors first). Tasks inside a cycle come last. */
const topologicalOrder = (ids: string[], predecessorsById: Record<string, string[]>): string[] => {
  const indegree: Record<string, number> = {};
  const successors: Record<string, string[]> = {};
  ids.forEach(id => {
    indegree[id] = 0;
    successors[id] = [];
  });
  ids.forEach(id => {
    (predecessorsById[id] || []).forEach(predId => {
      if (!(predId in indegree)) return;
      indegree[id]++;
      successors[predId].push(id);
    });
  });

  const queue = ids.filter(id => indegree[id] === 0);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    order.push(id);
    successors[id].forEach(succId => {
      indegree[succId]--;
      if (indegree[succId] === 0) queue.push(succId);
    });
  }

  // Whatever is left belongs to a cycle: append it so it still gets dates.
  ids.forEach(id => {
    if (!order.includes(id)) order.push(id);
  });
  return order;
};

/* ------------------------------------------------------------------ *
 * Scheduling result types
 * ------------------------------------------------------------------ */

export interface ScheduledTask {
  task: ScheduleTask;
  id: string;
  index: number; // position in the task list (drives leveling tie-breaks)
  links: TaskDependency[];
  durationDays: number;
  durationHours: number;

  start: string; // early start (scheduled start)
  finish: string; // early finish (scheduled finish)
  lateStart: string;
  lateFinish: string;
  totalSlackDays: number;
  freeSlackDays: number;
  isCritical: boolean;

  levelingDelayDays: number;
  drivingPredecessorIds: string[]; // links that actually define the start date
  inCycle: boolean;
  warning?: string; // constraint conflict / circular reference message
}

export interface ResourceLoadEntry {
  resourceId: string;
  date: string;
  hours: number;
  tasks: { taskId: string; taskName: string; hours: number }[];
}

export interface ScheduleResult {
  tasks: ScheduledTask[];
  byId: Record<string, ScheduledTask>;
  order: string[];
  cycles: string[][];
  warnings: { taskId: string; message: string }[];
  projectStart: string;
  projectFinish: string;
  totalWorkingDays: number;
  criticalPathIds: string[];
  resourceLoad: ResourceLoadEntry[]; // every (resource, day) with allocated hours
  overAllocations: ResourceLoadEntry[]; // subset above the daily capacity
  leveled: boolean;
  levelingUnresolved: boolean;
}

export interface ComputeScheduleOptions {
  /** Floor for every task; defaults to the earliest constraint date found. */
  projectStart?: string;
  hoursPerDay?: number;
  calendar?: WorkCalendar;
  /** Runs the resource leveling pass (MS Project's "Level Resources"). */
  levelResources?: boolean;
  /** Daily capacity per resource, defaults to `hoursPerDay`. */
  resourceCapacityHours?: number;
}

/* ------------------------------------------------------------------ *
 * Forward pass
 * ------------------------------------------------------------------ */

interface PreparedTask {
  task: ScheduleTask;
  id: string;
  index: number;
  links: TaskDependency[];
  durationDays: number;
  durationHours: number;
  constraintType: TaskConstraintType;
  constraintDate?: string;
  manual: boolean;
  inCycle: boolean;
}

interface ForwardResult {
  start: string;
  finish: string;
  drivers: string[];
  warning?: string;
}

/**
 * Earliest start allowed by a single link, expressed as a start date for the
 * successor (FF/SF constrain the finish, so we convert back through duration).
 */
const startRequiredByLink = (
  link: TaskDependency,
  predStart: string,
  predFinish: string,
  successorDurationDays: number,
  calendar: WorkCalendar
): string => {
  switch (link.type) {
    case 'SS':
      return addWorkingDays(predStart, link.lagDays, calendar);
    case 'FF':
      return startFromFinish(addWorkingDays(predFinish, link.lagDays, calendar), successorDurationDays, calendar);
    case 'SF':
      return startFromFinish(addWorkingDays(predStart, link.lagDays, calendar), successorDurationDays, calendar);
    case 'FS':
    default:
      // Next working day after the predecessor finishes, plus the lag.
      return addWorkingDays(predFinish, 1 + link.lagDays, calendar);
  }
};

const runForwardPass = (
  order: string[],
  prepared: Record<string, PreparedTask>,
  projectStart: string,
  calendar: WorkCalendar,
  levelingDelays: Record<string, number>
): Record<string, ForwardResult> => {
  const computed: Record<string, ForwardResult> = {};

  order.forEach(id => {
    const item = prepared[id];
    if (!item) return;

    // 1. Floor imposed by the task's own constraint.
    let start = projectStart;
    if (item.constraintType === 'SNET' && item.constraintDate) {
      start = maxDate(projectStart, item.constraintDate);
    }

    // 2. Floor imposed by the predecessors (ignored for cyclic/manual tasks).
    const drivers: string[] = [];
    let predecessorDriven = '';
    if (!item.manual && !item.inCycle) {
      item.links.forEach(link => {
        const pred = computed[link.taskId];
        if (!pred) return;
        const required = startRequiredByLink(link, pred.start, pred.finish, item.durationDays, calendar);
        if (!predecessorDriven || required > predecessorDriven) {
          predecessorDriven = required;
          drivers.length = 0;
          drivers.push(link.taskId);
        } else if (required === predecessorDriven) {
          drivers.push(link.taskId);
        }
      });
      if (predecessorDriven && predecessorDriven > start) start = predecessorDriven;
    }

    // 3. Leveling delay (resource conflicts only, applied on top of the above).
    const delay = levelingDelays[id] || 0;
    if (delay > 0) start = addWorkingDays(start, delay, calendar);

    // 4. Pinned dates win over the computed ones, but raise a conflict warning.
    let warning: string | undefined;
    if (item.manual || item.constraintType === 'MSO') {
      const pinned = snapToWorkingDay(item.constraintDate || item.task.startDate || projectStart, 1, calendar);
      if (predecessorDriven && predecessorDriven > pinned) {
        warning = `Conflito de agendamento: a precedência exige início em ${predecessorDriven}, mas a tarefa está fixada em ${pinned}.`;
      }
      start = pinned;
    }

    start = snapToWorkingDay(start, 1, calendar);
    computed[id] = {
      start,
      finish: finishFromStart(start, item.durationDays, calendar),
      drivers,
      warning
    };
  });

  return computed;
};

/* ------------------------------------------------------------------ *
 * Resource load / leveling
 * ------------------------------------------------------------------ */

const buildResourceLoad = (
  prepared: Record<string, PreparedTask>,
  forward: Record<string, ForwardResult>,
  hoursPerDay: number,
  calendar: WorkCalendar
): Record<string, ResourceLoadEntry> => {
  const load: Record<string, ResourceLoadEntry> = {};

  Object.values(prepared).forEach(item => {
    const resourceIds = item.task.assignedResourceIds || [];
    if (resourceIds.length === 0) return;
    const computed = forward[item.id];
    if (!computed) return;

    const days = workingDaysOfSpan(computed.start, item.durationDays, calendar);
    let remaining = item.durationHours;

    days.forEach(day => {
      // Each assigned resource works the same daily effort on the task
      // (8h/day until the remaining effort runs out).
      const hoursOnDay = Math.min(hoursPerDay, remaining);
      remaining -= hoursOnDay;
      if (hoursOnDay <= HOUR_TOLERANCE) return;

      resourceIds.forEach(resourceId => {
        const key = `${resourceId}|${day}`;
        if (!load[key]) load[key] = { resourceId, date: day, hours: 0, tasks: [] };
        load[key].hours += hoursOnDay;
        load[key].tasks.push({ taskId: item.id, taskName: item.task.name, hours: hoursOnDay });
      });
    });
  });

  return load;
};

/**
 * Divides the tasks of an over-allocated day between the ones that keep their dates and the ones that give way.
 * Mirrors MS Project's leveling order: pinned tasks never move, then come the priority, the earlier start and the
 * order of the list. They stay in that order while the day has hours for them: a short task does not go ahead of the
 * one above it, because the order of the list is how the student says what comes first.
 */
const divideDay = (
  entry: ResourceLoadEntry,
  capacity: number,
  prepared: Record<string, PreparedTask>,
  forward: Record<string, ForwardResult>
): { kept: string[]; delayed: string[] } => {
  const isPinned = ({ manual, constraintType }: PreparedTask): boolean => manual || constraintType === 'MSO';
  const sorted = [...entry.tasks].sort((one, other) => {
    const [a, b] = [prepared[one.taskId], prepared[other.taskId]];
    return (
      Number(isPinned(b)) - Number(isPinned(a)) ||
      PRIORITY_RANK[b.task.priority] - PRIORITY_RANK[a.task.priority] ||
      forward[a.id].start.localeCompare(forward[b.id].start) ||
      a.index - b.index
    );
  });
  const kept: string[] = [];
  const delayed: string[] = [];
  let hours = 0;
  sorted.forEach((item, position) => {
    const fits = delayed.length === 0 && hours + item.hours <= capacity + HOUR_TOLERANCE;
    if (position === 0 || isPinned(prepared[item.taskId]) || fits) {
      hours += item.hours;
      kept.push(item.taskId);
    } else delayed.push(item.taskId);
  });
  return { kept, delayed };
};

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export const computeSchedule = (
  rawTasks: ScheduleTask[],
  options: ComputeScheduleOptions = {}
): ScheduleResult => {
  const calendar = options.calendar || DEFAULT_CALENDAR;
  const hoursPerDay = options.hoursPerDay || HOURS_PER_DAY;
  const capacity = options.resourceCapacityHours || hoursPerDay;
  const isOverCapacity = (entry: ResourceLoadEntry): boolean => entry.hours > capacity + HOUR_TOLERANCE;
  const tasks = normalizeScheduleTasks(rawTasks || []);

  if (tasks.length === 0) {
    const fallback = snapToWorkingDay(options.projectStart || todayLocalDate(), 1, calendar);
    return {
      tasks: [],
      byId: {},
      order: [],
      cycles: [],
      warnings: [],
      projectStart: fallback,
      projectFinish: fallback,
      totalWorkingDays: 0,
      criticalPathIds: [],
      resourceLoad: [],
      overAllocations: [],
      leveled: false,
      levelingUnresolved: false
    };
  }

  const cycles = findDependencyCycles(tasks);
  const cyclicIds = new Set(cycles.flat());

  // Project start: explicit option, otherwise the earliest anchored date.
  const anchoredDates = tasks
    .map(t => t.constraintDate || t.startDate)
    .filter((d): d is string => Boolean(d));
  const projectStart = snapToWorkingDay(
    options.projectStart || (anchoredDates.length > 0 ? anchoredDates.reduce(minDate) : todayLocalDate()),
    1,
    calendar
  );

  const prepared: Record<string, PreparedTask> = {};
  const predecessorsById: Record<string, string[]> = {};

  tasks.forEach((task, index) => {
    const links = task.predecessors || [];
    prepared[task.id] = {
      task,
      id: task.id,
      index,
      links,
      durationDays: durationDaysFromHours(task.durationHours, hoursPerDay),
      durationHours: task.durationHours && task.durationHours > 0 ? task.durationHours : HOURS_PER_DAY,
      constraintType: task.constraintType || 'ASAP',
      constraintDate: task.constraintDate,
      manual: task.schedulingMode === 'manual',
      inCycle: cyclicIds.has(task.id)
    };
    predecessorsById[task.id] = links.map(l => l.taskId);
  });

  const order = topologicalOrder(tasks.map(t => t.id), predecessorsById);

  /* ---------------- Forward pass (+ optional leveling) ---------------- */

  let levelingDelays: Record<string, number> = {};
  let forward = runForwardPass(order, prepared, projectStart, calendar, levelingDelays);
  let levelingUnresolved = false;

  if (options.levelResources) {
    for (let pass = 0; pass <= MAX_LEVELING_PASSES; pass++) {
      const load = buildResourceLoad(prepared, forward, hoursPerDay, calendar);
      const conflict = Object.values(load)
        .filter(isOverCapacity)
        .sort((a, b) => a.date.localeCompare(b.date))[0];

      if (!conflict) break;

      const { kept, delayed } = divideDay(conflict, capacity, prepared, forward);
      if (delayed.length === 0 || pass === MAX_LEVELING_PASSES) {
        levelingUnresolved = true;
        break;
      }

      // They all go, in a single step, to the day the first of the others ends: on a few hours a week a task takes many
      // days, and until then the person is taken. On that last day there may be room for one more.
      const firstToEnd = kept.map(id => forward[id].finish).reduce((a, b) => minDate(a, b));
      levelingDelays = { ...levelingDelays };
      delayed.forEach(id => {
        const { start } = forward[id];
        const jump = Math.max(workingDayOffset(start, conflict.date, calendar) + 1, workingDayOffset(start, firstToEnd, calendar));
        levelingDelays[id] = (levelingDelays[id] || 0) + Math.max(1, jump);
      });
      forward = runForwardPass(order, prepared, projectStart, calendar, levelingDelays);
    }
  }

  /* ---------------- Backward pass (late dates + slack) ---------------- */

  const projectFinish = Object.values(forward).reduce((acc, r) => maxDate(acc, r.finish), order.length > 0 ? forward[order[0]].finish : projectStart);

  const successorsById: Record<string, { successorId: string; link: TaskDependency }[]> = {};
  tasks.forEach(t => {
    successorsById[t.id] = successorsById[t.id] || [];
  });
  tasks.forEach(t => {
    (prepared[t.id].inCycle ? [] : prepared[t.id].links).forEach(link => {
      if (!successorsById[link.taskId]) return;
      successorsById[link.taskId].push({ successorId: t.id, link });
    });
  });

  const lateById: Record<string, { lateStart: string; lateFinish: string }> = {};

  [...order].reverse().forEach(id => {
    const item = prepared[id];
    let lateFinish = projectFinish;
    // SS/SF successors bound this task's late START instead of its late finish.
    const lateStartBounds: string[] = [];

    successorsById[id].forEach(({ successorId, link }) => {
      const succLate = lateById[successorId];
      if (!succLate) return;
      switch (link.type) {
        case 'FS':
          lateFinish = minDate(lateFinish, addWorkingDays(succLate.lateStart, -(1 + link.lagDays), calendar));
          break;
        case 'FF':
          lateFinish = minDate(lateFinish, addWorkingDays(succLate.lateFinish, -link.lagDays, calendar));
          break;
        case 'SS':
          lateStartBounds.push(addWorkingDays(succLate.lateStart, -link.lagDays, calendar));
          break;
        case 'SF':
          lateStartBounds.push(addWorkingDays(succLate.lateFinish, -link.lagDays, calendar));
          break;
      }
    });

    let lateStart = startFromFinish(lateFinish, item.durationDays, calendar);
    lateStartBounds.forEach(bound => {
      if (bound < lateStart) lateStart = bound;
    });
    lateById[id] = { lateStart, lateFinish: finishFromStart(lateStart, item.durationDays, calendar) };
  });

  /* ---------------- Assemble the result ---------------- */

  const scheduled: ScheduledTask[] = tasks.map(task => {
    const item = prepared[task.id];
    const computed = forward[task.id];
    const late = lateById[task.id];
    const totalSlackDays = workingDayOffset(computed.start, late.lateStart, calendar);

    // Free slack: how long the task can slip without moving any successor.
    let freeSlackDays = workingDayOffset(computed.finish, projectFinish, calendar);
    const successors = successorsById[task.id];
    if (successors.length > 0) {
      freeSlackDays = successors.reduce((acc, { successorId, link }) => {
        const required = startRequiredByLink(
          link,
          computed.start,
          computed.finish,
          prepared[successorId].durationDays,
          calendar
        );
        return Math.min(acc, workingDayOffset(required, forward[successorId].start, calendar));
      }, Number.POSITIVE_INFINITY);
    }

    const cycleWarning = item.inCycle
      ? 'Referência circular detectada: as precedências desta tarefa foram ignoradas no cálculo.'
      : undefined;

    return {
      task,
      id: task.id,
      index: item.index,
      links: item.links,
      durationDays: item.durationDays,
      durationHours: item.durationHours,
      start: computed.start,
      finish: computed.finish,
      lateStart: late.lateStart,
      lateFinish: late.lateFinish,
      totalSlackDays,
      freeSlackDays: Number.isFinite(freeSlackDays) ? freeSlackDays : 0,
      isCritical: totalSlackDays <= 0,
      levelingDelayDays: levelingDelays[task.id] || 0,
      drivingPredecessorIds: computed.drivers,
      inCycle: item.inCycle,
      warning: cycleWarning || computed.warning
    };
  });

  const byId: Record<string, ScheduledTask> = {};
  scheduled.forEach(s => {
    byId[s.id] = s;
  });

  const loadMap = buildResourceLoad(prepared, forward, hoursPerDay, calendar);
  const resourceLoad = Object.values(loadMap).sort(
    (a, b) => a.date.localeCompare(b.date) || a.resourceId.localeCompare(b.resourceId)
  );

  const earliestStart = scheduled.reduce((acc, s) => minDate(acc, s.start), scheduled[0].start);

  return {
    tasks: scheduled,
    byId,
    order,
    cycles,
    warnings: scheduled
      .filter(s => Boolean(s.warning))
      .map(s => ({ taskId: s.id, message: s.warning as string })),
    projectStart: minDate(projectStart, earliestStart),
    projectFinish,
    totalWorkingDays: countWorkingDays(minDate(projectStart, earliestStart), projectFinish, calendar),
    criticalPathIds: scheduled.filter(s => s.isCritical).map(s => s.id),
    resourceLoad,
    overAllocations: resourceLoad.filter(isOverCapacity),
    leveled: Boolean(options.levelResources),
    levelingUnresolved
  };
};

/** Who waited for the deleted task now waits for what it waited for. Without this, the rest of the chain would go to the first day. */
export const removeScheduleTask = (tasks: ScheduleTask[], id: string): ScheduleTask[] => {
  const all = normalizeScheduleTasks(tasks);
  const inherited = all.find(task => task.id === id)?.predecessors || [];
  return all
    .filter(task => task.id !== id)
    .map(task => {
      const links = task.predecessors || [];
      if (!links.some(link => link.taskId === id)) return task;
      const others = links.filter(link => link.taskId !== id);
      const added = inherited.filter(link => link.taskId !== task.id && !others.some(({ taskId }) => taskId === link.taskId));
      const predecessors = [...others, ...added];
      return { ...task, predecessors, dependencies: predecessors.map(({ taskId }) => taskId) };
    });
};

/**
 * The task a field was opened in. The ids follow the order of the list, and a colleague may change it while the field has the
 * focus: then the id is already of another task, and the name tells which one it was.
 */
export const sameTask = (tasks: ScheduleTask[], opened: ScheduleTask): ScheduleTask | undefined => {
  const namesakes = tasks.filter(({ name }) => name === opened.name);
  return namesakes.find(({ id }) => id === opened.id) ?? (namesakes.length === 1 ? namesakes[0] : undefined);
};

/** The hours each person has for the project between two dates. */
export const hoursBetween = (project: { hoursPerWeek?: number }, from: string, to: string): number =>
  to < from ? 0 : countWorkingDays(from, to) * hoursPerDayOf(project);

/** Writes the computed dates back onto the tasks so exports/persistence stay in sync. */
export const applyScheduleToTasks = (tasks: ScheduleTask[], result: ScheduleResult): ScheduleTask[] =>
  normalizeScheduleTasks(tasks).map(task => {
    const computed = result.byId[task.id];
    if (!computed) return task;
    return { ...task, startDate: computed.start, endDate: computed.finish };
  });

/** Normalize → schedule → write dates back. The single entry point for mutations. */
export const rescheduleTasks = (
  tasks: ScheduleTask[],
  options: ComputeScheduleOptions = {}
): { tasks: ScheduleTask[]; result: ScheduleResult } => {
  const result = computeSchedule(tasks, options);
  return { tasks: applyScheduleToTasks(tasks, result), result };
};

/** The project with the dates its start and its hours give. Whoever reads the file, as the template does, counts on them. */
export const withScheduledDates = <T extends { startDate?: string; hoursPerWeek?: number; scheduleTasks?: ScheduleTask[] }>(project: T): T =>
  project.scheduleTasks?.length
    ? {
        ...project,
        scheduleTasks: rescheduleTasks(project.scheduleTasks, { projectStart: project.startDate || todayLocalDate(), hoursPerDay: hoursPerDayOf(project), levelResources: true }).tasks
      }
    : project;
