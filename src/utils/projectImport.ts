import type { Project } from '../types/project';

/** What the import button needs to know before touching the list of projects. */

const plain = (text: string | undefined): string => (text || '').trim().toLowerCase();
const same = (a: string | undefined, b: string | undefined): boolean => plain(a) === plain(b);
const timeOf = (project: Project): number => Date.parse(project.updatedAt) || 0;

/** Null when the file is not a project of this tool. */
export const readProjectFile = (json: string): Project | null => {
  try {
    const project = JSON.parse(json) as Project | null;
    return project?.id && project.name && project.requirementsDoc ? project : null;
  } catch {
    return null;
  }
};

/**
 * The project the file is another version of. An imported project gets an id of its own, so the acronym and the name
 * count too. Among equal copies, the open one comes first, and then the last one changed. Never the built-in example: the
 * repository of the library has its id and its name, and who opens it is at work on a project, and not reading the example.
 */
export const findProjectToReplace = (projects: Project[], incoming: Project, activeId: string | null, exampleId?: string): Project | undefined => {
  const mine = projects.filter(project => project.id !== exampleId);
  const original = mine.find(project => project.id === incoming.id);
  if (original) return original;
  const copies = mine.filter(project => same(project.acronym, incoming.acronym) && same(project.name, incoming.name));
  return copies.find(project => project.id === activeId) ?? copies.sort((a, b) => timeOf(b) - timeOf(a))[0];
};

/** Silent when one of them has no date. */
export const isOlderThan = (project: Project, other: Project): boolean =>
  timeOf(project) > 0 && timeOf(other) > 0 && timeOf(project) < timeOf(other);
