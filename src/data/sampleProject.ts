import type { Project } from '../types/project';
import library from './sampleProject.json';

/**
 * The university library of the course, complete: from the concepts to the schedule. The repository of the library has this same project, and
 * who opens it is at work: with an id of its own, the example never takes the place of that one, nor it of the example.
 */
export const sampleProject = { ...library, id: 'exemplo-do-iacase' } as unknown as Project;
