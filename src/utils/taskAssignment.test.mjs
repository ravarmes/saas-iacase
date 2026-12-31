import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effortOf, unassignedNote, unassignedTasks } from './taskAssignment.ts';

const people = [{ id: 'r1', name: 'Ana' }, { id: 'r2', name: 'Bruno' }];
const task = (id, assignedResourceIds) => ({ id, name: id, assignedResourceIds });

test('the hours are of each person in the task', () => {
  const hours = (assignedResourceIds, durationHours) => effortOf({ ...task('a', assignedResourceIds), durationHours }, people);
  assert.equal(hours(['r1'], 6), 6);
  assert.equal(hours(['r1', 'r2'], 6), 12);
  assert.equal(hours(['r1', 'gone'], 6), 6);
  assert.equal(hours([], undefined), 8);
});

test('a task of somebody who left the team belongs to nobody', () => {
  const tasks = [task('a', ['r1']), task('b', []), task('c', undefined), task('d', ['gone'])];
  assert.deepEqual(unassignedTasks(tasks, people).map(t => t.id), ['b', 'c', 'd']);
});

test('the note says that neither the deadline nor the cost can be trusted while a task has no owner', () => {
  assert.equal(unassignedNote([task('a', ['r1'])], people), '');
  assert.equal(unassignedNote([], people), '');
  assert.match(unassignedNote([task('a', [])], people), /^1 tarefa está sem ninguém\. .*prazo.*custo/);
  assert.match(unassignedNote([task('a', []), task('b', [])], people), /^2 tarefas estão sem ninguém\. .*prazo.*custo/);
});
