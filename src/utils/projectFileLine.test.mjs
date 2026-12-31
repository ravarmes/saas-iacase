import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectFileLine } from './projectFileLine.ts';

const PATH = 'docs/case/BIB-Projeto.json';
const line = (status, canOpenFolder = true) => projectFileLine(status && { path: PATH, status }, canOpenFolder);

test('a project that is only in the browser says the AI does not see it, and offers the folder', () => {
  assert.match(line(undefined).text, /IA não vê/);
  assert.deepEqual([line(undefined).tone, line(undefined).action], ['attention', { label: 'Abrir a pasta do repositório', does: 'open' }]);
});

test('a browser that does not open folders says how to take the file there and back', () => {
  const { text, action } = line(undefined, false);
  assert.match(text, /Backup JSON.*docs\/case.*Abrir/s);
  assert.equal(action, undefined);
});

test('the file of the last visit asks for the permission, with its name on the button', () => {
  assert.deepEqual([line('waiting').tone, line('waiting').action], ['attention', { label: 'Reconectar BIB-Projeto.json', does: 'reconnect' }]);
  assert.match(line('waiting').text, /não chega à IA/);
});

test('a linked project says which file the AI reads, and asks for nothing', () => {
  assert.equal(line('saved').tone, 'ok');
  assert.match(line('saved').text, /mesmo arquivo.*docs\/case\/BIB-Projeto\.json/);
  assert.equal(line('saved').action, undefined);
});

test('any problem with the file is told before the phrase is copied, and leads to what to do', () => {
  for (const status of ['conflict', 'older', 'unreadable', 'missing', 'failed']) {
    assert.deepEqual([line(status).tone, line(status).action], ['problem', { label: 'Ver o que fazer', does: 'details' }], status);
  }
});
