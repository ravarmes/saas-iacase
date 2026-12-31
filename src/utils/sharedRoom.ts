import type { Project } from '../types/project';
import { contentOf, printOf } from './fileSync.ts';
import { opened } from './openedProject.ts';

/** A live room shares ONE project: the one that was open when it was created, or the one received when entering it. */
export interface SharedRoom {
  code: string;
  projectId: string;
}

/** The list after a colleague's change arrives. Only the project of the room changes, whichever one is open here, and it stays the same project. */
export const withJoinedProject = (projects: Project[], room: SharedRoom, join: (mine: Project) => Project): Project[] =>
  projects.map(project => (project.id === room.projectId ? { ...join(project), id: project.id } : project));

/** What goes to the room. Undefined when the project is no longer here. */
export const projectOfRoom = (projects: Project[], room: SharedRoom | null): Project | undefined =>
  room ? projects.find(project => project.id === room.projectId) : undefined;

/** What the project was, short, to know later whether someone worked on it outside the room. */
export const workPrintOf = (project: Project): string => printOf(contentOf(opened(project)));

/**
 * On entering a room again, the copy that keeps what was done here without the group. Undefined when nothing was: the
 * project is as it was the last time both were equal (`lastPrint`), or already as the room has it.
 */
export const copyBeforeRoom = (mine: Project, remote: Project, lastPrint: string | undefined): Project | undefined => {
  const print = workPrintOf(mine);
  if (print === lastPrint || print === workPrintOf(remote)) return undefined;
  return { ...mine, id: `proj-copy-${Date.now()}`, name: `${mine.name} (antes da sala)` };
};

/** What the group had, when what was written here took its place. The time tells one copy from another. */
export const copyOfGroup = (theirs: Project, now = new Date()): Project => ({
  ...theirs,
  id: `proj-copy-${now.getTime()}`,
  name: `${theirs.name} (versão do grupo, ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`
});
