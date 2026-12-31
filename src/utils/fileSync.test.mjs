import test from 'node:test';
import assert from 'node:assert/strict';
import { contentOf, fileTextOf, nextStep, partsThatDiffer, printOf } from './fileSync.ts';

const base = { here: 'a', file: 'b' };

test('only the side that changed goes to the other', () => {
  assert.equal(nextStep(base, { here: 'a', file: 'b' }, false), 'nothing');
  assert.equal(nextStep(base, { here: 'x', file: 'b' }, false), 'write');
  assert.equal(nextStep(base, { here: 'a', file: 'x' }, false), 'read');
});

test('when both changed, the student decides, unless they say the same', () => {
  assert.equal(nextStep(base, { here: 'x', file: 'y' }, false), 'ask');
  assert.equal(nextStep(base, { here: 'x', file: 'y' }, true), 'agree');
  assert.equal(nextStep(undefined, base, false), 'ask');
  assert.equal(nextStep(undefined, base, true), 'agree');
});

test('the date alone is not a change', () => {
  const project = { id: 'p', name: 'BIB', updatedAt: '2026-01-01' };
  assert.equal(contentOf(project), contentOf({ ...project, updatedAt: '2027-01-01' }));
  assert.notEqual(printOf(contentOf(project)), printOf(contentOf({ ...project, name: 'LOC' })));
});

test('the last line of the file stays as it was', () => {
  assert.equal(fileTextOf({ id: 'p' }, '{}\n'), '{\n  "id": "p"\n}\n');
  assert.equal(fileTextOf({ id: 'p' }, '{}'), '{\n  "id": "p"\n}');
});

test('what changed is told with the names of the menu', () => {
  const project = { id: 'p', name: 'BIB', useCases: [], classDiagram: { nodes: [] }, updatedAt: '1' };
  assert.deepEqual(partsThatDiffer(project, { ...project, updatedAt: '2' }), []);
  assert.deepEqual(partsThatDiffer(project, { ...project, useCases: [1], client: 'Ifes' }), ['Casos de Uso', 'Dados do projeto']);
});

test('the order of the fields is not a change, because the room does not keep it', () => {
  const project = { id: 'p', name: 'BIB', useCases: [{ id: 'u', name: 'Emprestar' }], updatedAt: '1' };
  const back = { updatedAt: '2', useCases: [{ name: 'Emprestar', id: 'u' }], name: 'BIB', id: 'p' };
  assert.equal(contentOf(project), contentOf(back));
  assert.deepEqual(partsThatDiffer(project, back), []);
  assert.notEqual(contentOf(project), contentOf({ ...back, useCases: [{ name: 'Devolver', id: 'u' }] }));
});

test('the file keeps its order, and Git only shows what changed', () => {
  const before = JSON.stringify({ id: 'p', name: 'BIB', useCases: [{ id: 'u1', name: 'A' }, { id: 'u2', name: 'B' }] }, null, 2);
  const back = { client: 'Ifes', name: 'BIB', id: 'p', useCases: [{ name: 'B', id: 'u2' }, { name: 'C', id: 'u3' }] };
  assert.equal(fileTextOf(back, before), JSON.stringify({ id: 'p', name: 'BIB', useCases: [{ id: 'u2', name: 'B' }, { id: 'u3', name: 'C' }], client: 'Ifes' }, null, 2));
});
