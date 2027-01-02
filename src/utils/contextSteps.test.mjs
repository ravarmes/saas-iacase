import test from 'node:test';
import assert from 'node:assert/strict';
import { placeClass,
  affinitiesOf,
  answerComparison,
  classesWithoutConcept,
  clustersOf,
  comparisonIssues,
  conceptsWithoutGroup,
  factsOfPair,
  mapHints,
  moveConcept,
  nameCluster,
  pendingPairs,
  planOf,
  removeComparison,
  restartPlan,
  startPlan,
  stepsDone,
  suggestGroups,
  verdictOf
} from './contextSteps.ts';
import { EMPTY_DOMAIN_MODEL, removeContext, withDomainLists } from './domainModel.ts';

const concept = (name, category, extra = {}) => ({ id: name, name, category, description: '', ...extra });
const node = (label, extra = {}) => ({ id: `n-${label}`, type: 'uml_class', x: 0, y: 0, width: 160, height: 120, label, ...extra });
const line = (a, b) => ({ id: `${a}-${b}`, type: 'association', sourceNodeId: `n-${a}`, targetNodeId: `n-${b}` });
const req = (name, subConcept, rules = [], actor = 'Bibliotecária') => ({ id: name, name, subConcept, actor, purpose: '', businessRuleIds: rules });

const library = (extra = {}) => ({
  domainConcepts: [
    concept('Aluno', 'Cadastro'),
    concept('Obra', 'Cadastro'),
    concept('Fornecedor', 'Cadastro'),
    concept('Empréstimo', 'Processo'),
    concept('Multa', 'Processo'),
    concept('Catalogação de obras', 'Processo'),
    concept('Compra', 'Processo')
  ],
  requirementsDoc: {
    functionalCategories: [
      { id: 'a', name: 'Manutenção de Cadastros', requirements: [req('Consultar Aluno', 'Aluno', ['RN-02'])] },
      {
        id: 'b',
        name: 'Processos de Negócio',
        requirements: [
          req('Inserir Empréstimo', 'Empréstimo', ['RN-01', 'RN-02'], 'Bibliotecária, Aluno'),
          req('Quitar multa', 'Multa', ['RN-01']),
          req('Inserir Obra', 'Catalogação de obras', [], 'Catalogadora'),
          req('Inserir Pedido', 'Compra', ['RN-09']),
          req('Enviar pedido', 'Compra', ['RN-09'])
        ]
      },
      { id: 'c', name: 'Relatórios', requirements: [{ ...req('Compras por mês', undefined, ['RN-01']), context: 'Compras' }] }
    ],
    supplementaryRequirements: []
  },
  useCases: [],
  classDiagram: { isConceptual: true, nodes: ['Aluno', 'Obra', 'Emprestimo', 'Pedido'].map(label => node(label)), edges: [line('Aluno', 'Emprestimo'), line('Pedido', 'Obra')] },
  ...extra
});
const namesOf = project => planOf(project).groups.map(({ conceptIds }) => conceptIds.join(', '));
const idOf = (project, name) => planOf(project).groups.find(({ conceptIds }) => conceptIds.includes(name)).id;
const answers = (words, people, rules, records) => ({ words, people, rules, records });
const SAME = answers('igual', 'igual', 'igual', 'igual');
const DIFFERENT = answers('muda', 'muda', 'muda', 'muda');
const compare = (project, a, b, patch) => answerComparison(project, [idOf(project, a), idOf(project, b)], patch);

test('each event starts a group, with the registrations it uses the most', () => {
  const project = startPlan(library());
  assert.deepEqual(namesOf(project), ['Empréstimo, Aluno', 'Multa', 'Catalogação de obras, Obra', 'Compra', 'Fornecedor']);
  assert.deepEqual(conceptsWithoutGroup(project), []);
  assert.deepEqual(stepsDone(project), [true, false, false, false]);
  // No context yet: nothing gets a colour before the third step
  assert.ok(project.domainConcepts.every(({ context }) => context === undefined));
});

test('says why a registration went to that event', () => {
  const [aluno, obra] = library().domainConcepts;
  assert.deepEqual(affinitiesOf(library(), aluno).map(({ event, points, reasons }) => [event.name, points, reasons]), [
    ['Empréstimo', 4, ['linha no modelo', 'RN-02 em comum']]
  ]);
  // Pedido is not a concept: its line counts for Compra, whose requirements name it
  assert.deepEqual(affinitiesOf(library(), obra).map(({ event, points }) => [event.name, points]), [['Catalogação de obras', 3], ['Compra', 3]]);
});

test('the line of the model weighs more than the name of the event', () => {
  const workshop = {
    domainConcepts: [concept('Carro', 'Cadastro'), concept('Entrega do Carro', 'Processo'), concept('Ordem de Serviço', 'Processo')],
    requirementsDoc: {
      functionalCategories: [
        {
          id: 'b',
          name: 'Processos de Negócio',
          requirements: ['Registrar Entrega do Carro', 'Cancelar Entrega do Carro', 'Consultar Entrega do Carro'].map(name => req(name, 'Entrega do Carro'))
        }
      ]
    },
    useCases: [],
    classDiagram: { isConceptual: true, nodes: ['Carro', 'OrdemDeServico'].map(label => node(label)), edges: [line('Carro', 'OrdemDeServico')] }
  };
  // Its requirements name the car only because the event does, and that counts once
  assert.deepEqual(affinitiesOf(workshop, workshop.domainConcepts[0]).map(({ event, points, reasons }) => [event.name, points, reasons]), [
    ['Ordem de Serviço', 3, ['linha no modelo']],
    ['Entrega do Carro', 2, ['está no nome do evento']]
  ]);
  assert.deepEqual(namesOf(startPlan(workshop)), ['Entrega do Carro', 'Ordem de Serviço, Carro']);
});

test('a project without requirements and classes still gets its groups', () => {
  const bare = { domainConcepts: library().domainConcepts, useCases: [] };
  // "Catalogação de obras" has Obra in its name
  assert.equal(suggestGroups(bare).length, 6);
  assert.equal(pendingPairs(startPlan(bare)).length, 0);
  assert.deepEqual(stepsDone(startPlan(bare)), [true, false, false, false], 'nothing touches, so nothing was compared');
  assert.deepEqual(clustersOf(bare), []);
  assert.deepEqual(stepsDone({}), [false, false, false, false]);
});

test('moves a concept between groups, and an empty group goes away with its comparisons', () => {
  let project = compare(startPlan(library()), 'Empréstimo', 'Multa', SAME);
  project = moveConcept(project, 'Multa', idOf(project, 'Compra'));
  assert.deepEqual(namesOf(project), ['Empréstimo, Aluno', 'Catalogação de obras, Obra', 'Compra, Multa', 'Fornecedor']);
  assert.deepEqual(planOf(project).comparisons, []);
  project = moveConcept(project, 'Aluno');
  assert.equal(namesOf(project).at(-1), 'Aluno');
  assert.equal(moveConcept(project, 'Aluno'), project);
});

test('three or four clues decide, and two for each side wait for the team', () => {
  assert.equal(verdictOf(DIFFERENT).decision, 'separar');
  assert.equal(verdictOf(answers('muda', 'igual', 'muda', 'muda')).decision, 'separar');
  assert.equal(verdictOf(answers('igual', 'igual', 'igual', 'muda')).decision, 'juntar');
  assert.equal(verdictOf({ words: 'igual', people: 'igual', rules: 'igual' }).decision, undefined);
  const tie = answers('igual', 'igual', 'muda', 'muda');
  assert.deepEqual(verdictOf(tie), { same: 2, different: 2, isTie: true, decision: undefined });
  assert.equal(verdictOf({ ...tie, decision: 'juntar' }).decision, 'juntar');
  // A decision left from a tie does not overrule the clues
  assert.equal(verdictOf({ ...DIFFERENT, decision: 'juntar' }).decision, 'separar');
});

test('compares only the groups that touch, and joining two takes the other pairs away', () => {
  let project = startPlan(library());
  const titles = () => pendingPairs(project).map(({ sides }) => sides.map(({ title }) => title).join(' × '));
  assert.deepEqual(titles(), ['Catalogação de obras × Compra', 'Empréstimo × Multa']);
  project = compare(project, 'Empréstimo', 'Multa', { words: 'igual' });
  assert.equal(titles()[0], 'Empréstimo × Multa', 'the one already started comes first');
  project = compare(project, 'Empréstimo', 'Multa', SAME);
  assert.deepEqual(titles(), ['Catalogação de obras × Compra']);
  assert.deepEqual(clustersOf(project)[0].conceptIds, ['Empréstimo', 'Aluno', 'Multa']);
  project = compare(project, 'Compra', 'Obra', DIFFERENT);
  assert.deepEqual(titles(), []);
  assert.equal(stepsDone(project)[1], true);
  assert.equal(planOf(removeComparison(project, [idOf(project, 'Compra'), idOf(project, 'Obra')])).comparisons.length, 1);
});

test('brings what the project says about the two sides', () => {
  const project = startPlan(library());
  const facts = factsOfPair(project, [idOf(project, 'Empréstimo'), idOf(project, 'Multa')]);
  assert.deepEqual(facts.sharedRules, ['RN-01']);
  assert.deepEqual(facts.sides.map(({ people }) => people), [['Bibliotecária', 'Aluno'], ['Bibliotecária']]);
  assert.deepEqual(facts.sides.map(({ rules }) => rules), [['RN-02'], []]);
  assert.deepEqual(factsOfPair(project, [idOf(project, 'Compra'), idOf(project, 'Obra')]).lines, ['Pedido e Obra']);
});

test('the shared words come from the name and from the purpose of the requirements', () => {
  const project = startPlan(library());
  const words = changed => factsOfPair(changed, [idOf(changed, 'Empréstimo'), idOf(changed, 'Multa')]).sharedWords;
  // Each name has only the concept of the requirement: "Inserir Empréstimo", "Quitar multa"
  assert.deepEqual(words(project), []);
  const purposes = { 'Inserir Empréstimo': 'Registrar a saída para o aluno.', 'Quitar multa': 'Registrar o que os alunos pagaram pelo atraso do empréstimo.' };
  const withPurposes = structuredClone(project);
  withPurposes.requirementsDoc.functionalCategories[1].requirements.forEach(item => Object.assign(item, { purpose: purposes[item.name] ?? '' }));
  assert.deepEqual(words(withPurposes), ['Aluno', 'Empréstimo']);
  // The purpose is only a clue for the comparison: the groups do not change because of it
  assert.deepEqual(affinitiesOf(withPurposes, withPurposes.domainConcepts[0]), affinitiesOf(project, project.domainConcepts[0]));
});

test('warns of a comparison that another one contradicts, and of a tie without a reason', () => {
  let project = startPlan(library());
  project = compare(project, 'Empréstimo', 'Multa', SAME);
  project = compare(project, 'Multa', 'Compra', SAME);
  project = compare(project, 'Empréstimo', 'Compra', DIFFERENT);
  assert.deepEqual(comparisonIssues(project), ['Empréstimo e Compra ficaram separados nesta comparação e juntos por causa de outra. Reveja uma das duas.']);
  project = compare(project, 'Empréstimo', 'Compra', { ...answers('igual', 'igual', 'muda', 'muda'), decision: 'juntar' });
  assert.match(comparisonIssues(project)[0], /empataram/);
  assert.deepEqual(comparisonIssues(compare(project, 'Empréstimo', 'Compra', { reason: 'Mesma equipe' })), []);
});

test('naming a cluster registers the context and takes it to the concepts and to their classes', () => {
  let project = compare(startPlan(library()), 'Empréstimo', 'Multa', SAME);
  project = nameCluster(project, idOf(project, 'Multa'), ' Circulação ');
  assert.deepEqual(project.domainModel.contexts.map(({ name }) => name), ['Circulação']);
  assert.deepEqual(project.domainModel.subdomains.map(({ name }) => name), ['Circulação']);
  assert.deepEqual(project.domainConcepts.filter(({ context }) => context === 'Circulação').map(({ name }) => name), ['Aluno', 'Empréstimo', 'Multa']);
  assert.deepEqual(project.classDiagram.nodes.map(({ context }) => context), ['Circulação', undefined, 'Circulação', undefined]);
  // A second group cannot take the same name
  assert.equal(nameCluster(project, idOf(project, 'Compra'), 'circulação'), project);
  project = nameCluster(project, idOf(project, 'Compra'), 'Compras');
  assert.equal(project.classDiagram.nodes.find(({ label }) => label === 'Pedido').context, 'Compras');
  assert.deepEqual(classesWithoutConcept(project).map(({ label }) => label), ['Pedido']);
});

test('the concept, its class and its term follow the group they go to', () => {
  let project = startPlan(library({ domainModel: { ...EMPTY_DOMAIN_MODEL, glossary: [{ id: 't', term: 'Aluno' }, { id: 'u', term: 'aluno', context: 'Avisos' }] } }));
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  project = nameCluster(project, idOf(project, 'Compra'), 'Compras');
  assert.deepEqual(project.domainModel.glossary.map(({ context }) => context), ['Circulação', 'Avisos']);
  project = moveConcept(project, 'Aluno', idOf(project, 'Compra'));
  const contextsOf = () => [project.domainConcepts[0].context, project.classDiagram.nodes[0].context, project.domainModel.glossary[0].context];
  assert.deepEqual(contextsOf(), ['Compras', 'Compras', 'Compras']);
  project = moveConcept(project, 'Aluno');
  assert.deepEqual(contextsOf(), [undefined, undefined, undefined]);
});

test('separating what was joined leaves the name with the first group only', () => {
  let project = compare(startPlan(library()), 'Empréstimo', 'Multa', SAME);
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  project = compare(project, 'Empréstimo', 'Multa', DIFFERENT);
  assert.deepEqual(clustersOf(project).slice(0, 2).map(({ context }) => context?.name), ['Circulação', undefined]);
  assert.equal(project.domainConcepts.find(({ name }) => name === 'Multa').context, undefined);
});

test('a project that already has contexts starts from them, and keeps every context', () => {
  const ready = library();
  ready.domainConcepts = ready.domainConcepts.map((item, i) => ({ ...item, context: i % 2 ? 'Acervo' : 'Circulação' }));
  const project = startPlan(ready);
  assert.deepEqual(clustersOf(project).map(({ context, conceptIds }) => [context.name, conceptIds.length]), [['Circulação', 4], ['Acervo', 3]]);
  assert.deepEqual(project.domainConcepts, ready.domainConcepts);
});

test('a context changed in the file, outside the steps, is the one that counts', () => {
  let project = startPlan(library());
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  project = { ...project, domainConcepts: project.domainConcepts.map(item => (item.name === 'Multa' ? { ...item, context: 'Circulação' } : item)) };
  assert.deepEqual(clustersOf(project)[0].conceptIds, ['Empréstimo', 'Aluno', 'Multa']);
  // A deleted concept leaves its group, and a new one waits for a group
  project = { ...project, domainConcepts: [...project.domainConcepts.filter(({ name }) => name !== 'Compra'), concept('Reserva', 'Processo')] };
  assert.ok(!namesOf(project).includes('Compra'));
  assert.deepEqual(conceptsWithoutGroup(project).map(({ name }) => name), ['Reserva']);
});

test('starting again keeps the contexts, without concepts, and a removed context leaves the group without a name', () => {
  let project = nameCluster(startPlan(library()), 'x', 'Circulação');
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  const again = restartPlan(project);
  assert.equal(again.domainModel.contexts.length, 1);
  assert.ok(again.domainConcepts.every(({ context }) => !context));
  // The name of a context without concepts can be given to a group
  assert.equal(nameCluster(again, idOf(again, 'Multa'), 'Circulação').domainModel.contexts.length, 1);
  const removed = { ...project, domainModel: removeContext(project.domainModel, project.domainModel.contexts[0].id) };
  assert.equal(clustersOf(removed)[0].context, undefined);
});

test('a rule that holds on both sides asks for an arrow, also when one side is a report', () => {
  let project = startPlan(library());
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  project = nameCluster(project, idOf(project, 'Compra'), 'Compras');
  project = nameCluster(project, idOf(project, 'Obra'), 'Acervo');
  assert.deepEqual(mapHints(project).map(({ evidence }) => evidence), ['há uma linha entre Pedido e Obra', 'RN-01 vale dos dois lados']);
  const [circulation, purchases] = project.domainModel.contexts;
  const relations = [{ id: 'r', supplierId: purchases.id, consumerId: circulation.id }];
  assert.equal(mapHints({ ...project, domainModel: { ...project.domainModel, relations } }).length, 1);
});

test('a file with a plan written by hand opens', () => {
  assert.deepEqual(withDomainLists({ contextPlan: { groups: [{ id: 'g' }], comparisons: [{ words: 'igual' }] } }).contextPlan, { groups: [{ id: 'g', conceptIds: [] }], comparisons: [] });
  assert.deepEqual(withDomainLists({ contextPlan: {} }).contextPlan, { groups: [], comparisons: [] });
  assert.ok(!('contextPlan' in withDomainLists({})));
});

const contextOf = (project, name) => project.domainConcepts.find(item => item.name === name).context;
/** Multa and Compra are together only because each one was joined to Empréstimo. */
const star = () => {
  const joined = compare(compare(startPlan(library()), 'Empréstimo', 'Multa', SAME), 'Empréstimo', 'Compra', { ...SAME, reason: 'mesmo balcão' });
  const separated = compare(joined, 'Empréstimo', 'Catalogação de obras', { ...DIFFERENT, reason: 'outra equipe' });
  return nameCluster(moveConcept(separated, 'Aluno', idOf(separated, 'Multa')), idOf(separated, 'Multa'), 'Circulação');
};

test('the group that joined the others may go away, and they stay together with the reasons', () => {
  const before = star();
  assert.equal(contextOf(before, 'Multa'), 'Circulação');
  const deleted = { ...before, domainConcepts: before.domainConcepts.filter(({ name }) => name !== 'Empréstimo') };
  const moved = moveConcept(before, 'Empréstimo', idOf(before, 'Catalogação de obras'));
  for (const project of [deleted, moveConcept(deleted, 'Fornecedor'), moved]) {
    assert.equal(contextOf(project, 'Multa'), 'Circulação');
    assert.equal(contextOf(project, 'Compra'), 'Circulação');
    const cluster = clustersOf(project).find(({ conceptIds }) => conceptIds.includes('Multa'));
    assert.equal(cluster.context?.name, 'Circulação');
    assert.ok(cluster.conceptIds.includes('Compra'));
    assert.deepEqual(planOf(project).comparisons.map(({ reason }) => reason).sort(), ['mesmo balcão', 'outra equipe']);
  }
});

test('joining by mistake and separating again gives each side its name back', () => {
  let project = startPlan(library());
  project = nameCluster(project, idOf(project, 'Empréstimo'), 'Circulação');
  project = nameCluster(project, idOf(project, 'Multa'), 'Financeiro');
  for (const [a, b] of [['Empréstimo', 'Multa'], ['Multa', 'Empréstimo']]) {
    const joined = compare(project, a, b, SAME);
    assert.equal(contextOf(joined, 'Multa'), contextOf(joined, 'Empréstimo'));
    for (const apart of [compare(joined, a, b, DIFFERENT), removeComparison(joined, [idOf(joined, a), idOf(joined, b)])]) {
      assert.equal(contextOf(apart, 'Empréstimo'), 'Circulação');
      assert.equal(contextOf(apart, 'Multa'), 'Financeiro');
      assert.ok(planOf(apart).groups.every(group => group.formerContextId === undefined));
    }
  }
});

test('the use case follows the concept of its requirement, unless it was put somewhere else by hand', () => {
  const useCases = [
    { id: 'DCU01', name: 'Quitar multa', linkedRequirementIds: ['Quitar multa'] },
    { id: 'DCU02', name: 'Emprestar', linkedRequirementIds: ['Inserir Empréstimo'], context: 'Balcão' }
  ];
  const project = startPlan(library({ useCases }));
  const named = nameCluster(project, idOf(project, 'Multa'), 'Financeiro');
  assert.deepEqual(named.useCases.map(({ context }) => context), ['Financeiro', 'Balcão']);
  assert.equal(moveConcept(named, 'Multa', idOf(named, 'Compra')).useCases[0].context, undefined);
});

test('finds what to compare in a big project without making the student wait', () => {
  const concepts = Array.from({ length: 24 }, (_, i) => concept(`Conceito${i} especial`, i % 3 ? 'Processo' : 'Cadastro'));
  const requirements = concepts.flatMap(({ name }, i) => [0, 1, 2, 3].map(n => req(`Fazer ${n} com Conceito${(i + n) % 24} especial`, name, [`RN-${i % 9}`])));
  const project = startPlan(
    library({
      domainConcepts: concepts,
      requirementsDoc: { functionalCategories: [{ id: 'a', name: 'Processos de Negócio', requirements }], supplementaryRequirements: [] },
      classDiagram: { nodes: concepts.map(({ name }) => node(name)), edges: concepts.slice(1).map(({ name }, i) => line(concepts[i].name, name)) }
    })
  );
  const start = performance.now();
  assert.ok(pendingPairs(project).length > 20);
  assert.ok(performance.now() - start < 400);
});

test('placing a class in the conceptual model does not undo the context chosen in the class diagram', () => {
  const drawing = context => ({ nodes: [{ id: 'c1', type: 'uml_class', label: 'Boleto', context }], edges: [] });
  const contextsOf = ({ conceptualModel, classDiagram }) => [conceptualModel, classDiagram].map(({ nodes }) => nodes[0].context);
  const place = other => {
    const project = { conceptualModel: drawing('A'), classDiagram: drawing(other) };
    return contextsOf(placeClass(project, project.conceptualModel.nodes[0], 'C'));
  };
  assert.deepEqual(place('A'), ['C', 'C']);
  assert.deepEqual(place(undefined), ['C', 'C']);
  assert.deepEqual(place('B'), ['C', 'B']);
});
