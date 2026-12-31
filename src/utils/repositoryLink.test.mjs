import test from 'node:test';
import assert from 'node:assert/strict';
import { projectFileName, projectFilesAmong, readGitHubLink } from './repositoryLink.ts';

test('any link of the repository is understood', () => {
  const place = { owner: 'ana', repo: 'biblioteca-les' };
  ['https://github.com/ana/biblioteca-les', 'github.com/ana/biblioteca-les/', 'ana/biblioteca-les', 'https://github.com/ana/biblioteca-les.git', 'git@github.com:ana/biblioteca-les.git', ' https://www.github.com/ana/biblioteca-les?tab=readme ']
    .forEach(link => assert.deepEqual(readGitHubLink(link), place, link));
  assert.deepEqual(readGitHubLink('https://github.com/ana/biblioteca-les/tree/main/docs/case'), { ...place, branch: 'main', path: 'docs/case' });
  assert.deepEqual(readGitHubLink('https://github.com/ana/biblioteca-les/tree/main'), { ...place, branch: 'main' });
  assert.deepEqual(readGitHubLink('https://github.com/ana/biblioteca-les/blob/main/docs/case/BIB-Projeto.json#L10'), { ...place, branch: 'main', path: 'docs/case/BIB-Projeto.json' });
  assert.deepEqual(readGitHubLink('https://raw.githubusercontent.com/ana/biblioteca-les/refs/heads/main/docs/case/BIB-Projeto.json'), { ...place, branch: 'main', path: 'docs/case/BIB-Projeto.json' });
});

test('what is not a link of GitHub is refused', () => {
  ['', 'biblioteca', 'https://gitlab.com/ana/biblioteca', 'https://github.com/ana', 'ana/biblioteca/docs', 'http://exemplo.com'].forEach(link => assert.equal(readGitHubLink(link), null, link));
});

test('the project is the file with the name the tool gives, and never the example of the template', () => {
  assert.deepEqual(projectFilesAmong(['AGENTE.md', 'exemplo-acervo.json', 'BIB-Projeto.json', 'BIB-Projeto-atividade-02.json']), ['BIB-Projeto.json']);
  assert.deepEqual(projectFilesAmong(['exemplo-acervo.json', 'meu.json']), ['meu.json']);
  assert.deepEqual(projectFilesAmong(['exemplo-acervo.json', 'LEIA-ME.md']), []);
  assert.equal(projectFileName({ acronym: ' BIB 2 ' }), 'BIB-2-Projeto.json');
});

test('a loose % in the name of the file does not break the link', () => {
  assert.equal(readGitHubLink('https://github.com/ana/biblioteca-les/blob/main/docs/case/100%.json').path, 'docs/case/100%.json');
});
