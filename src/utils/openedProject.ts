import type { Project, ScheduleTask } from '../types/project';
import { normalizeScheduleTasks, remapTaskIds } from '../services/scheduleEngine.ts';
import { convertTypedRules } from './businessRules.ts';
import { withBothDrawings } from './conceptualModel.ts';
import { withDomainLists } from './domainModel.ts';

/**
 * Task ids mirror the row order (like the ID column in MS Project), so every
 * reorder renumbers them. `remapTaskIds` rewrites the typed predecessor links
 * along with the ids; `normalizeScheduleTasks` migrates legacy tasks that only
 * carry `dependencies: string[]`.
 */
export const renumberScheduleTasks = (tasks: ScheduleTask[]): ScheduleTask[] => {
  if (!tasks || tasks.length === 0) return [];

  const idMap: Record<string, string> = {};
  tasks.forEach((t, index) => {
    idMap[t.id] = String(index + 1).padStart(2, '0');
  });

  return normalizeScheduleTasks(remapTaskIds(tasks, idMap));
};

/** A file or a room may bring a project without some of the lists, and the screens count on all of them. */
export const withLists = (project: Project): Project => ({
  ...project,
  resources: project.resources || [],
  ...(project.systemDescription && { systemDescription: { ...project.systemDescription, text: project.systemDescription.text || '', questions: project.systemDescription.questions || [] } }),
  domainConcepts: project.domainConcepts || [],
  domainModel: withDomainLists(project.domainModel),
  useCases: project.useCases || [],
  useCaseDiagram: { ...project.useCaseDiagram, nodes: project.useCaseDiagram?.nodes || [], edges: project.useCaseDiagram?.edges || [] },
  ...withBothDrawings(project),
  scheduleTasks: project.scheduleTasks || [],
  requirementsDoc: project.requirementsDoc && convertTypedRules({
    ...project.requirementsDoc,
    functionalCategories: project.requirementsDoc.functionalCategories || [],
    supplementaryRequirements: project.requirementsDoc.supplementaryRequirements || []
  })
});

/** As the screens expect it. The tasks may come numbered in another way. */
export const opened = (project: Project): Project => ({ ...withLists(project), scheduleTasks: renumberScheduleTasks(project.scheduleTasks || []) });
