import type { Project } from '../types/project';
import type { SyncBase } from './fileSync.ts';

/** For each project, what it was the last time it was equal to the file of the repository, and to the room of the group. */
export type Agreed = Record<string, { file?: SyncBase; room?: string }>;

/**
 * Projects and marks are ONE text, because they only make sense together. With the marks kept apart, an old copy of the
 * project (another tab, or a browser with no more space) looks like a change made here, and is written over the file.
 */
export const storedText = (projects: Project[], agreed: Agreed): string => {
  const marks = Object.fromEntries(Object.entries(agreed).filter(([id]) => projects.some(project => project.id === id)));
  return JSON.stringify({ projects, agreed: marks });
};

/** Without `projects` on the first visit. Before the marks, the text was only the list. */
export const readStored = (text: string | null): { projects?: Project[]; agreed: Agreed } => {
  const kept = JSON.parse(text ?? 'null') as Project[] | { projects: Project[]; agreed?: Agreed } | null;
  if (Array.isArray(kept)) return { projects: kept, agreed: {} };
  return Array.isArray(kept?.projects) ? { projects: kept.projects, agreed: kept.agreed ?? {} } : { agreed: {} };
};
