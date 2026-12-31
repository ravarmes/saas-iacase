import type { Project } from '../types/project';
import { readProjectFile } from '../utils/projectImport';
import { CASE_FOLDER, projectFilesAmong, readGitHubLink, type GitHubPlace } from '../utils/repositoryLink';

/** Reading a project from a public repository. Nothing is written there: that takes Git, on the computer of the student. */

const rawUrl = ({ owner, repo, branch }: GitHubPlace, path: string): string =>
  `https://raw.githubusercontent.com/${owner}/${repo}/${branch ? encodeURIComponent(branch) : 'HEAD'}/${path.split('/').map(encodeURIComponent).join('/')}`;

const problemOf = (status: number, { owner, repo }: GitHubPlace): string => {
  if (status === 403 || status === 429) return 'O GitHub limitou as consultas desta rede por alguns minutos. Abra o arquivo no GitHub e cole aqui o link dele, que não passa por esse limite.';
  if (status === 404) return `Não achei um projeto em ${owner}/${repo}. Confira o link e se o repositório é público. Se for privado, abra pela pasta do computador.`;
  return `O GitHub respondeu com o erro ${status}. Tente de novo daqui a pouco.`;
};

const filesIn = async (place: GitHubPlace, folder: string): Promise<string[] | number> => {
  const { owner, repo, branch } = place;
  const answer = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${folder}${branch ? `?ref=${encodeURIComponent(branch)}` : ''}`);
  if (!answer.ok) return answer.status;
  const items = (await answer.json()) as { name: string; type: string }[];
  return Array.isArray(items) ? items.filter(({ type }) => type === 'file').map(({ name }) => name) : 404;
};

/** The project, or the sentence that says why not. */
export const openFromGitHub = async (link: string): Promise<Project | string> => {
  const place = readGitHubLink(link);
  if (!place) return 'Cole o link do repositório, como https://github.com/dono/repositorio.';
  try {
    let path = place.path && /\.json$/i.test(place.path) ? place.path : undefined;
    if (!path) {
      const folder = place.path || CASE_FOLDER.join('/');
      const names = await filesIn(place, folder);
      if (typeof names === 'number') return problemOf(names, place);
      const files = projectFilesAmong(names);
      if (files.length === 0) return `A pasta ${folder} desse repositório ainda não tem o arquivo do projeto.`;
      if (files.length > 1) return `Há mais de um projeto em ${folder}: ${files.join(', ')}. Abra no GitHub o que você quer e cole aqui o link dele.`;
      path = `${folder}/${files[0]}`;
    }
    const answer = await fetch(rawUrl(place, path), { cache: 'no-store' });
    if (!answer.ok) return problemOf(answer.status, place);
    return readProjectFile(await answer.text()) ?? `${path} não é um projeto desta ferramenta.`;
  } catch {
    return 'Não consegui falar com o GitHub. Confira a internet e tente de novo.';
  }
};
