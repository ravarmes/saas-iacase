import type { Project, SystemDescription } from '../types/project';

/** The first thing written in a project: what the client told and what is still to be asked. */

export const EMPTY_SYSTEM_DESCRIPTION: SystemDescription = { text: '', questions: [] };

/** What is written and has no answer yet. */
export const openQuestions = ({ questions }: SystemDescription): number => questions.filter(({ question, answer }) => question.trim() && !answer?.trim()).length;

export const descriptionIssues = ({ systemDescription, requirementsDoc }: Pick<Project, 'systemDescription' | 'requirementsDoc'>): string[] => [
  ...(requirementsDoc?.generalVision?.trim() ? [] : ['a frase que diz para que o sistema serve']),
  ...(systemDescription?.text.trim() ? [] : ['o que o cliente contou'])
];
