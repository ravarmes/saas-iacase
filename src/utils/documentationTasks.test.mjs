import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentationTasksOf, hoursOfEach, lastDocumentationTask, waitForDocuments } from './documentationTasks.ts';
import { EMPTY_DOMAIN_MODEL } from './domainModel.ts';

const names = domainModel => documentationTasksOf({ domainModel }).map(task => task.name);

test('a project with a domain model follows the activities of the PDS/LES', () => {
  const domainModel = { ...EMPTY_DOMAIN_MODEL, contexts: [{ id: 'c', name: 'Circulação' }] };
  assert.deepEqual(names(domainModel), [
    'Descrição do Sistema', 'Modelo Conceitual', 'Requisitos', 'Regras de Negócio e Requisitos Não Funcionais', 'Contextos Delimitados', 'Cronograma de Projeto', 'Descrição dos Casos de Uso', 'Diagrama de Classes',
    'Decisões de Arquitetura', 'Modelo do Banco'
  ]);
});

test('without one, it follows the PDS/VCC, as it always did', () => {
  const vcc = ['Modelo Conceitual', 'Documento de Requisitos', 'Cronograma de Projeto', 'Descrição dos Casos de Uso', 'Diagrama de Casos de Uso', 'Diagrama de Classes', 'Banco de Dados'];
  assert.deepEqual(names(undefined), vcc);
  assert.deepEqual(names(EMPTY_DOMAIN_MODEL), vcc);
});

test('finds the last document in the schedule, for the slices to wait for it', () => {
  const task = (id, name) => ({ id, name });
  const domainModel = { ...EMPTY_DOMAIN_MODEL, contexts: [{ id: 'c', name: 'Circulação' }] };
  assert.equal(lastDocumentationTask({ domainModel, scheduleTasks: [task('09', 'Decisões de Arquitetura'), task('10', 'Modelo do Banco '), task('11', 'Emprestar')] }).id, '10');
  assert.equal(lastDocumentationTask({ domainModel, scheduleTasks: [task('11', 'Emprestar')] }), undefined);
  assert.equal(lastDocumentationTask({}), undefined);
});

test('the last document of an older schedule is also found', () => {
  const task = (id, name) => ({ id, name });
  const domainModel = { ...EMPTY_DOMAIN_MODEL, contexts: [{ id: 'c', name: 'Circulação' }] };
  assert.equal(lastDocumentationTask({ domainModel, scheduleTasks: [task('09', 'Contratos da API e do Banco')] }).id, '09');
  // The documents came before the contexts: they are the ones of the PDS/VCC
  assert.equal(lastDocumentationTask({ domainModel, scheduleTasks: [task('07', 'Banco de Dados'), task('08', 'Emprestar')] }).id, '07');
});

test('the team divides the hours of a document', () => {
  assert.deepEqual([0, 1, 3].map(people => hoursOfEach({ hours: 16 }, people)), [16, 16, 6]);
});

test('only the slices nobody gave a date to wait for the documents', () => {
  const slice = (id, extra = {}) => ({ id, name: id, status: 'Pendente', dependencies: [], predecessors: [], constraintType: 'SNET', constraintDate: '2027-02-01', linkedRequirementIds: ['RF01'], ...extra });
  const kept = [
    slice('fixed', { constraintType: 'MSO', constraintDate: '2027-04-05' }),
    slice('later', { constraintDate: '2027-05-03' }),
    slice('done', { status: 'Concluída' }),
    slice('manual', { schedulingMode: 'manual' }),
    slice('waiting', { predecessors: [{ taskId: 'x', type: 'FS', lagDays: 0 }], dependencies: ['x'] }),
    slice('meeting', { linkedRequirementIds: [] })
  ];
  const [free, ...others] = waitForDocuments([slice('free'), ...kept], 'doc', '2027-02-01');
  assert.deepEqual([free.dependencies, free.constraintType, free.constraintDate], [['doc'], 'ASAP', undefined]);
  assert.deepEqual(others, kept);
});
