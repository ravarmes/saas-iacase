import test from 'node:test';
import assert from 'node:assert/strict';
import { copyBeforeRoom, projectOfRoom, withJoinedProject, workPrintOf } from './sharedRoom.ts';

const project = (id, name) => ({ id, name });
const room = { code: 'GRUPO-7KQ2MXP4RT', projectId: 'group' };
const mine = project('mine', 'Only mine');
const group = project('group', 'Group work');

test('the change of a colleague only touches the project of the room', () => {
  const received = project('group', 'Group work, changed');
  assert.deepEqual(withJoinedProject([mine, group], room, () => received), [mine, received]);
  assert.deepEqual(withJoinedProject([group, mine], room, () => received), [received, mine]);
});

test('the project of the room keeps its id, whatever comes', () => {
  assert.deepEqual(withJoinedProject([mine, group], room, () => project('other', 'Group work')), [mine, group]);
});

test('a project deleted here does not come back with the change of a colleague', () => {
  assert.deepEqual(withJoinedProject([mine], room, () => project('group', 'Group work, changed')), [mine]);
});

test('what goes to the room is its project, and nothing outside a room', () => {
  assert.equal(projectOfRoom([mine, group], room), group);
  assert.equal(projectOfRoom([mine], room), undefined);
  assert.equal(projectOfRoom([mine, group], null), undefined);
});

test('entering the room again keeps a copy of what was done outside it, and only then', () => {
  const withWork = { id: 'group', name: 'Biblioteca', client: 'Ifes', requirementsDoc: { functionalCategories: [], supplementaryRequirements: [] } };
  const remote = { ...withWork, client: 'Outro' };
  const last = workPrintOf(withWork);
  assert.equal(copyBeforeRoom({ ...withWork, updatedAt: '2030-01-01' }, remote, last), undefined);
  assert.equal(copyBeforeRoom(remote, { ...remote }, undefined), undefined);
  const copy = copyBeforeRoom({ ...withWork, client: 'Alone' }, remote, last);
  assert.equal(copy.client, 'Alone');
  assert.equal(copy.name, 'Biblioteca (antes da sala)');
  assert.notEqual(copy.id, 'group');
});
