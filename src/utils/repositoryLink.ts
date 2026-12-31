import type { Project } from '../types/project';

/** Where the project is, in any repository of the course: the folder and the name of the file. */
export const CASE_FOLDER = ['docs', 'case'];

const isProjectName = (name: string): boolean => /-projeto\.json$/i.test(name);

/** The same name every time, because the repository generates the documents from that file. */
export const projectFileName = ({ acronym }: Pick<Project, 'acronym'>): string => `${(acronym || 'PROJ').trim().replace(/[^\p{L}\p{N}-]+/gu, '-')}-Projeto.json`;

/** The files of the folder that may be the project, without the example the template brings. */
export const projectFilesAmong = (names: string[]): string[] => {
  const files = names.filter(name => /\.json$/i.test(name) && !/^exemplo/i.test(name)).sort();
  const named = files.filter(isProjectName);
  return named.length > 0 ? named : files;
};

export interface GitHubPlace {
  owner: string;
  repo: string;
  branch?: string;
  /** A folder or a file inside the repository. */
  path?: string;
}

/** A loose % in the name of a file is not a code. */
const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const clean = (text: string): string => decoded(text).replace(/\.git$/, '');

/**
 * What the student copies from the address bar: the repository, a folder or the file itself. "dono/repositorio" also
 * works. Null for anything else.
 */
export const readGitHubLink = (text: string): GitHubPlace | null => {
  const link = text.trim().replace(/^git@github\.com:/, 'https://github.com/');
  const raw = /^(?:https?:\/\/)?raw\.githubusercontent\.com\/([^/\s]+)\/([^/\s]+)\/(?:refs\/heads\/)?([^/\s]+)\/([^?#\s]+)/.exec(link);
  if (raw) return { owner: raw[1], repo: raw[2], branch: raw[3], path: clean(raw[4]) };
  const match = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w.-]+)\/([\w.-]+)(?:\/(?:tree|blob)\/([^/?#\s]+)(?:\/([^?#\s]*))?)?\/?(?:[?#]\S*)?$/.exec(link);
  if (!match || /^(https?:|www\.|github\.com$)/.test(match[1])) return null;
  const [, owner, repo, branch, path] = match;
  return { owner, repo: clean(repo), ...(branch && { branch: clean(branch) }), ...(path && { path: clean(path).replace(/\/$/, '') }) };
};
