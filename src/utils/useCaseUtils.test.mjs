import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeById } from './arrayUtils.ts';
import { changeConditions, newUseCases, renumberUseCase, secondaryActorsOf, withActors, withPrimaryActor } from './useCaseUtils.ts';

const list = [{ id: 'DCU01', code: 'UC01', name: 'a' }, { id: 'DCU03', code: 'UC03', name: 'b' }, { id: 'DCU03', code: 'UC03', name: 'c' }];

test('a change lands on the current version of the use case, and on one only when the number is repeated', () => {
  assert.deepEqual(changeById(list, 'DCU03', uc => ({ ...uc, name: 'x' })).map(uc => uc.name), ['a', 'x', 'c']);
});

test('a change to a use case that a colleague deleted does nothing', () => {
  assert.equal(changeById(list, 'DCU09', uc => ({ ...uc, name: 'x' })), list);
  assert.equal(changeById(list, 'DCU03', uc => uc), list);
});

test('a repeated number is solved by giving the next free one to that position only', () => {
  assert.deepEqual(renumberUseCase(list, 2).map(uc => [uc.id, uc.code, uc.name]), [['DCU01', 'UC01', 'a'], ['DCU03', 'UC03', 'b'], ['DCU04', 'UC04', 'c']]);
});

test('the criteria typed in the postconditions follow the new number', () => {
  const legacy = [...list.slice(0, 2), { ...list[2], postConditions: ['Fim.', '[3.4] Dado a, quando b, então c.', '[1.1] De outro.'] }];
  assert.deepEqual(renumberUseCase(legacy, 2)[2].postConditions, ['Fim.', '[4.4] Dado a, quando b, então c.', '[1.1] De outro.']);
});

test('conditions are saved one per line, without the blank ones, and the same lines change nothing', () => {
  const uc = { id: 'DCU01', preConditions: ['O aluno tem matrícula ativa.'] };
  assert.deepEqual(changeConditions(uc, 'preConditions', 'O aluno tem matrícula ativa.\n\n  A bibliotecária entrou.  \n').preConditions, [
    'O aluno tem matrícula ativa.',
    'A bibliotecária entrou.'
  ]);
  assert.equal(changeConditions(uc, 'preConditions', 'O aluno tem matrícula ativa.\n'), uc);
  assert.equal(changeConditions(uc, 'postConditions', '\n'), uc);
});

test('no actor is lost between the two fields and the list', () => {
  const uc = { id: 'DCU01', actors: ['Atendente', 'Cliente', 'Gerente'] };
  assert.equal(secondaryActorsOf(uc), 'Cliente, Gerente');
  assert.equal(secondaryActorsOf({}), '');
  assert.deepEqual(withActors(uc, 'Mecânico', secondaryActorsOf(uc)).actors, ['Mecânico', 'Cliente', 'Gerente']);
  const typing = withActors(uc, 'Atendente', 'Cliente, ');
  assert.deepEqual([typing.secondaryActor, typing.actors], ['Cliente, ', ['Atendente', 'Cliente']]);
  assert.deepEqual(withActors(uc, '', '').actors, uc.actors);
});

test('a project saved when only the second actor was kept still shows the third', () => {
  const saved = { id: 'DCU01', primaryActor: 'Bibliotecária', secondaryActor: 'Aluno', actors: ['Bibliotecária', 'Aluno', 'Diretor'] };
  assert.equal(secondaryActorsOf(saved), 'Aluno, Diretor');
  assert.deepEqual(withActors(saved, 'Bibliotecário', secondaryActorsOf(saved)).actors, ['Bibliotecário', 'Aluno', 'Diretor']);
  const typedInOneName = { id: 'DCU01', primaryActor: 'Bibliotecária', secondaryActor: 'Aluno, Diretor', actors: ['Bibliotecária', 'Aluno, Diretor'] };
  assert.equal(secondaryActorsOf(typedInOneName), 'Aluno, Diretor');
  assert.equal(secondaryActorsOf(withActors(saved, 'Bibliotecária', 'Aluno')), 'Aluno');
  assert.equal(secondaryActorsOf(withActors(saved, 'Bibliotecária', '')), '');
});

test('the actor chosen as primary leaves the secondary ones', () => {
  const uc = { id: 'DCU01', actors: ['Bibliotecária', 'Aluno', 'Diretor'] };
  const changed = withPrimaryActor(uc, 'Diretor');
  assert.deepEqual([changed.primaryActor, changed.secondaryActor, changed.actors], ['Diretor', 'Aluno', ['Diretor', 'Aluno']]);
  assert.equal(withPrimaryActor(uc, 'Reitor').secondaryActor, 'Aluno, Diretor');
});

test('use cases created together take the next numbers, in the order of the names, and never one already used', () => {
  assert.deepEqual(newUseCases(['Agendar', 'Cancelar'], list).map(uc => [uc.id, uc.code, uc.name]), [['DCU04', 'UC04', 'Agendar'], ['DCU05', 'UC05', 'Cancelar']]);
  assert.deepEqual(newUseCases(['Agendar', 'Cancelar'], list, 9).map(uc => uc.code), ['UC10', 'UC11']);
  const [first, second] = newUseCases(['a', 'b'], []);
  assert.equal(first.code, 'UC01');
  assert.notEqual(first.mainFlow, second.mainFlow);
});
