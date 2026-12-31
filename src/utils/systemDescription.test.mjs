import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { descriptionIssues, openQuestions } from './systemDescription.ts';

test('a question is open while it is written and has no answer', () => {
  const questions = [{ id: '1', question: 'Quantas vezes?', answer: ' ' }, { id: '2', question: 'Por quanto tempo?', answer: 'Três dias.' }, { id: '3', question: '' }];
  assert.equal(openQuestions({ text: '', questions }), 1);
});

test('says what is missing, also in a project that never had a description', () => {
  assert.deepEqual(descriptionIssues({ requirementsDoc: undefined }), ['a frase que diz para que o sistema serve', 'o que o cliente contou']);
  assert.deepEqual(descriptionIssues({ requirementsDoc: { generalVision: 'Emprestar livros.' }, systemDescription: { text: 'O aluno chega.', questions: [] } }), []);
});

test('the library of the course has a description and a question still to be asked', () => {
  const library = JSON.parse(readFileSync(new URL('../data/sampleProject.json', import.meta.url), 'utf8'));
  assert.deepEqual(descriptionIssues(library), []);
  assert.equal(openQuestions(library.systemDescription), 1);
});
