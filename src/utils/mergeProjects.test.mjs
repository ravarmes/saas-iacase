import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withScheduledDates } from '../services/scheduleEngine.ts';
import { mergeProjects } from './mergeProjects.ts';
import { renumberScheduleTasks } from './openedProject.ts';

const requirement = (id, name, more = {}) => ({ id, name, actor: 'Bibliotecário', purpose: '', ...more });
const task = (id, name, after = [], more = {}) => ({ id, name, assignedResourceIds: [], startDate: '2027-03-01', durationHours: 8, priority: 'Média', status: 'Pendente', dependencies: after, predecessors: after.map(taskId => ({ taskId, type: 'FS', lagDays: 0 })), constraintType: after.length ? 'ASAP' : 'SNET', schedulingMode: 'auto', ...more });
const useCase = (number, name, more = {}) => ({ id: `DCU${number}`, code: `UC${number}`, name, summary: '', actors: [], preConditions: [], postConditions: [], mainFlow: [], alternativeFlows: [], linkedRequirementIds: [], ...more });
const project = (more = {}) => ({
  id: 'p', acronym: 'BIB', name: 'Biblioteca', description: '', client: '', responsible: '', team: [], resources: [], startDate: '2027-03-01', endDate: '2027-07-01', status: 'Planning', createdAt: '', updatedAt: '2027-01-01',
  domainConcepts: [{ id: 'a', name: 'Aluno', description: '' }, { id: 'b', name: 'Obra', description: '' }],
  requirementsDoc: { generalVision: '', clientDescription: '', userDescription: '', supplementaryRequirements: [], functionalCategories: [
    { id: 'c1', name: 'Cadastros', description: '', requirements: [requirement('RF01', 'Inserir Aluno'), requirement('RF02', 'Inserir Obra')] },
    { id: 'c2', name: 'Processos', description: '', requirements: [requirement('RF03', 'Emprestar exemplar')] }
  ] },
  useCases: [], useCaseDiagram: { nodes: [], edges: [] }, conceptualModel: { nodes: [], edges: [], isConceptual: true }, classDiagram: { nodes: [], edges: [] }, scheduleTasks: [],
  ...more
});
const change = (original, edit) => { const copy = structuredClone(original); edit(copy); return copy; };
const requirementsOf = p => p.requirementsDoc.functionalCategories.map(c => c.requirements.map(r => `${r.id} ${r.name}`));
const join = (base, mine, theirs) => mergeProjects(base, mine, theirs).project;

test('with nothing changed here, what comes is the version of the group', () => {
  const base = project();
  const theirs = change(base, p => { p.client = 'Ifes'; });
  assert.equal(join(base, structuredClone(base), theirs), theirs);
});

test('changes in different places stay, whoever made them', () => {
  const base = project();
  const mine = change(base, p => { p.client = 'Ifes'; p.domainConcepts[0].description = 'Quem pega livros'; });
  const theirs = change(base, p => { p.domainConcepts[0].name = 'Leitor'; p.domainConcepts.push({ id: 'c', name: 'Exemplar' }); });
  const { project: merged, overlaps } = mergeProjects(base, mine, theirs);
  assert.equal(merged.client, 'Ifes');
  assert.deepEqual(merged.domainConcepts, [{ id: 'a', name: 'Leitor', description: 'Quem pega livros' }, { id: 'b', name: 'Obra', description: '' }, { id: 'c', name: 'Exemplar' }]);
  assert.deepEqual(overlaps, []);
});

test('in the same field the one of here stays, and it is told', () => {
  const base = project();
  const { project: merged, overlaps } = mergeProjects(base, change(base, p => { p.client = 'Aqui'; }), change(base, p => { p.client = 'Lá'; }));
  assert.equal(merged.client, 'Aqui');
  assert.deepEqual(overlaps, ['client']);
});

test('deleting takes out what nobody touched, and never what the other one was editing', () => {
  const base = project();
  const withoutBoth = change(base, p => { p.domainConcepts = []; });
  const edited = change(base, p => { p.domainConcepts[1].description = 'O livro como título'; });
  assert.deepEqual(join(base, withoutBoth, edited).domainConcepts.map(c => c.id), ['b']);
  assert.deepEqual(join(base, edited, withoutBoth).domainConcepts.map(c => c.id), ['b']);
});

test('both insert: nothing is lost, and each item stays after the one it was put after', () => {
  const base = project();
  const mine = change(base, p => p.domainConcepts.splice(1, 0, { id: 'mine', name: 'Curso' }));
  const theirs = change(base, p => p.domainConcepts.push({ id: 'theirs', name: 'Multa' }));
  assert.deepEqual(join(base, mine, theirs).domainConcepts.map(c => c.id), ['a', 'mine', 'b', 'theirs']);
});

test('a requirement inserted above does not move the change of the colleague to another one', () => {
  const base = project();
  const mine = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements = [requirement('RF01', 'Inserir Curso'), requirement('RF02', 'Inserir Aluno'), requirement('RF03', 'Inserir Obra')]; p.requirementsDoc.functionalCategories[1].requirements[0].id = 'RF04'; });
  const theirs = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements[1].purpose = 'Com ISBN'; p.requirementsDoc.functionalCategories[1].requirements.push(requirement('RF04', 'Devolver exemplar')); p.requirementsDoc.generalVision = 'Começa pelo RF03.'; });
  const merged = join(base, mine, theirs);
  assert.deepEqual(requirementsOf(merged), [['RF01 Inserir Curso', 'RF02 Inserir Aluno', 'RF03 Inserir Obra'], ['RF04 Emprestar exemplar', 'RF05 Devolver exemplar']]);
  assert.equal(merged.requirementsDoc.functionalCategories[0].requirements[2].purpose, 'Com ISBN');
  assert.equal(merged.requirementsDoc.generalVision, 'Começa pelo RF04.');
  assert.deepEqual(requirementsOf(join(base, theirs, mine)), requirementsOf(merged));
});

test('two new items with the same number: the one of here takes the next, with what cites it', () => {
  const base = project({ useCases: [useCase('01', 'Emprestar', { linkedRequirementIds: ['RF03'] })] });
  const mine = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements.push(requirement('RF04', 'Inserir Editora')); p.useCases.push(useCase('02', 'Cadastrar editora', { linkedRequirementIds: ['RF04'] })); p.requirementsDoc.businessRules = [{ id: 'RN-01', statement: 'Vale para RF04 e UC02.' }]; });
  const theirs = change(base, p => { p.requirementsDoc.functionalCategories[1].requirements.push(requirement('RF04', 'Reservar obra')); p.useCases.push(useCase('02', 'Reservar', { linkedRequirementIds: ['RF04'] })); p.requirementsDoc.businessRules = [{ id: 'RN-01', statement: 'Até três livros.' }]; });
  const merged = join(base, mine, theirs);
  assert.deepEqual(requirementsOf(merged), [['RF01 Inserir Aluno', 'RF02 Inserir Obra', 'RF05 Inserir Editora'], ['RF03 Emprestar exemplar', 'RF04 Reservar obra']]);
  assert.deepEqual(merged.useCases.map(u => [u.id, u.code, u.name, u.linkedRequirementIds]), [['DCU01', 'UC01', 'Emprestar', ['RF03']], ['DCU02', 'UC02', 'Reservar', ['RF04']], ['DCU03', 'UC03', 'Cadastrar editora', ['RF05']]]);
  assert.deepEqual(merged.requirementsDoc.businessRules, [{ id: 'RN-01', statement: 'Até três livros.' }, { id: 'RN-02', statement: 'Vale para RF05 e UC03.' }]);
});

test('the same new item on both sides, as when both read the file of the same commit, is one', () => {
  const base = project();
  const read = change(base, p => { p.requirementsDoc.businessRules = [{ id: 'RN-01', statement: 'Até três livros.' }]; p.requirementsDoc.functionalCategories[1].requirements.push(requirement('RF04', 'Devolver')); p.scheduleTasks = [task('01', 'Descrever')]; });
  const merged = join(base, change(read, p => { p.client = 'Ifes'; }), change(read, p => { p.description = 'Livros'; }));
  assert.equal(merged.requirementsDoc.businessRules.length, 1);
  assert.deepEqual(requirementsOf(merged)[1], ['RF03 Emprestar exemplar', 'RF04 Devolver']);
  assert.equal(merged.scheduleTasks.length, 1);
});

test('the tasks are found by what they are, and the links follow the new numbers', () => {
  const base = project({ scheduleTasks: [task('01', 'Descrever'), task('02', 'Modelar', ['01']), task('03', 'Implantar', ['02'])] });
  const mine = change(base, p => { p.scheduleTasks = [task('01', 'Descrever'), task('02', 'Revisar', ['01']), task('03', 'Modelar', ['01']), task('04', 'Implantar', ['03'])]; });
  const theirs = change(base, p => { p.scheduleTasks[2].durationHours = 20; p.scheduleTasks.push(task('04', 'Treinar', ['03'])); });
  const { scheduleTasks } = join(base, mine, theirs);
  assert.deepEqual(scheduleTasks.map(t => [t.id, t.name, t.durationHours, t.dependencies]), [['01', 'Descrever', 8, []], ['02', 'Revisar', 8, ['01']], ['03', 'Modelar', 8, ['01']], ['04', 'Implantar', 20, ['03']], ['05', 'Treinar', 8, ['04']]]);
});

/* The screens run the engine at each change, and a longer task moves the dates of the ones after it. */
const chain = (names, more = {}) => withScheduledDates(project({ scheduleTasks: names.map((name, i) => task(String(i + 1).padStart(2, '0'), name, i ? [String(i).padStart(2, '0')] : [])), ...more }));
const rescheduled = (original, edit) => withScheduledDates(change(original, edit));
const namesOf = p => p.scheduleTasks.map(t => t.name);
const bothWays = (base, ana, beto, look) => [[ana, beto], [beto, ana]].forEach(([mine, theirs]) => look(mergeProjects(base, mine, theirs).project));

test('a task that only had its dates moved is not one that was being edited: deleted, it stays out', () => {
  const base = chain(['Descrever', 'Modelar', 'Revisar', 'Implantar']);
  const ana = rescheduled(base, p => { p.scheduleTasks = [task('01', 'Descrever'), task('02', 'Modelar', ['01']), task('03', 'Implantar', ['02'])]; });
  const beto = rescheduled(base, p => { p.scheduleTasks[0].durationHours = 40; });
  bothWays(base, ana, beto, merged => {
    assert.deepEqual(namesOf(merged), ['Descrever', 'Modelar', 'Implantar']);
    assert.equal(merged.scheduleTasks[0].durationHours, 40);
    assert.deepEqual(merged.scheduleTasks, withScheduledDates(merged).scheduleTasks);
  });
});

test('a task put in another line is the same task, and what the colleague changed in it stays', () => {
  const base = chain(['Descrever', 'Modelar', 'Revisar', 'Treinar', 'Implantar']);
  const ana = rescheduled(base, p => { const [moved] = p.scheduleTasks.splice(3, 1); p.scheduleTasks.splice(1, 0, moved); p.scheduleTasks = renumberScheduleTasks(p.scheduleTasks); });
  const beto = rescheduled(base, p => { p.scheduleTasks[3].status = 'Concluída'; p.scheduleTasks[0].durationHours = 24; });
  bothWays(base, ana, beto, merged => {
    assert.deepEqual(namesOf(merged), ['Descrever', 'Treinar', 'Modelar', 'Revisar', 'Implantar']);
    assert.deepEqual([merged.scheduleTasks[1].status, merged.scheduleTasks[0].durationHours], ['Concluída', 24]);
  });
});

test('the start of the project and the hours of the week also move the dates', () => {
  const base = chain(['Descrever', 'Modelar', 'Implantar'], { startDate: '2027-03-01' });
  const beto = rescheduled(base, p => { p.scheduleTasks[0].durationHours = 40; });
  for (const ana of [rescheduled(base, p => { p.hoursPerWeek = 10; }), rescheduled(base, p => { p.startDate = '2027-04-05'; })]) {
    bothWays(base, ana, beto, merged => {
      assert.deepEqual([merged.hoursPerWeek, merged.startDate], [ana.hoursPerWeek, ana.startDate]);
      assert.deepEqual(merged.scheduleTasks, withScheduledDates(merged).scheduleTasks);
    });
  }
});

test('nobody touched the schedule: its dates stay as they were', () => {
  const base = project({ scheduleTasks: [task('01', 'Descrever', [], { startDate: '2020-01-01', endDate: '2020-01-01' })] });
  assert.equal(join(base, change(base, p => { p.client = 'Ifes'; }), change(base, p => { p.description = 'Livros'; })).scheduleTasks[0].startDate, '2020-01-01');
});

test('each one changes a step of the same use case', () => {
  const steps = (...actions) => actions.map((action, i) => ({ stepNumber: i + 1, action }));
  const base = project({ useCases: [useCase('01', 'Emprestar', { mainFlow: steps('Pede', 'Confere', 'Grava'), actors: ['Aluno'] })] });
  const ana = change(base, p => { p.useCases[0].mainFlow[0].action = 'O aluno pede'; p.useCases[0].actors.push('Bibliotecário'); });
  const beto = change(base, p => { p.useCases[0].mainFlow[1].action = 'O sistema confere'; p.useCases[0].actors.push('Sistema'); });
  bothWays(base, ana, beto, merged => {
    assert.deepEqual(merged.useCases[0].mainFlow, steps('O aluno pede', 'O sistema confere', 'Grava'));
    assert.deepEqual([...merged.useCases[0].actors].sort(), ['Aluno', 'Bibliotecário', 'Sistema']);
  });
  // One more step here: which one is which is a guess, so the steps stay as they are here, and it is told
  const { project: merged, overlaps } = mergeProjects(base, change(base, p => { p.useCases[0].mainFlow = steps('Pede', 'Procura', 'Confere', 'Grava'); }), beto);
  assert.equal(merged.useCases[0].mainFlow.length, 4);
  assert.deepEqual(overlaps, ['useCases/DCU01/mainFlow']);
});

test('two new criteria with the same number: the one of here takes the next', () => {
  const criterion = (number, given) => ({ number, given, when: '', then: '' });
  const base = project({ useCases: [useCase('01', 'Emprestar', { acceptanceCriteria: [criterion(1, 'Com limite')], lastCriterionNumber: 2 })] });
  const mine = change(base, p => p.useCases[0].acceptanceCriteria.push(criterion(3, 'De Ana')));
  const theirs = change(base, p => { p.useCases[0].acceptanceCriteria.push(criterion(3, 'De Beto')); p.useCases[0].acceptanceCriteria[0].then = 'Recusa'; });
  const { project: merged, overlaps } = mergeProjects(base, mine, theirs);
  assert.deepEqual(merged.useCases[0].acceptanceCriteria, [{ ...criterion(1, 'Com limite'), then: 'Recusa' }, criterion(3, 'De Beto'), criterion(4, 'De Ana')]);
  assert.deepEqual(overlaps, []);
});

test('each one deletes the last of a list: the highest number given is not something both wrote', () => {
  const base = project({ lastRequirementNumber: 3, useCases: [useCase('01', 'Emprestar')] });
  const { project: merged, overlaps } = mergeProjects(base, change(base, p => { p.lastRequirementNumber = 5; }), change(base, p => { p.lastRequirementNumber = 4; }));
  assert.equal(merged.lastRequirementNumber, 5);
  assert.deepEqual(overlaps, []);
});

test('renamed, and another one put right below: it is still the same requirement', () => {
  const base = project();
  const mine = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements = [requirement('RF01', 'Inserir Aluno'), requirement('RF02', 'Cadastrar título'), requirement('RF03', 'Inserir Editora', { purpose: 'Para as compras' })]; p.requirementsDoc.functionalCategories[1].requirements[0].id = 'RF04'; });
  const theirs = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements[1].purpose = 'Com ISBN'; p.requirementsDoc.businessRules = [{ id: 'RN-01', statement: 'Vale para RF02 e RF03.' }]; });
  bothWays(base, mine, theirs, merged => {
    assert.deepEqual(requirementsOf(merged), [['RF01 Inserir Aluno', 'RF02 Cadastrar título', 'RF03 Inserir Editora'], ['RF04 Emprestar exemplar']]);
    assert.equal(merged.requirementsDoc.functionalCategories[0].requirements[1].purpose, 'Com ISBN');
    assert.equal(merged.requirementsDoc.businessRules[0].statement, 'Vale para RF02 e RF04.');
  });
});

test('a requirement that went to another category is one, with what the colleague changed in it', () => {
  for (const base of [project(), project({ useCases: [useCase('01', 'Emprestar')] })]) {
    for (const category of ['c2', 'c3']) {
      const ana = change(base, p => {
        const [moved] = p.requirementsDoc.functionalCategories[0].requirements.splice(1, 1);
        if (category === 'c3') p.requirementsDoc.functionalCategories.push({ id: 'c3', name: 'Outros', description: '', requirements: [] });
        p.requirementsDoc.functionalCategories.find(c => c.id === category).requirements.unshift(moved);
        if (!base.useCases.length) p.requirementsDoc.functionalCategories.flatMap(c => c.requirements).forEach((r, i) => { r.id = `RF0${i + 1}`; });
      });
      const beto = change(base, p => { p.requirementsDoc.functionalCategories[0].requirements[1].purpose = 'Com ISBN'; });
      bothWays(base, ana, beto, merged => {
        const found = merged.requirementsDoc.functionalCategories.flatMap(c => c.requirements.map(r => [c.id, r.name, r.purpose])).filter(([, name]) => name === 'Inserir Obra');
        assert.deepEqual(found, [[category, 'Inserir Obra', 'Com ISBN']]);
        assert.deepEqual(requirementsOf(merged), requirementsOf(ana));
      });
    }
  }
});

test('a line to a class the other one deleted goes with it', () => {
  const node = id => ({ id, type: 'uml_class', x: 0, y: 0, width: 1, height: 1, label: id });
  const line = (id, sourceNodeId, targetNodeId) => ({ id, type: 'association', sourceNodeId, targetNodeId });
  const base = project({ classDiagram: { nodes: [node('a'), node('b'), node('c')], edges: [] } });
  const mine = change(base, p => p.classDiagram.nodes.splice(2, 1));
  const theirs = change(base, p => { p.classDiagram.edges = [line('1', 'a', 'b'), line('2', 'a', 'c')]; p.classDiagram.nodes[0].x = 50; });
  const { classDiagram } = join(base, mine, theirs);
  assert.deepEqual(classDiagram.nodes.map(n => [n.id, n.x]), [['a', 50], ['b', 0]]);
  assert.deepEqual(classDiagram.edges.map(e => e.id), ['1']);
});
