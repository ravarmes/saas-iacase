import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeSchedule, durationDaysFromHours, formatHours, hoursBetween, hoursPerDayOf, hoursPerWeekOf, removeScheduleTask, sameTask, withScheduledDates } from './scheduleEngine.ts';

const task = (id, durationHours, more = {}) => ({
  id,
  name: `Tarefa ${id}`,
  assignedResourceIds: ['ana'],
  startDate: '2026-03-02',
  durationHours,
  priority: 'Média',
  status: 'Pendente',
  dependencies: [],
  predecessors: [],
  constraintType: 'ASAP',
  schedulingMode: 'auto',
  ...more
});
/** 2026-03-02 is a Monday. */
const scheduleOf = (tasks, hoursPerWeek) =>
  computeSchedule(tasks, { projectStart: '2026-03-02', levelResources: true, hoursPerDay: hoursPerDayOf({ hoursPerWeek }) });

test('a week has forty hours until the team says how many it has', () => {
  assert.equal(hoursPerWeekOf({}), 40);
  assert.equal(hoursPerWeekOf({ hoursPerWeek: 0 }), 40);
  assert.equal(hoursPerDayOf({}), 8);
  assert.equal(hoursPerDayOf({ hoursPerWeek: 8 }), 1.6);
  assert.equal(formatHours(hoursPerDayOf({ hoursPerWeek: 8 })), '1,6');
  assert.equal(formatHours(300), '300');
});

test('the same task takes more days when there are fewer hours a week', () => {
  assert.equal(durationDaysFromHours(8), 1);
  assert.equal(durationDaysFromHours(8, 1.6), 5);
  assert.equal(durationDaysFromHours(24, 0.6), 40); // 24 / 0.6 is 40.00000000000001
  assert.equal(durationDaysFromHours(9, 1.6), 6);
  assert.equal(scheduleOf([task('01', 8)]).projectFinish, '2026-03-02');
  assert.equal(scheduleOf([task('01', 8)], 8).projectFinish, '2026-03-06');
});

test('one person does one task at a time, however few the hours', () => {
  const schedule = scheduleOf([task('01', 8), task('02', 8), task('03', 4)], 8);
  assert.deepEqual(schedule.tasks.map(({ start, finish }) => [start, finish]), [
    ['2026-03-02', '2026-03-06'],
    ['2026-03-09', '2026-03-13'],
    ['2026-03-16', '2026-03-18']
  ]);
  assert.deepEqual(schedule.overAllocations, []);
  assert.equal(schedule.levelingUnresolved, false);
});

test('the last day of a task still has room for a short one', () => {
  const schedule = scheduleOf([task('01', 12), task('02', 4)]);
  assert.deepEqual(schedule.tasks.map(({ start, finish }) => [start, finish]), [
    ['2026-03-02', '2026-03-03'],
    ['2026-03-03', '2026-03-03']
  ]);
});

test('a short task does not go ahead of the one above it in the list', () => {
  const schedule = scheduleOf([task('01', 4), task('02', 8), task('03', 4)]);
  assert.deepEqual(schedule.tasks.map(({ start }) => start), ['2026-03-02', '2026-03-03', '2026-03-04']);
});

test('who waited for a deleted task waits for what it waited for', () => {
  const after = (...ids) => ({ predecessors: ids.map(taskId => ({ taskId, type: 'FS', lagDays: 0 })), dependencies: ids });
  const tasks = [task('01', 8), task('02', 8, after('01')), task('03', 8, after('02')), task('04', 8, after('01', '02'))];
  const left = removeScheduleTask(tasks, '02');
  assert.deepEqual(left.map(({ id, dependencies }) => [id, dependencies]), [['01', []], ['03', ['01']], ['04', ['01']]]);
  assert.equal(scheduleOf(left).byId['03'].start, '2026-03-03');
  assert.deepEqual(removeScheduleTask(tasks, '99').map(({ id }) => id), ['01', '02', '03', '04']);
});

test('the task a field was opened in is found after the ids change', () => {
  const [first, second, third] = [task('01', 8), task('02', 8), task('03', 8)];
  // A colleague deleted the first one, and the others moved up
  const now = [{ ...second, id: '01' }, { ...third, id: '02' }];
  assert.equal(sameTask(now, second), now[0]);
  assert.equal(sameTask(now, third), now[1]);
  assert.equal(sameTask(now, first), undefined);
  assert.equal(sameTask([first, second], second), second);
  // Two with the same name: the id decides, and without it nobody guesses
  const twins = [{ ...first, name: 'Tela' }, { ...second, name: 'Tela' }];
  assert.equal(sameTask(twins, twins[1]), twins[1]);
  assert.equal(sameTask(twins, { ...third, name: 'Tela' }), undefined);
});

test('the dates of the project follow its hours and its start', () => {
  const project = { startDate: '2026-03-02', hoursPerWeek: 8, scheduleTasks: [task('01', 8), task('02', 8)] };
  assert.deepEqual(withScheduledDates(project).scheduleTasks.map(({ startDate, endDate }) => [startDate, endDate]), [['2026-03-02', '2026-03-06'], ['2026-03-09', '2026-03-13']]);
  const untouched = { startDate: '2026-03-02', scheduleTasks: [] };
  assert.equal(withScheduledDates(untouched), untouched);
});

test('the hours somebody has until the promised date', () => {
  assert.equal(hoursBetween({ hoursPerWeek: 8 }, '2026-03-02', '2026-03-13'), 16);
  assert.equal(hoursBetween({}, '2026-03-02', '2026-03-06'), 40);
  assert.equal(hoursBetween({}, '2026-03-02', '2026-03-01'), 0);
});

test('a whole semester at eight hours a week is still leveled', () => {
  const tasks = Array.from({ length: 45 }, (_, index) => task(String(index + 1).padStart(2, '0'), 8, { assignedResourceIds: [['ana', 'bia', 'caio'][index % 3]] }));
  const schedule = scheduleOf(tasks, 8);
  assert.equal(schedule.levelingUnresolved, false);
  assert.deepEqual(schedule.overAllocations, []);
  // Fifteen tasks each, one a week
  assert.equal(schedule.totalWorkingDays, 75);
});
