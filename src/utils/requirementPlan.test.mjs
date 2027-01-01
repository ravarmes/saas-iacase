import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addPlannedTasks,
  addPlannedUseCases,
  followConceptNames,
  followUseCases,
  conceptsWithoutRequirements,
  generateConceptRequirements,
  linkTaskToRequirement,
  planTasks,
  planUseCases,
  isOutOfNumber,
  nextRequirementId,
  renumberRequirements,
  requirementIdsOfTask
} from './requirementPlan.ts';
import { postponeRequirements } from './requirementsUtils.ts';

const req = (id, name, subConcept, more = {}) => ({ id, name, actor: 'Bibliotecária', purpose: `${name}.`, subConcept, ...more });
const category = (id, name, requirements = []) => ({ id, name, description: '', requirements });

const library = (more = {}) => ({
  domainConcepts: [
    { id: 'a', name: 'Aluno', category: 'Cadastro', description: '', context: 'Circulação' },
    { id: 'e', name: 'Empréstimo', category: 'Processo', description: '', context: 'Circulação' }
  ],
  requirementsDoc: {
    functionalCategories: [
      category('c1', 'Manutenção de Cadastros', [
        req('RF01', 'Inserir Aluno', 'Aluno'),
        req('RF02', 'Alterar Aluno', 'Aluno'),
        req('RF03', 'Importar feriados', 'Geral')
      ]),
      category('c2', 'Processos de Negócio', [
        req('RF04', 'Emprestar exemplar', 'Empréstimo', { actor: 'Bibliotecária / Aluno' }),
        req('RF05', 'Cancelar empréstimo', 'Empréstimo')
      ]),
      category('c3', 'Relatórios', [req('RF06', 'Pedidos por situação', undefined, { reportKey: 'r1' })])
    ]
  },
  useCases: [],
  scheduleTasks: [],
  ...more
});

const useCase = (id, name, linkedRequirementIds, more = {}) => ({ id, code: id.replace('D', '').replace('CU', 'UC'), name, summary: '', actors: [], preConditions: [], postConditions: [], mainFlow: [], alternativeFlows: [], linkedRequirementIds, ...more });
const task = (id, name, more = {}) => ({ id, name, assignedResourceIds: [], startDate: '2026-01-05', durationHours: 8, priority: 'Média', status: 'Pendente', dependencies: [], ...more });
const summary = slices => slices.map(s => `${s.kind}: ${s.context ? `${s.context} · ` : ''}${s.name} (${s.requirementIds.join(', ')})`);
const extensions = plan => plan.extend.map(e => `${e.id} ${e.name}: ${e.requirementIds.join(', ')}`);
const keysOf = plan => [...plan.create, ...plan.extend].map(s => s.key);
const defaults = { startDate: '2026-02-02', resourceIds: [], idPrefix: 'n' };
const names = categories => categories.map(c => [c.name, c.requirements.map(r => r.name)]);

test('the query comes right after what inserts, and the slices wait for the last document', () => {
  const project = library();
  const [first] = project.requirementsDoc.functionalCategories;
  first.requirements.push(req('RF07', 'Consultar Aluno', 'Aluno'), req('RF08', 'Consultar feriados', 'Geral'));
  const plan = planTasks(project);
  assert.deepEqual(plan.create.map(({ name }) => name), ['Emprestar exemplar', 'Cancelar empréstimo', 'Inserir Aluno', 'Consultar Aluno', 'Alterar Aluno', 'Importar feriados', 'Consultar feriados', 'Pedidos por situação']);

  const [created] = addPlannedTasks([], plan, keysOf(plan), { ...defaults, afterId: '10' });
  assert.deepEqual([created.dependencies, created.predecessors, created.constraintType], [['10'], [{ taskId: '10', type: 'FS', lagDays: 0 }], 'ASAP']);
  const [anchored] = addPlannedTasks([], plan, keysOf(plan), defaults);
  assert.deepEqual([anchored.dependencies, anchored.constraintType, anchored.constraintDate], [[], 'SNET', defaults.startDate]);
});

test('what was left for later is not asked for', () => {
  const project = library();
  const requirementsDoc = postponeRequirements(project.requirementsDoc, ['RF03', 'RF05']);
  const later = { ...project, requirementsDoc };
  assert.deepEqual(planUseCases(later).create.map(({ name }) => name), ['Emprestar exemplar', 'Inserir Aluno', 'Alterar Aluno', 'Pedidos por situação']);
  assert.deepEqual(planTasks(later).create.map(({ name }) => name), ['Emprestar exemplar', 'Inserir Aluno', 'Alterar Aluno', 'Pedidos por situação']);
  // Neither by a use case that was written before the cut
  const withUseCase = { ...later, useCases: [useCase('DCU01', 'Cancelar empréstimo', ['RF05'])] };
  assert.ok(!planTasks(withUseCase).create.some(({ name }) => name === 'Cancelar empréstimo'));
  assert.deepEqual(planTasks(withUseCase).withoutRequirements, []);
  // And it comes back when it is no longer for later
  assert.equal(planTasks({ ...project, requirementsDoc: postponeRequirements(requirementsDoc, ['RF05'], false) }).create.length, 5);
});

test('registrations and events get the same four operations', () => {
  const { categories, added, skipped } = generateConceptRequirements([], library().domainConcepts, 'Bibliotecária');
  assert.deepEqual(names(categories), [
    ['Manutenção de Cadastros', ['Incluir Aluno', 'Alterar Aluno', 'Excluir Aluno', 'Visualizar Aluno']],
    ['Processos de Negócio', ['Incluir Empréstimo', 'Alterar Empréstimo', 'Excluir Empréstimo', 'Visualizar Empréstimo']],
    ['Relatórios', []]
  ]);
  assert.equal(added, 8);
  assert.deepEqual(skipped, []);
  assert.match(categories[1].requirements[2].purpose, /por engano. O histórico guarda quem excluiu/);
});

test('a concept that already has requirements is left alone, so renaming and deleting are not undone', () => {
  const { requirementsDoc, domainConcepts } = library();
  const concepts = [...domainConcepts, { id: 'r', name: 'Reserva', category: 'Processo', description: '' }];
  const { categories, added, skipped } = generateConceptRequirements(requirementsDoc.functionalCategories, concepts, 'Bibliotecária');
  assert.deepEqual(categories[1].requirements.map(r => r.name), ['Emprestar exemplar', 'Cancelar empréstimo', 'Incluir Reserva', 'Alterar Reserva', 'Excluir Reserva', 'Visualizar Reserva']);
  assert.equal(added, 4);
  assert.deepEqual(skipped, ['Aluno', 'Empréstimo']);
  assert.equal(requirementsDoc.functionalCategories[1].requirements.length, 2, 'the current document is not changed');
});

test('only the operations that were chosen become requirements', () => {
  const concepts = [
    { id: 'a', name: 'Aluno', category: 'Cadastro', description: '' },
    { id: 'd', name: 'Devolução', category: 'Processo', description: '' },
    { id: 'm', name: 'Multa', category: 'Processo', description: '' }
  ];
  const { categories, added } = generateConceptRequirements([], concepts, '', ({ id }, verb) => id === 'a' || (id === 'd' && verb === 'Incluir'));
  assert.equal(added, 5);
  assert.deepEqual(categories[1].requirements.map(({ name }) => name), ['Incluir Devolução']);
  assert.deepEqual(conceptsWithoutRequirements(categories, concepts).map(({ name }) => name), ['Multa'], 'the concept left without any is offered again');
});

test('a project drafted with an older verb does not get the concept twice', () => {
  ['Inserir', 'Remover', 'Consultar', 'Registrar', 'Cancelar'].forEach(verb => {
    const old = [{ id: 'c1', name: 'Manutenção de Cadastros', description: '', requirements: [{ id: 'RF01', name: `${verb} Aluno`, actor: '', purpose: '', linkedUseCaseIds: [] }] }];
    const { added, skipped } = generateConceptRequirements(old, [{ id: 'a', name: 'Aluno', category: 'Cadastro', description: '' }], 'Bibliotecária');
    assert.equal(added, 0, verb);
    assert.deepEqual(skipped, ['Aluno'], verb);
  });
});

test('one use case per requirement, also in a registration, the processes first', () => {
  assert.deepEqual(summary(planUseCases(library()).create), [
    'process: Circulação · Emprestar exemplar (RF04)',
    'process: Circulação · Cancelar empréstimo (RF05)',
    'registration: Circulação · Inserir Aluno (RF01)',
    'registration: Circulação · Alterar Aluno (RF02)',
    'registration: Importar feriados (RF03)',
    'report: Pedidos por situação (RF06)'
  ]);
});

test('a requirement that a use case already meets is not planned again, and one with the name of a use case joins it', () => {
  const project = library({ useCases: [useCase('DCU01', 'Matricular', ['RF01']), useCase('DCU02', 'Emprestar exemplar', [])] });
  const { create, extend } = planUseCases(project);
  assert.deepEqual(create.map(s => s.name), ['Cancelar empréstimo', 'Alterar Aluno', 'Importar feriados', 'Pedidos por situação']);
  assert.deepEqual(extensions({ extend }), ['DCU02 Emprestar exemplar: RF04']);
});

test('the chosen use cases are created with number, actors, context and requirements', () => {
  const project = library({ useCases: [useCase('DCU03', 'Alterar aluno', [])] });
  const plan = planUseCases(project);
  const useCases = addPlannedUseCases(project.useCases, plan, [plan.create[0].key, plan.extend[0].key]);
  assert.deepEqual(useCases.map(u => [u.code, u.name, u.linkedRequirementIds]), [['UC03', 'Alterar aluno', ['RF02']], ['UC04', 'Emprestar exemplar', ['RF04']]]);
  assert.deepEqual(useCases[1].actors, ['Bibliotecária', 'Aluno']);
  assert.equal(useCases[1].primaryActor, 'Bibliotecária');
  assert.equal(useCases[1].context, 'Circulação');
  assert.equal(useCases[1].summary, 'Emprestar exemplar.');
});

test('a new use case keeps every actor of the requirement and leaves the conditions for the student to write', () => {
  const project = library();
  project.requirementsDoc.functionalCategories[1].requirements[0].actor = 'Bibliotecária, Aluno / Diretor';
  const plan = planUseCases(project);
  const [created] = addPlannedUseCases([], plan, [plan.create[0].key]);
  assert.deepEqual(created.actors, ['Bibliotecária', 'Aluno', 'Diretor']);
  assert.equal(created.secondaryActor, 'Aluno, Diretor');
  assert.deepEqual([created.preConditions, created.postConditions], [[], []]);
});

test('a report takes its context to the use case and to the task', () => {
  const project = library();
  project.requirementsDoc.functionalCategories[2].requirements[0].context = ' Acervo ';
  const plan = planUseCases(project);
  const report = plan.create.find(slice => slice.kind === 'report');
  assert.equal(addPlannedUseCases([], plan, [report.key])[0].context, 'Acervo');
  const tasks = planTasks(project);
  assert.equal(addPlannedTasks([], tasks, [tasks.create.at(-1).key], defaults)[0].name, 'Acervo · Pedidos por situação');
});

test('without use cases, the tasks follow the same division of the requirements', () => {
  const plan = planTasks(library());
  assert.deepEqual(plan.create.map(s => s.name), ['Emprestar exemplar', 'Cancelar empréstimo', 'Inserir Aluno', 'Alterar Aluno', 'Importar feriados', 'Pedidos por situação']);
  const tasks = addPlannedTasks([task('01', 'Contratos')], plan, plan.create.map(s => s.key), { startDate: '2026-02-02', resourceIds: ['p1'], idPrefix: 'n' });
  assert.deepEqual(tasks.map(t => [t.name, t.durationHours, t.iteration, requirementIdsOfTask(t)]), [
    ['Contratos', 8, undefined, []],
    ['Circulação · Emprestar exemplar', 8, 1, ['RF04']],
    ['Circulação · Cancelar empréstimo', 8, 1, ['RF05']],
    ['Circulação · Inserir Aluno', 4, 2, ['RF01']],
    ['Circulação · Alterar Aluno', 4, 2, ['RF02']],
    ['Importar feriados', 4, 2, ['RF03']],
    ['Pedidos por situação', 2, 3, ['RF06']]
  ]);
  assert.equal(new Set(tasks.map(t => t.id)).size, tasks.length);
});

test('a use case linked to requirements is the slice: one task, whatever the number of requirements', () => {
  const project = library({ useCases: [useCase('DCU01', 'Emprestar', ['RF04', 'RF05'], { context: 'Balcão' }), useCase('DCU02', 'Empréstimo', [])] });
  const plan = planTasks(project);
  assert.deepEqual(summary(plan.create).slice(0, 2), ['process: Balcão · Emprestar (RF04, RF05)', 'registration: Circulação · Inserir Aluno (RF01)']);
  assert.deepEqual(plan.withoutRequirements, ['Empréstimo']);
  const tasks = addPlannedTasks([], plan, [plan.create[0].key], { startDate: '2026-02-02', resourceIds: [], idPrefix: 'n' });
  assert.equal(tasks[0].linkedUseCaseId, 'DCU01');
  assert.equal(tasks[0].durationHours, 16);
});

test('clicking again creates nothing, whether the tasks came from the use cases, the requirements or the old button', () => {
  const planned = library();
  const plan = planTasks(planned);
  const scheduleTasks = addPlannedTasks([], plan, plan.create.map(s => s.key), { startDate: '2026-02-02', resourceIds: [], idPrefix: 'n' });
  assert.deepEqual(planTasks({ ...planned, scheduleTasks }).create, []);

  // Activity 4 comes after the schedule: the use cases of the same requirements take the tasks that are there
  const useCases = addPlannedUseCases([], planUseCases(planned), planUseCases(planned).create.map(s => s.key));
  assert.deepEqual(planTasks({ ...planned, scheduleTasks, useCases }).create, []);
  assert.deepEqual(planTasks({ ...planned, scheduleTasks, useCases }).extend, []);

  const old = ['RF01', 'RF02', 'RF03', 'RF04', 'RF05', 'RF06'].map((id, i) => task(`0${i}`, `[${id}] - x`, i % 2 ? { linkedRequirementId: id } : {}));
  assert.deepEqual(planTasks({ ...planned, scheduleTasks: old, useCases }).create, []);
  assert.deepEqual(planTasks({ ...planned, scheduleTasks: old, useCases }).extend, []);
});

test('a requirement split in several use cases keeps its task for the first one and asks for the others', () => {
  const project = library({
    useCases: [useCase('DCU01', 'Abrir pedido', ['RF04']), useCase('DCU02', 'Enviar pedido', ['RF04'])],
    scheduleTasks: [task('01', 'Comprar exemplares', { linkedRequirementId: 'RF04' })]
  });
  assert.deepEqual(planTasks(project).create.filter(s => s.requirementIds.includes('RF04')).map(s => s.name), ['Enviar pedido']);
});

test('a requirement joins the task that already has its name', () => {
  const project = library({ scheduleTasks: [task('01', 'Circulação · Alterar Aluno', { linkedRequirementIds: [] })] });
  const plan = planTasks(project);
  assert.deepEqual(extensions(plan), ['01 Circulação · Alterar Aluno: RF02']);
  assert.equal(addPlannedTasks(project.scheduleTasks, plan, [], defaults)[0], project.scheduleTasks[0], 'the student may refuse it');
  const [first] = addPlannedTasks(project.scheduleTasks, plan, keysOf(plan), defaults);
  assert.deepEqual(requirementIdsOfTask(first), ['RF02']);
  assert.equal(first.durationHours, 8, 'the hours someone estimated are not touched');
});

test('until the first use case, deleting a requirement renumbers the next ones and the links follow them', () => {
  const project = library({
    scheduleTasks: [
      task('01', '[RF05] - Cancelar empréstimo', { linkedRequirementId: 'RF05' }),
      task('02', '[RF02] - Alterar Aluno', { linkedRequirementId: 'RF02' }),
      task('03', 'Manter Aluno', { linkedRequirementIds: ['RF01', 'RF02', 'RF03'] })
    ]
  });
  const [cadastros, ...others] = project.requirementsDoc.functionalCategories;
  const functionalCategories = [{ ...cadastros, requirements: cadastros.requirements.filter(r => r.id !== 'RF02') }, ...others];
  const changed = renumberRequirements(project, { ...project.requirementsDoc, functionalCategories });

  assert.deepEqual(changed.requirementsDoc.functionalCategories.flatMap(c => c.requirements.map(r => `${r.id} ${r.name}`)), [
    'RF01 Inserir Aluno', 'RF02 Importar feriados', 'RF03 Emprestar exemplar', 'RF04 Cancelar empréstimo', 'RF05 Pedidos por situação'
  ]);
  assert.deepEqual(changed.scheduleTasks.map(t => [t.name, requirementIdsOfTask(t)]), [
    ['[RF04] - Cancelar empréstimo', ['RF04']],
    ['Alterar Aluno', []],
    ['Manter Aluno', ['RF01', 'RF02']]
  ]);
});

test('the texts that cite a requirement follow its number, and the deleted one is named as such', () => {
  const project = library({ systemDescription: { text: '', questions: [{ id: 'q', question: 'RF02 ou RF04?', answer: 'RF05' }, { id: 'p', question: 'E o prazo?' }] } });
  Object.assign(project.requirementsDoc, { generalVision: 'Do RF04 ao RF06.', businessRules: [{ id: 'RN-01', statement: 'Vale no RF04.', source: 'RF02' }, { id: 'RN-02', statement: 'Outra.' }] });
  const functionalCategories = project.requirementsDoc.functionalCategories.map(c => ({ ...c, requirements: c.requirements.filter(r => r.id !== 'RF02') }));
  const { requirementsDoc, systemDescription } = renumberRequirements(project, { ...project.requirementsDoc, functionalCategories });
  assert.deepEqual(systemDescription.questions.map(q => [q.question, q.answer]), [['requisito excluído ou RF03?', 'RF04'], ['E o prazo?', undefined]]);
  assert.equal(systemDescription.questions[1], project.systemDescription.questions[1], 'an untouched question is the same object');
  assert.equal(requirementsDoc.generalVision, 'Do RF03 ao RF05.');
  assert.deepEqual(requirementsDoc.businessRules, [{ id: 'RN-01', statement: 'Vale no RF03.', source: 'requisito excluído' }, { id: 'RN-02', statement: 'Outra.' }]);

  // Once the numbers are kept, the text goes on saying what it said
  const kept = { ...project, useCases: [useCase('DCU01', 'Emprestar', ['RF04'])] };
  const after = renumberRequirements(kept, { ...kept.requirementsDoc, functionalCategories });
  assert.equal(after.systemDescription, undefined);
  assert.equal(after.requirementsDoc.generalVision, 'Do RF04 ao RF06.');
});

test('deleting every use case does not free the numbers, and a number written another way is remembered too', () => {
  const project = library({ lastUseCaseNumber: 3 });
  assert.equal(nextRequirementId(project), 'RF07');
  const [cadastros, processos, relatorios] = project.requirementsDoc.functionalCategories;
  const odd = { ...project, requirementsDoc: { functionalCategories: [cadastros, processos, { ...relatorios, requirements: [req('RF009', 'Pedidos por situação')] }] } };
  const cut = renumberRequirements(odd, { functionalCategories: [cadastros, processos, { ...relatorios, requirements: [] }] });
  assert.equal(cut.lastRequirementNumber, 9);
});

test('from the first use case on, a requirement keeps its number and a new one gets the next that nobody had', () => {
  const project = library({
    useCases: [useCase('DCU01', 'Emprestar', ['RF04', 'RF02']), useCase('DCU02', 'Manter Aluno', ['RF01'])],
    scheduleTasks: [task('01', '[RF05] - Cancelar empréstimo', { linkedRequirementId: 'RF05' })]
  });
  const idsOf = ({ functionalCategories }) => functionalCategories.map(c => c.requirements.map(r => r.id));
  const [cadastros, ...others] = project.requirementsDoc.functionalCategories;
  assert.equal(nextRequirementId(project), 'RF07');
  assert.equal(nextRequirementId(library()), undefined, 'it still depends on the place');

  const inserted = { ...project.requirementsDoc, functionalCategories: [{ ...cadastros, requirements: [...cadastros.requirements, req('RF_TEMP', 'Remover Aluno', 'Aluno')] }, ...others] };
  const after = { ...project, ...renumberRequirements(project, inserted) };
  assert.deepEqual(idsOf(after.requirementsDoc), [['RF01', 'RF02', 'RF03', 'RF07'], ['RF04', 'RF05'], ['RF06']]);
  assert.equal(after.scheduleTasks[0], project.scheduleTasks[0]);
  assert.equal(isOutOfNumber(after), false);

  // The deleted ones leave a gap, also at the end: what cites them must not start to say something else
  const without = (from, id) => ({ ...from.requirementsDoc, functionalCategories: from.requirementsDoc.functionalCategories.map(c => ({ ...c, requirements: c.requirements.filter(r => r.id !== id) })) });
  const cut = { ...after, ...renumberRequirements(after, without(after, 'RF02')) };
  assert.deepEqual(idsOf(cut.requirementsDoc), [['RF01', 'RF03', 'RF07'], ['RF04', 'RF05'], ['RF06']]);
  assert.deepEqual(cut.useCases.map(u => u.linkedRequirementIds), [['RF04'], ['RF01']]);
  assert.equal(cut.useCases[1], project.useCases[1], 'an untouched use case is the same object');
  assert.equal(cut.lastRequirementNumber, undefined);
  const last = { ...cut, ...renumberRequirements(cut, without(cut, 'RF07')) };
  assert.equal(last.lastRequirementNumber, 7);
  assert.equal(nextRequirementId(last), 'RF08');
});

test('a repeated number, or none, is the only thing that is numbered again after the first use case', () => {
  const project = library({ useCases: [useCase('DCU01', 'Emprestar', ['RF04'])] });
  const [cadastros, ...others] = project.requirementsDoc.functionalCategories;
  const repeated = { ...project, requirementsDoc: { ...project.requirementsDoc, functionalCategories: [{ ...cadastros, requirements: [...cadastros.requirements, req('RF04', 'Remover Aluno', 'Aluno')] }, ...others] } };
  assert.equal(isOutOfNumber(repeated), true);
  const { requirementsDoc } = renumberRequirements(repeated, { ...repeated.requirementsDoc });
  assert.deepEqual(requirementsDoc.functionalCategories.flatMap(c => c.requirements.map(r => r.id)), ['RF01', 'RF02', 'RF03', 'RF04', 'RF07', 'RF05', 'RF06']);
});

test('a change that renumbers nothing writes only the document', () => {
  const project = library({ useCases: [useCase('DCU01', 'Emprestar', ['RF04', 'RF99'])] });
  const doc = { ...project.requirementsDoc, generalVision: 'nova' };
  assert.deepEqual(Object.keys(renumberRequirements(project, doc)), ['requirementsDoc']);
  assert.equal(renumberRequirements(project, doc).requirementsDoc, doc);
});

test('a requirement typed by hand with the name of an operation counts: the concept is not generated over it', () => {
  const typed = [category('c1', 'Manutenção de Cadastros', [req('RF01', 'Incluir aluno', 'Geral'), req('RF02', 'Visualizar Multa', undefined)])];
  const concepts = [...library().domainConcepts, { id: 'm', name: 'Multa', category: 'Processo', description: '' }];
  const { added, skipped } = generateConceptRequirements(typed, concepts, '');
  assert.deepEqual(skipped, ['Aluno', 'Multa']);
  assert.equal(added, 4, 'only the ones of Empréstimo');
});

test('a renamed concept keeps its requirements, fields and prototype', () => {
  const { requirementsDoc, domainConcepts } = library();
  const doc = { ...requirementsDoc, functionalCategories: requirementsDoc.functionalCategories.map(c => ({ ...c, conceptFields: { 'Empréstimo': [1] } })) };
  const renamed = domainConcepts.map(c => (c.id === 'e' ? { ...c, name: 'Empréstimo de livro' } : c));
  const after = followConceptNames(doc, domainConcepts, renamed);
  assert.deepEqual(after.functionalCategories[1].requirements.map(r => r.subConcept), ['Empréstimo de livro', 'Empréstimo de livro']);
  assert.deepEqual(after.functionalCategories[1].conceptFields, { 'Empréstimo de livro': [1] });
  assert.equal(generateConceptRequirements(after.functionalCategories, renamed, '').added, 0);
  assert.equal(followConceptNames(doc, domainConcepts, domainConcepts.map(c => ({ ...c, context: 'Acervo' }))), doc);
});

test('a use case that meets several requirements, made by hand, is kept: only what it does not meet is asked for', () => {
  const project = library({ useCases: [useCase('DCU01', 'Manter Aluno', ['RF01', 'RF02'])] });
  const { create, extend } = planUseCases(project);
  assert.deepEqual(extend, []);
  assert.deepEqual(create.filter(s => s.kind === 'registration').map(s => s.name), ['Importar feriados']);
  assert.deepEqual(planTasks(project).create.find(s => s.useCaseId).requirementIds, ['RF01', 'RF02'], 'its task meets both');
});

test('a task that already does several use cases is the task of none of them, and none is asked for again', () => {
  const planned = library({ scheduleTasks: [task('01', 'Circulação · Manter Aluno', { linkedRequirementIds: ['RF01', 'RF02'], durationHours: 16 })] });
  const useCases = [useCase('DCU01', 'Inserir Aluno', ['RF01']), useCase('DCU02', 'Alterar Aluno', ['RF02'])];
  const plan = planTasks({ ...planned, useCases });
  assert.deepEqual(plan.create.filter(s => s.kind === 'registration').map(s => s.name), ['Importar feriados']);
  assert.deepEqual([plan.extend, plan.claims], [[], {}]);

  const onlyTheFirst = planTasks({ ...planned, useCases: useCases.slice(0, 1) });
  assert.deepEqual(onlyTheFirst.claims, {}, 'the task is not of the first one written either');
  assert.deepEqual(onlyTheFirst.create.filter(s => s.kind === 'registration').map(s => s.name), ['Importar feriados']);

  const linked = [{ ...planned.scheduleTasks[0], linkedUseCaseId: 'DCU01' }];
  assert.ok(!planTasks({ ...planned, useCases, scheduleTasks: linked }).create.some(s => s.name === 'Alterar Aluno'));

  // Two use cases of the same requirement are still two tasks, even when the task there meets another requirement too
  const split = planTasks({ ...planned, useCases: [...useCases, useCase('DCU03', 'Importar alunos', ['RF01'])] });
  assert.deepEqual(split.create.filter(s => s.requirementIds.includes('RF01')).map(s => s.name), ['Importar alunos']);
});

test('a "Manter Aluno" made by hand, that says no requirement, is offered the ones of the student instead of a second set', () => {
  const useCases = [useCase('DCU01', 'Manter Aluno', [])];
  const plan = planUseCases(library({ useCases }));
  assert.deepEqual(extensions(plan), ['DCU01 Manter Aluno: RF01, RF02']);
  assert.deepEqual(plan.create.filter(s => s.kind === 'registration').map(s => s.name), ['Importar feriados']);
  assert.deepEqual(addPlannedUseCases(useCases, plan, plan.extend.map(e => e.key))[0].linkedRequirementIds, ['RF01', 'RF02']);

  const scheduleTasks = [task('01', 'Circulação · Manter aluno')];
  assert.deepEqual(extensions(planTasks(library({ scheduleTasks }))), ['01 Circulação · Manter aluno: RF01, RF02']);
});

test('an item that already says its requirement does not take another one with the same name', () => {
  const project = library({ useCases: [useCase('DCU01', 'Alterar Aluno', ['RF01'])], scheduleTasks: [task('01', 'Alterar Aluno', { linkedRequirementIds: ['RF04'] })] });
  assert.ok(planUseCases(project).create.some(s => s.requirementIds.includes('RF02')));
  assert.deepEqual(planUseCases(project).extend, []);
});

test('use cases that say no requirement are reported in both plans', () => {
  const project = library({ useCases: [useCase('DCU01', 'Empréstimo', [])] });
  assert.deepEqual(planUseCases(project).withoutRequirements, ['Empréstimo']);
  assert.deepEqual(planTasks(project).withoutRequirements, ['Empréstimo']);
});

test('a task whose use case was deleted or renumbered is not asked for again', () => {
  const before = [useCase('DCU01', 'Emprestar', ['RF04']), useCase('DCU02', 'Cancelar', ['RF05'])];
  const scheduleTasks = [task('01', 'A', { linkedUseCaseId: 'DCU01', linkedRequirementIds: ['RF04'] }), task('02', 'B', { linkedUseCaseId: 'DCU02', linkedRequirementIds: ['RF05'] })];
  assert.deepEqual(followUseCases(scheduleTasks, before, before.slice(0, 1)).map(t => t.linkedUseCaseId), ['DCU01', undefined]);
  assert.deepEqual(followUseCases(scheduleTasks, before, [before[0], { ...before[1], id: 'DCU07' }]).map(t => t.linkedUseCaseId), ['DCU01', 'DCU07']);
  assert.equal(followUseCases(scheduleTasks, before, [...before]), scheduleTasks);

  // A project saved before the links were followed
  const recreated = library({ scheduleTasks, useCases: [before[0], { ...before[1], id: 'DCU04' }] });
  const plan = planTasks(recreated);
  assert.ok(!plan.create.some(s => s.requirementIds.includes('RF05')));
  assert.equal(addPlannedTasks(scheduleTasks, plan, [], defaults)[1].linkedUseCaseId, 'DCU04');
});

test('a number typed in the name of a task goes with the link, in any format', () => {
  const both = task('01', '[RF04, RF05] - Empréstimo');
  assert.deepEqual(requirementIdsOfTask(both), ['RF04', 'RF05']);
  const one = linkTaskToRequirement(both, 'RF04', false);
  assert.deepEqual([one.name, requirementIdsOfTask(one)], ['[RF05] - Empréstimo', ['RF05']]);
  const none = linkTaskToRequirement(task('02', 'RF05 - Emprestar'), 'RF05', false);
  assert.deepEqual([none.name, requirementIdsOfTask(none)], ['Emprestar', []]);

  const project = library({ scheduleTasks: [task('01', 'RF04 - Emprestar'), task('02', 'RF05 - Cancelar')] });
  const [cadastros, processos, relatorios] = project.requirementsDoc.functionalCategories;
  const functionalCategories = [cadastros, { ...processos, requirements: processos.requirements.slice(1) }, relatorios];
  const changed = renumberRequirements(project, { ...project.requirementsDoc, functionalCategories });
  assert.deepEqual(changed.scheduleTasks.map(t => [t.name, requirementIdsOfTask(t)]), [['Emprestar', []], ['RF04 - Cancelar', ['RF04']]]);
});

test('the keys survive a renumbering, and two slices with the same name have different ones', () => {
  const project = library();
  const [cadastros, ...others] = project.requirementsDoc.functionalCategories;
  const functionalCategories = [{ ...cadastros, requirements: cadastros.requirements.slice(0, 2) }, ...others];
  const doc = renumberRequirements(project, { ...project.requirementsDoc, functionalCategories }).requirementsDoc;
  const after = keysOf(planTasks({ ...project, requirementsDoc: doc }));
  assert.deepEqual(after, keysOf(planTasks(project)).filter(key => !key.includes('feriados')));

  const twins = planTasks(library({ useCases: [useCase('DCU03', 'Emprestar', ['RF04']), useCase('DCU03', 'Emprestar', ['RF05'])] }));
  assert.equal(new Set(keysOf(twins)).size, keysOf(twins).length);
});

test('the use case with fewer requirements chooses its task first', () => {
  const project = library({
    useCases: [useCase('DCU01', 'Tudo', ['RF04', 'RF05']), useCase('DCU02', 'Só cancelar', ['RF05'])],
    scheduleTasks: [task('01', 'x', { linkedRequirementIds: ['RF05'] }), task('02', 'y', { linkedRequirementIds: ['RF04'] })]
  });
  const plan = planTasks(project);
  assert.deepEqual(plan.create.filter(s => s.useCaseId), []);
  assert.deepEqual(plan.claims, { '01': 'DCU02', '02': 'DCU01' });
});

test('a project without use cases or schedule in the file does not break', () => {
  const { requirementsDoc } = library();
  const doc = { ...requirementsDoc, functionalCategories: requirementsDoc.functionalCategories.slice(1) };
  assert.deepEqual(renumberRequirements({ requirementsDoc }, doc).useCases, []);
  assert.equal(planTasks({ requirementsDoc }).create.length, 6);
});
