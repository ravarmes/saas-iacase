import test from 'node:test';
import assert from 'node:assert/strict';
import { readStored, storedText } from './storedProjects.ts';

const projects = [{ id: 'p', name: 'BIB' }];
const agreed = { p: { file: { here: 'a', file: 'b' }, room: 'c' }, deleted: { room: 'd' } };

test('the marks come back with the projects, without the ones of a deleted project', () => {
  assert.deepEqual(readStored(storedText(projects, agreed)), { projects, agreed: { p: agreed.p } });
});

test('the list saved before the marks still opens, and so does an empty one', () => {
  assert.deepEqual(readStored(JSON.stringify(projects)), { projects, agreed: {} });
  assert.deepEqual(readStored('[]'), { projects: [], agreed: {} });
});

test('the first visit has no projects', () => {
  assert.deepEqual(readStored(null), { agreed: {} });
  assert.deepEqual(readStored('{}'), { agreed: {} });
});
