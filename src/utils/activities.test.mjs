import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTIVITIES_OF_VIEW, activityNumbers } from './activities.ts';

const all = Object.values(ACTIVITIES_OF_VIEW).flat();

test('every activity made or seen on a screen has its phrase and its guide, with the same number', () => {
  assert.deepEqual([...new Set(all.map(({ number }) => number))].sort(), ['01', '02', '03', '04', '05', '06', '07', '08', '10']);
  all.forEach(({ number, phrase, guide }) => {
    assert.match(phrase, new RegExp(`^(Elabore|Confira) a atividade ${number}$`));
    assert.match(guide, new RegExp(`/processo/atividades/${number}-[a-z-]+\\.html$`));
  });
});

test('the AI only elaborates what is not of the student alone', () => {
  const asked = [...new Set(all.filter(({ phrase }) => phrase.startsWith('Elabore')).map(({ number }) => number))].sort();
  assert.deepEqual(asked, ['04', '07', '08', '10']);
});

test('the requirements document serves two activities, and the project manager none', () => {
  assert.equal(activityNumbers('requirements'), '03 e 04');
  assert.equal(activityNumbers('projects'), '');
});
