import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findProjectToReplace, isOlderThan, readProjectFile } from './projectImport.ts';

const project = (id, extra = {}) => ({ id, acronym: 'BIB', name: 'Biblioteca', updatedAt: '2026-12-30T10:00:00.000Z', requirementsDoc: {}, ...extra });

test('a file that is not a project is refused', () => {
  assert.equal(readProjectFile('{"id": "p1"}'), null);
  assert.equal(readProjectFile('not a json'), null);
  assert.equal(readProjectFile('null'), null);
  assert.equal(readProjectFile(JSON.stringify(project('p1'))).name, 'Biblioteca');
});

test('the project the file came from is found by its id, even after being renamed here', () => {
  const projects = [project('p2'), project('p1', { name: 'Biblioteca da escola' })];
  assert.equal(findProjectToReplace(projects, project('p1'), null).id, 'p1');
});

test('an imported copy has another id, so the acronym and the name also tell that it is the same project', () => {
  const projects = [project('proj-imp-1', { name: ' biblioteca ', acronym: 'bib' }), project('x', { name: 'Oficina' })];
  assert.equal(findProjectToReplace(projects, project('p1'), 'x').id, 'proj-imp-1');
  assert.equal(findProjectToReplace(projects, project('p1', { acronym: 'BU' }), null), undefined);
  assert.equal(findProjectToReplace([], project('p1'), null), undefined);
});

test('the built-in example is never the project of a file: the repository of the library has the same id and the same name', () => {
  const example = project('proj-exemplo');
  assert.equal(findProjectToReplace([example], project('proj-exemplo'), 'proj-exemplo', 'proj-exemplo'), undefined);
  assert.equal(findProjectToReplace([example, project('proj-imp-1')], project('proj-exemplo'), 'proj-exemplo', 'proj-exemplo').id, 'proj-imp-1');
});

test('among equal copies, the open one comes first, and then the last one changed', () => {
  const projects = [project('a', { updatedAt: '2026-12-01T10:00:00.000Z' }), project('b', { updatedAt: '2026-12-20T10:00:00.000Z' })];
  assert.equal(findProjectToReplace(projects, project('p1'), 'a').id, 'a');
  assert.equal(findProjectToReplace(projects, project('p1'), 'z').id, 'b');
});

test('a file older than the project here is pointed out, and a missing date says nothing', () => {
  const old = project('a', { updatedAt: '2026-12-01T10:00:00.000Z' });
  assert.equal(isOlderThan(old, project('b')), true);
  assert.equal(isOlderThan(project('b'), old), false);
  assert.equal(isOlderThan(project('a', { updatedAt: undefined }), old), false);
});
