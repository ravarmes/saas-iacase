// Who does each task. The schedule screen and its PDF say the same about the tasks that nobody has yet.

import type { ProjectResource, ScheduleTask } from '../types/project';

const TASK_HOURS = 8;

/** The hours of a task are of each person in it: three people in the same eight hours are twenty-four. */
export const effortOf = (task: ScheduleTask, resources: ProjectResource[]): number => {
  const people = resources.filter(({ id }) => task.assignedResourceIds?.includes(id)).length;
  return (task.durationHours || TASK_HOURS) * Math.max(1, people);
};

export const unassignedTasks = (tasks: ScheduleTask[], resources: ProjectResource[]): ScheduleTask[] =>
  tasks.filter(task => !resources.some(resource => task.assignedResourceIds?.includes(resource.id)));

/** Leveling spreads out the work of each person, so tasks without one pile up on the first day and the deadline looks short. */
export const unassignedNote = (tasks: ScheduleTask[], resources: ProjectResource[]): string => {
  const count = unassignedTasks(tasks, resources).length;
  if (count === 0) return '';
  return `${count === 1 ? '1 tarefa está' : `${count} tarefas estão`} sem ninguém. Até cada uma ter um responsável, o prazo e o custo aparecem menores do que vão ser.`;
};
